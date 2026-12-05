use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use tower::ServiceExt;

const ADMIN: &str = "admin-secret";

fn app() -> axum::Router {
    router(AppState::new(Db::memory().unwrap(), "ingest", None).with_admin(Some(ADMIN), None))
}

async fn call(app: &axum::Router, method: &str, token: &str, body: Value) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri("/api/projects/looks")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {token}"))
        .body(Body::from(if body.is_null() { String::new() } else { body.to_string() }))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

#[tokio::test]
async fn looks_need_the_admin_token() {
    let (status, _) = call(&app(), "PUT", "wrong", json!({ "project": "notes", "color": "#ff0000" })).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn looks_round_trip_and_clear() {
    let app = app();
    let (status, _) =
        call(&app, "PUT", ADMIN, json!({ "project": "holiday-game", "name": "Snow game", "color": "#e03a3e", "icon": "" })).await;
    assert_eq!(status, StatusCode::OK);
    call(&app, "PUT", ADMIN, json!({ "project": "~", "color": "#8ab4f8" })).await;
    call(&app, "PUT", ADMIN, json!({ "project": "holiday-game", "name": "Snow game", "color": "#c00000" })).await;

    let (_, looks) = call(&app, "GET", "", Value::Null).await;
    let looks = looks.as_array().unwrap();
    assert_eq!(looks.len(), 2);
    let xmas = looks.iter().find(|l| l["project"] == "holiday-game").unwrap();
    assert_eq!(xmas["name"], "Snow game");
    assert_eq!(xmas["color"], "#c00000");

    call(&app, "PUT", ADMIN, json!({ "project": "~" })).await;
    let (_, looks) = call(&app, "GET", "", Value::Null).await;
    assert_eq!(looks.as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn looks_reject_bad_colors_and_huge_icons() {
    let app = app();
    let (status, _) = call(&app, "PUT", ADMIN, json!({ "project": "x", "color": "red; background: url(x)" })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let big = format!("data:image/png;base64,{}", "A".repeat(200_000));
    let (status, _) = call(&app, "PUT", ADMIN, json!({ "project": "x", "icon": big })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    let (status, _) = call(&app, "PUT", ADMIN, json!({ "project": "x", "icon": "javascript:alert(1)" })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn looks_keep_a_repository_and_refuse_bad_ones() {
    let app = app();
    let (status, _) = call(&app, "PUT", ADMIN, json!({ "project": "bot", "repo": "example-org/newsbot" })).await;
    assert_eq!(status, StatusCode::OK);
    let (_, looks) = call(&app, "GET", "", json!(null)).await;
    assert_eq!(looks[0]["repo"], "example-org/newsbot");
    let (status, _) = call(&app, "PUT", ADMIN, json!({ "project": "bot", "repo": "not a repo" })).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}
