use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use tower::ServiceExt;

const INGEST: &str = "ingest-secret";
const READ: &str = "read-secret";
const ADMIN: &str = "admin-secret";

fn app() -> axum::Router {
    router(AppState::new(Db::memory().unwrap(), INGEST, Some(READ)).with_admin(Some(ADMIN), None))
}

async fn call(app: &axum::Router, method: &str, path: &str, token: &str, body: Value) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri(path)
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {token}"))
        .body(Body::from(body.to_string()))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

fn permission() -> Value {
    json!({ "machine": "laptop", "event": {
        "hook_event_name": "PermissionRequest", "session_id": "s1", "cwd": "/home/alex/acme",
        "tool_name": "Bash", "tool_input": { "command": "make deploy" } } })
}

#[tokio::test]
async fn a_widget_answer_reaches_the_waiting_hook() {
    let app = app();
    let (status, posted) = call(&app, "POST", "/api/hooks", INGEST, permission()).await;
    assert_eq!(status, StatusCode::OK);
    let id = posted["id"].as_u64().unwrap();

    let (_, cards) = call(&app, "GET", "/api/hooks", READ, Value::Null).await;
    assert_eq!(cards[0]["text"], "make deploy");
    assert_eq!(cards[0]["project"], "acme");

    let (status, _) = call(&app, "POST", &format!("/api/hooks/{id}/answer"), READ, json!({ "decision": "allow" })).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED, "the read token cannot allow a tool");
    let (status, _) = call(&app, "POST", &format!("/api/hooks/{id}/answer"), ADMIN, json!({ "decision": "allow" })).await;
    assert_eq!(status, StatusCode::OK);

    let (_, waited) = call(&app, "POST", &format!("/api/hooks/{id}/wait"), INGEST, Value::Null).await;
    assert_eq!(waited["decision"], "allow");
    let (_, waited) = call(&app, "POST", &format!("/api/hooks/{id}/wait"), INGEST, Value::Null).await;
    assert_eq!(waited["gone"], true);
}

#[tokio::test]
async fn a_notice_waits_for_nothing_and_can_be_dismissed() {
    let app = app();
    let stop =
        json!({ "machine": "laptop", "event": { "hook_event_name": "Stop", "session_id": "s1", "last_assistant_message": "Done." } });
    let (_, posted) = call(&app, "POST", "/api/hooks", INGEST, stop).await;
    assert!(posted["id"].is_null());
    let (_, cards) = call(&app, "GET", "/api/hooks", READ, Value::Null).await;
    let id = cards[0]["id"].as_u64().unwrap();
    let (status, _) = call(&app, "POST", &format!("/api/hooks/{id}/dismiss"), READ, Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    let (_, cards) = call(&app, "GET", "/api/hooks", READ, Value::Null).await;
    assert_eq!(cards, json!([]));
}

#[tokio::test]
async fn hooks_need_the_ingest_token() {
    let (status, _) = call(&app(), "POST", "/api/hooks", READ, permission()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}
