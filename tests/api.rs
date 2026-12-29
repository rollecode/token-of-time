mod common;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use token_of_time::model::Who;
use tower::ServiceExt;

const INGEST: &str = "ingest-secret";
const READ: &str = "read-secret";

fn app(read_token: Option<&str>) -> axum::Router {
    router(AppState::new(Db::memory().unwrap(), INGEST, read_token))
}

async fn call(app: &axum::Router, req: Request<Body>) -> (StatusCode, Value) {
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

fn ingest(token: &str, body: Value) -> Request<Body> {
    Request::post("/api/ingest")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {token}"))
        .body(Body::from(body.to_string()))
        .unwrap()
}

fn batch(events: Vec<token_of_time::model::Event>) -> Value {
    json!({ "machine": "workstation", "source": "test", "events": events })
}

#[tokio::test]
async fn ingest_needs_the_token() {
    let app = app(None);
    let (status, _) = call(&app, ingest("wrong", batch(vec![common::event("a", 1000, "personal", 10)]))).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn ingest_counts_duplicates_and_rejects() {
    let app = app(None);
    let events =
        vec![common::event("a", 1000, "personal", 10), common::event("a", 1000, "personal", 10), common::event("b", 1000, "nobody", 10)];
    let (status, body) = call(&app, ingest(INGEST, batch(events))).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({ "added": 1, "duplicates": 1, "rejected": 1 }));
}

#[tokio::test]
async fn totals_follow_the_scope() {
    let app = app(None);
    let events = vec![common::event("a", 1000, "personal", 10), common::event("b", 2000, "company", 30)];
    call(&app, ingest(INGEST, batch(events))).await;

    let (_, all) = call(&app, Request::get("/api/totals?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(all[0]["tokens"], 40);

    let (_, company) = call(&app, Request::get("/api/totals?from=0&to=5000&scope=company").body(Body::empty()).unwrap()).await;
    assert_eq!(company[0]["tokens"], 30);
}

#[tokio::test]
async fn series_buckets_by_hour() {
    let app = app(None);
    let hour = 3_600_000;
    let events =
        vec![common::event("a", 10, "personal", 1), common::event("b", 20, "personal", 2), common::event("c", hour + 5, "personal", 4)];
    call(&app, ingest(INGEST, batch(events))).await;

    let (_, rows) = call(&app, Request::get(format!("/api/series?from=0&to={}", 2 * hour)).body(Body::empty()).unwrap()).await;
    assert_eq!(rows.as_array().unwrap().len(), 2);
    assert_eq!(rows[0]["tokens"], 3);
    assert_eq!(rows[1]["t"], hour);
}

#[tokio::test]
async fn read_token_guards_the_read_api() {
    let app = app(Some(READ));
    let (status, _) = call(&app, Request::get("/api/recent").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);

    let (status, _) = call(&app, Request::get(format!("/api/recent?token={READ}")).body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn snapshots_keep_the_newest_reading() {
    let app = app(None);
    for (at, used) in [(1, 50), (2, 75)] {
        let body = json!({ "at": at, "kind": "plan", "name": "Claude Team seat", "team": "company", "data": { "used": used } });
        let req = Request::post("/api/snapshot")
            .header("content-type", "application/json")
            .header("authorization", format!("Bearer {INGEST}"))
            .body(Body::from(body.to_string()))
            .unwrap();
        call(&app, req).await;
    }
    let (_, rows) = call(&app, Request::get("/api/snapshots").body(Body::empty()).unwrap()).await;
    assert_eq!(rows.as_array().unwrap().len(), 1);
    assert_eq!(rows[0]["data"]["used"], 75);
}

#[tokio::test]
async fn plan_use_never_drops_within_a_week() {
    let app = app(None);
    let reading = |at: i64, used: i64, reset: i64| {
        json!({ "at": at, "kind": "plan", "name": "Claude Ultra", "team": "personal",
                "data": { "provider": "claude", "used": used, "weekly_reset": reset } })
    };
    let latest = || async {
        let (_, rows) = call(&app, Request::get("/api/snapshots").body(Body::empty()).unwrap()).await;
        rows[0]["data"]["used"].clone()
    };
    let post = |body: serde_json::Value| {
        Request::post("/api/snapshot")
            .header("content-type", "application/json")
            .header("authorization", format!("Bearer {INGEST}"))
            .body(Body::from(body.to_string()))
            .unwrap()
    };
    // An idle session's statusline repeats the figure from its last request, days old.
    call(&app, post(json!({ "snapshots": [reading(1, 14, 100), reading(2, 5, 100)] }))).await;
    assert_eq!(latest().await, 14);
    call(&app, post(reading(3, 1, 200))).await;
    assert_eq!(latest().await, 1);
}

#[tokio::test]
async fn an_early_reset_starts_the_week_over() {
    let app = app(None);
    let h = 3_600_000_i64;
    let t0 = chrono::Utc::now().timestamp_millis() - 24 * h;
    let reset = t0 + 48 * h;
    let reading = |at: i64, used: i64, fresh: Option<bool>| {
        let mut data = json!({ "provider": "claude", "machine": "workstation", "profile": "p", "used": used, "weekly_reset": reset });
        if let Some(f) = fresh {
            data["fresh"] = json!(f);
        }
        json!({ "at": at, "kind": "plan", "name": "Claude Ultra", "team": "personal", "data": data })
    };
    let send = |body: serde_json::Value| {
        Request::post("/api/snapshot")
            .header("content-type", "application/json")
            .header("authorization", format!("Bearer {INGEST}"))
            .body(Body::from(body.to_string()))
            .unwrap()
    };
    call(
        &app,
        send(json!({ "snapshots": [
        reading(t0, 59, None),
        // The allowance starts over with the same reset time: a fresh reading drops.
        reading(t0 + h, 0, Some(true)),
        // An idle session still repeating the old week.
        reading(t0 + 2 * h, 59, Some(false)),
        // A reporter that cannot tell fresh from idle says nothing new after an early reset.
        reading(t0 + 3 * h, 59, None),
        reading(t0 + 4 * h, 3, Some(true)),
        // Replies can land out of order, so a point less is no reset.
        reading(t0 + 5 * h, 2, Some(true)),
    ] })),
    )
    .await;

    let (_, rows) = call(&app, Request::get("/api/snapshots").body(Body::empty()).unwrap()).await;
    assert_eq!(rows[0]["data"]["used"], 3);
    assert_eq!(rows[0]["data"]["since"], t0 + h);
    let (_, boot) = call(&app, Request::get("/api/boot").body(Body::empty()).unwrap()).await;
    assert_eq!(boot["resets"], json!([{ "at": t0 + h, "name": "Claude Ultra", "provider": "claude", "team": "personal" }]));
}

#[tokio::test]
async fn sessions_that_disagree_keep_the_week() {
    let app = app(None);
    let h = 3_600_000_i64;
    let t0 = chrono::Utc::now().timestamp_millis() - 24 * h;
    let reset = t0 + 48 * h;
    let reading = |at: i64, used: i64| {
        json!({ "at": at, "kind": "plan", "name": "Claude Team", "team": "company",
                "data": { "provider": "claude", "machine": "workstation", "profile": "p", "used": used, "weekly_reset": reset, "fresh": true } })
    };
    let body = json!({ "snapshots": [reading(t0, 18), reading(t0 + h, 9), reading(t0 + 2 * h, 27), reading(t0 + 3 * h, 23), reading(t0 + 4 * h, 28)] });
    call(
        &app,
        Request::post("/api/snapshot")
            .header("content-type", "application/json")
            .header("authorization", format!("Bearer {INGEST}"))
            .body(Body::from(body.to_string()))
            .unwrap(),
    )
    .await;

    let (_, rows) = call(&app, Request::get("/api/snapshots").body(Body::empty()).unwrap()).await;
    assert_eq!(rows[0]["data"]["used"], 28);
    assert_eq!(rows[0]["data"]["since"], serde_json::Value::Null);
}

#[tokio::test]
async fn boot_marks_weekly_plan_resets() {
    let app = app(None);
    let h = 3_600_000_i64;
    let t0 = chrono::Utc::now().timestamp_millis() - 72 * h;
    let plan = |at: i64, name: &str, machine: &str, reset: i64| {
        json!({ "at": at, "kind": "plan", "name": name, "team": "personal",
                "data": { "provider": "claude", "machine": machine, "profile": "p", "weekly_reset": reset } })
    };
    let gemini_on = |machine: &str, at: i64, used: i64, reset: i64| {
        json!({ "at": at, "kind": "plan", "name": "Google AI Pro", "team": "personal",
                "data": { "provider": "gemini", "machine": machine, "used": used, "weekly_reset": reset } })
    };
    let gemini = |at: i64, used: i64, reset: i64| gemini_on("workstation", at, used, reset);
    let body = json!({ "snapshots": [
        plan(t0, "Claude Ultra", "workstation", t0 + 10 * h),
        plan(t0 + 12 * h, "Claude Ultra", "workstation", t0 + 178 * h),
        // Another machine sees the same reset a few minutes off.
        plan(t0 + h, "Claude Ultra", "laptop", t0 + 10 * h + 300_000),
        plan(t0 + 11 * h, "Claude Ultra", "laptop", t0 + 178 * h),
        // A reset time that moved before it was due is not a reset.
        plan(t0, "Claude Team", "laptop", t0 + 48 * h),
        plan(t0 + h, "Claude Team", "laptop", t0 + 120 * h),
        // Google can start a new week early: the allowance empties and the reset moves a week on.
        gemini(t0 + 20 * h, 30, t0 + 100 * h),
        gemini(t0 + 21 * h, 0, t0 + 20 * h + 1_800_000 + 168 * h),
        // A machine that stopped reporting earlier sorts next to it and is not the same reporter.
        gemini_on("laptop", t0 + 30 * h, 50, t0 + 190 * h),
        // Another account's reading: lower use and a later reset, but its week did not start between the two.
        gemini_on("homeserver", t0 + 2 * h, 97, t0 + 40 * h),
        gemini_on("homeserver", t0 + 3 * h, 58, t0 + 120 * h),
    ] });
    let send = Request::post("/api/snapshot")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {INGEST}"))
        .body(Body::from(body.to_string()))
        .unwrap();
    call(&app, send).await;

    let (_, boot) = call(&app, Request::get("/api/boot").body(Body::empty()).unwrap()).await;
    assert_eq!(
        boot["resets"],
        json!([
            { "at": t0 + 10 * h, "name": "Claude Ultra", "provider": "claude", "team": "personal" },
            { "at": t0 + 20 * h + 1_800_000, "name": "Google AI Pro", "provider": "gemini", "team": "personal" },
        ])
    );
}

#[tokio::test]
async fn snapshot_batches_skip_repeats() {
    let app = app(None);
    let reading = |at: i64| json!({ "at": at, "kind": "plan", "name": "Claude Ultra", "team": "personal", "data": { "used": at } });
    let body = json!({ "snapshots": [reading(1), reading(2), reading(2)] });
    let send = || {
        Request::post("/api/snapshot")
            .header("content-type", "application/json")
            .header("authorization", format!("Bearer {INGEST}"))
            .body(Body::from(body.to_string()))
            .unwrap()
    };
    let (_, first) = call(&app, send()).await;
    assert_eq!(first["added"], 2);
    let (_, again) = call(&app, send()).await;
    assert_eq!(again["added"], 0);
    assert_eq!(again["duplicates"], 3);
}

fn on(project: &str, repo: &str, mut e: token_of_time::model::Event) -> token_of_time::model::Event {
    e.project = project.into();
    e.repo = repo.into();
    e
}

#[tokio::test]
async fn projects_borrow_a_repo_seen_elsewhere() {
    let app = app(None);
    let local = on("notes", "example-org/notes", common::event("a", 1000, "company", 100));
    let mirrored = on("notes", "", common::event("b", 2000, "company", 50));
    call(&app, ingest(INGEST, batch(vec![local, mirrored]))).await;

    let (_, rows) = call(&app, Request::get("/api/projects?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(rows[0]["project"], "notes");
    assert_eq!(rows[0]["repo"], "example-org/notes");
    assert_eq!(rows[0]["tokens"], 150);
}

#[tokio::test]
async fn an_app_and_its_coding_are_separate_projects() {
    let app = app(None);
    let coding = on("notes", "", common::event("a", 1000, "personal", 100));
    let mut engine = on("notes", "", common::event("b", 2000, "personal", 30));
    engine.who = Who::Bot;
    call(&app, ingest(INGEST, batch(vec![coding, engine]))).await;

    let (_, rows) = call(&app, Request::get("/api/projects?from=0&to=5000").body(Body::empty()).unwrap()).await;
    let rows: Vec<_> = rows.as_array().unwrap().iter().map(|r| (r["project"].clone(), r["who"].clone(), r["tokens"].clone())).collect();
    assert_eq!(rows, vec![(json!("notes"), json!("you"), json!(100)), (json!("notes"), json!("bot"), json!(30))]);

    for (kind, tokens) in [("coding", 100), ("app", 30)] {
        let uri = format!("/api/drill?kind={kind}&value=notes&from=0&to=5000");
        let (_, rep) = call(&app, Request::get(uri).body(Body::empty()).unwrap()).await;
        assert_eq!(rep["tokens"], tokens, "{kind}");
    }
}

#[tokio::test]
async fn resending_fills_in_the_project() {
    let app = app(None);
    call(&app, ingest(INGEST, batch(vec![common::event("a", 1000, "company", 10)]))).await;
    let (_, body) = call(&app, ingest(INGEST, batch(vec![on("dough", "rollecode/dough", common::event("a", 1000, "company", 10))]))).await;
    assert_eq!(body["duplicates"], 1);

    let (_, rows) = call(&app, Request::get("/api/projects?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(rows[0]["project"], "dough");
}

#[tokio::test]
async fn history_keeps_the_last_reading_of_each_bucket() {
    let app = app(None);
    let reading =
        |at: i64, used: i64| json!({ "at": at, "kind": "plan", "name": "Claude Ultra", "team": "personal", "data": { "used": used } });
    let body = json!({ "snapshots": [reading(1000, 10), reading(2000, 20), reading(61_000, 30)] });
    let req = Request::post("/api/snapshot")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {INGEST}"))
        .body(Body::from(body.to_string()))
        .unwrap();
    call(&app, req).await;

    let url = "/api/snapshots/history?name=Claude%20Ultra&from=0&to=100000&bucket=60000";
    let (_, rows) = call(&app, Request::get(url).body(Body::empty()).unwrap()).await;
    let used: Vec<i64> = rows.as_array().unwrap().iter().map(|r| r["data"]["used"].as_i64().unwrap()).collect();
    assert_eq!(used, vec![20, 30]);
}

#[tokio::test]
async fn models_and_platforms_endpoints_group_usage() {
    let app = app(None);
    let mut e1 = common::event("m1", 1000, "personal", 100);
    let mut e2 = common::event("m2", 2000, "personal", 200);
    e1.project = "proj".into();
    e2.project = "proj".into();
    let events = vec![e1, e2];
    let (status, _) = call(&app, ingest(INGEST, batch(events))).await;
    assert_eq!(status, StatusCode::OK);

    let (status, models) = call(&app, Request::get("/api/models?from=0&to=10000").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    let models = models.as_array().unwrap();
    assert_eq!(models.len(), 1);
    assert_eq!(models[0]["provider"], "claude");
    assert_eq!(models[0]["requests"], 2);

    let (status, platforms) = call(&app, Request::get("/api/platforms?from=0&to=10000").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    let platforms = platforms.as_array().unwrap();
    assert_eq!(platforms.len(), 1);
    assert_eq!(platforms[0]["source"], "test");
    assert_eq!(platforms[0]["requests"], 2);

    let (status, sp) = call(&app, Request::get("/api/series/projects?from=0&to=10000&bucket=3600000").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    let sp = sp.as_array().unwrap();
    assert_eq!(sp.len(), 1);
    assert_eq!(sp[0]["project"], "proj");
}

#[tokio::test]
async fn layout_endpoint_reads_and_saves_section_order() {
    let app = router(AppState::new(Db::memory().unwrap(), INGEST, None).with_admin(Some("admin-secret"), None));
    let (status, initial) = call(&app, Request::get("/api/layout").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(initial, json!({ "order": [] }));

    let save = |body: Value| {
        Request::put("/api/layout")
            .header("content-type", "application/json")
            .header("authorization", "Bearer admin-secret")
            .body(Body::from(body.to_string()))
            .unwrap()
    };
    let (status, _) = call(&app, save(json!({ "order": ["hero", "bogus"] }))).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);

    let want = json!({ "order": ["hero", "feed", "week", "lanes", "cards", "pair"] });
    let (status, saved) = call(&app, save(want.clone())).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(saved, want);

    let (status, got) = call(&app, Request::get("/api/layout").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(got, want);
    let (_, boot) = call(&app, Request::get("/api/boot").body(Body::empty()).unwrap()).await;
    assert_eq!(boot["layout"], want["order"]);
}

#[tokio::test]
async fn rollup_events_sum_requests_across_stats() {
    let app = app(None);
    let mut e1 = common::event("rollup-1", 1000, "personal", 500);
    e1.project = "newsbot".into();
    e1.requests = 1;
    let mut e2 = common::event("rollup-2", 2000, "personal", 1000);
    e2.project = "newsbot".into();
    e2.requests = 42;
    call(&app, ingest(INGEST, batch(vec![e1.clone(), e2]))).await;

    // Duplicate ingest with requests > 1 upgrades an existing single-request row.
    e1.requests = 15;
    call(&app, ingest(INGEST, batch(vec![e1]))).await;

    let (_, totals) = call(&app, Request::get("/api/totals?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(totals[0]["requests"], 57);

    let (_, models) = call(&app, Request::get("/api/models?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(models[0]["requests"], 57);

    let (_, platforms) = call(&app, Request::get("/api/platforms?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(platforms[0]["requests"], 57);

    let (_, projects) = call(&app, Request::get("/api/projects?from=0&to=5000").body(Body::empty()).unwrap()).await;
    assert_eq!(projects[0]["requests"], 57);
}

#[tokio::test]
async fn highlights_reports_records_and_sessions() {
    let app = app(None);
    let mut e1 = common::event("h-1", 1_700_000_000_000, "personal", 100);
    e1.project = "alpha".into();
    e1.session = "s1".into();
    let mut e2 = common::event("h-2", 1_700_000_300_000, "personal", 500);
    e2.project = "alpha".into();
    e2.session = "s1".into();
    let mut e3 = common::event("h-3", 1_700_000_010_000, "personal", 200);
    e3.project = "beta".into();
    e3.session = "s2".into();
    call(&app, ingest(INGEST, batch(vec![e1, e2, e3]))).await;

    let (status, hl) = call(&app, Request::get("/api/highlights").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(hl["top_project"]["project"], "alpha");
    assert_eq!(hl["top_project"]["tokens"], 600);
    assert_eq!(hl["longest_session"]["project"], "alpha");
    assert_eq!(hl["longest_session"]["duration_ms"], 300_000);
    assert_eq!(hl["peak_agents"]["count"], 2);
    assert_eq!(hl["total_requests"], 3);
}

#[tokio::test]
async fn one_off_calls_and_api_bots_are_not_agents() {
    let app = app(None);
    let t = 1_700_000_000_000;
    let mut events = Vec::new();
    for i in 0..5 {
        let mut call = common::event(&format!("o-{i}"), t + i * 1000, "personal", 10);
        call.who = Who::Bot;
        call.session = format!("one-off-{i}");
        call.project = "inbox".into();
        events.push(call);
    }
    for i in 0..3 {
        let mut api = common::event(&format!("b-{i}"), t + i * 3_600_000, "personal", 10);
        api.who = Who::Bot;
        api.project = "bot".into();
        events.push(api);
    }
    for (i, at) in [0, 60_000].into_iter().enumerate() {
        let mut run = common::event(&format!("r-{i}"), t + at, "personal", 10);
        run.who = Who::Bot;
        run.session = "headless".into();
        run.project = "crm".into();
        events.push(run);
    }
    let mut mine = common::event("y-1", t, "personal", 10);
    mine.session = "mine".into();
    mine.project = "alpha".into();
    let mut later = mine.clone();
    later.dedupe = "y-2".into();
    later.ts = t + 30_000;
    events.extend([mine, later]);
    call(&app, ingest(INGEST, batch(events))).await;

    let (_, hl) = call(&app, Request::get("/api/highlights").body(Body::empty()).unwrap()).await;
    assert_eq!(hl["peak_agents"]["count"], 2);
    assert_eq!(hl["longest_session"]["project"], "alpha");
    assert_eq!(hl["longest_session"]["duration_ms"], 30_000);
}

#[tokio::test]
async fn peak_agents_counts_sessions_running_together() {
    let app = app(None);
    let t = 1_700_000_000_000;
    let mut a = common::event("p-1", t, "personal", 10);
    a.session = "a".into();
    let mut b = common::event("p-2", t + 120_000, "personal", 10);
    b.session = "b".into();
    let mut c = common::event("p-3", t + 240_000, "personal", 10);
    c.session = "c".into();
    c.project = "other".into();
    call(&app, ingest(INGEST, batch(vec![a, b, c]))).await;

    let (_, hl) = call(&app, Request::get("/api/highlights").body(Body::empty()).unwrap()).await;
    assert_eq!(hl["peak_agents"]["count"], 3);
}

#[tokio::test]
async fn a_resent_event_gains_its_session() {
    let app = app(None);
    let mut e = common::event("s-1", 1_700_000_000_000, "personal", 10);
    call(&app, ingest(INGEST, batch(vec![e.clone()]))).await;
    e.session = "late".into();
    call(&app, ingest(INGEST, batch(vec![e]))).await;

    let (_, recent) = call(&app, Request::get("/api/recent?limit=1").body(Body::empty()).unwrap()).await;
    assert_eq!(recent[0]["session"], "late");
}

#[tokio::test]
async fn a_resent_event_gains_its_names() {
    let app = app(None);
    let mut e = common::event("n-1", 1_700_000_000_000, "personal", 10);
    call(&app, ingest(INGEST, batch(vec![e.clone()]))).await;
    e.title = "usage".into();
    e.tmux = "usage:claude-personal".into();
    call(&app, ingest(INGEST, batch(vec![e]))).await;

    let (_, recent) = call(&app, Request::get("/api/recent?limit=1").body(Body::empty()).unwrap()).await;
    assert_eq!(recent[0]["title"], "usage");
    assert_eq!(recent[0]["tmux"], "usage:claude-personal");
}

#[tokio::test]
async fn drilldown_filters_by_dimension() {
    let app = app(None);
    let mut e1 = common::event("d-1", 1_700_000_000_000, "personal", 100);
    e1.project = "alpha".into();
    let mut e2 = common::event("d-2", 1_700_000_010_000, "personal", 250);
    e2.project = "beta".into();
    call(&app, ingest(INGEST, batch(vec![e1, e2]))).await;

    let (status, rep) =
        call(&app, Request::get("/api/drill?kind=project&value=alpha&from=0&to=2000000000000").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(rep["tokens"], 100);
    assert_eq!(rep["requests"], 1);
    assert_eq!(rep["recent"].as_array().unwrap().len(), 1);

    let (bad, _) = call(&app, Request::get("/api/drill?kind=bogus&value=x").body(Body::empty()).unwrap()).await;
    assert_eq!(bad, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn mail_status_reports_unconfigured_by_default() {
    let app = app(None);
    let (status, body) = call(&app, Request::get("/api/mail").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body["configured"], false);
    assert_eq!(body["mailboxes"], json!([]));
    assert_eq!(body["unmatched"], json!([]));
}

#[tokio::test]
async fn live_stream_opens_with_the_web_build() {
    let app = router(AppState::new(Db::memory().unwrap(), INGEST, None).with_build("b1"));
    let res = app.oneshot(Request::get("/api/live").body(Body::empty()).unwrap()).await.unwrap();
    let first = res.into_body().frame().await.unwrap().unwrap().into_data().unwrap();
    assert_eq!(String::from_utf8_lossy(&first), "event: build\ndata: b1\n\n");
}

#[tokio::test]
async fn new_plan_reading_reaches_open_pages() {
    let app = app(None);
    let res = app.clone().oneshot(Request::get("/api/live").body(Body::empty()).unwrap()).await.unwrap();
    let mut body = res.into_body();

    let reading = json!({ "at": 1, "kind": "plan", "name": "Claude Ultra", "team": "personal", "data": { "used": 40 } });
    let req = Request::post("/api/snapshot")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {INGEST}"))
        .body(Body::from(reading.to_string()))
        .unwrap();
    call(&app, req).await;

    let frame = tokio::time::timeout(std::time::Duration::from_secs(2), body.frame()).await.expect("no live event");
    let data = frame.unwrap().unwrap().into_data().unwrap();
    assert_eq!(String::from_utf8_lossy(&data), "event: readings\ndata: 1\n\n");
}

#[tokio::test]
async fn sessions_list_each_session_with_its_latest_name() {
    let app = app(None);
    let mut a1 = common::event("s-1", 1000, "personal", 100);
    a1.session = "a".into();
    a1.title = "old name".into();
    let mut a2 = common::event("s-2", 3000, "personal", 300);
    a2.session = "a".into();
    a2.title = "running-app".into();
    let mut a3 = common::event("s-3", 4000, "personal", 50);
    a3.session = "a".into();
    let mut b = common::event("s-4", 2000, "personal", 200);
    b.session = "b".into();
    b.project = "acme-ai".into();
    b.tmux = "work:claude".into();
    let loose = common::event("s-5", 2500, "personal", 900);
    call(&app, ingest(INGEST, batch(vec![a1, a2, a3, b, loose]))).await;

    let (status, rows) = call(&app, Request::get("/api/sessions?from=0&to=10000").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    let rows = rows.as_array().unwrap();
    assert_eq!(rows.len(), 2, "a request without a session is no session");
    assert_eq!(rows[0]["session"], "a");
    assert_eq!(rows[0]["title"], "running-app");
    assert_eq!(rows[0]["tokens"], 450);
    assert_eq!(rows[0]["requests"], 3);
    assert_eq!(rows[0]["first"], 1000);
    assert_eq!(rows[0]["last"], 4000);
    assert_eq!(rows[1]["project"], "acme-ai");
    assert_eq!(rows[1]["machine"], "tester@workstation");
    assert_eq!(rows[1]["tmux"], "work:claude");

    let (_, boot) = call(&app, Request::get("/api/boot?from=0&to=10000").body(Body::empty()).unwrap()).await;
    assert_eq!(boot["sessions"].as_array().unwrap().len(), 2);

    let (status, rep) = call(&app, Request::get("/api/drill?kind=session&value=a&from=0&to=10000").body(Body::empty()).unwrap()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(rep["tokens"], 450);
}
