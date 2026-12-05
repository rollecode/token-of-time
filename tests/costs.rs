use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use tower::ServiceExt;

const ADMIN: &str = "admin-secret";

fn app(admin: Option<&str>) -> axum::Router {
    router(AppState::new(Db::memory().unwrap(), "ingest", None).with_admin(admin, Some(0.9)))
}

async fn call(app: &axum::Router, method: &str, path: &str, token: &str, body: Value) -> (StatusCode, Value) {
    let req = Request::builder()
        .method(method)
        .uri(path)
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {token}"))
        .body(Body::from(if body.is_null() { String::new() } else { body.to_string() }))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

fn seat() -> Value {
    json!({ "name": "Claude Team seat", "vendor": "anthropic", "kind": "plan", "card": "company",
            "price": 125, "currency": "USD", "period": "month", "started": "2026-01" })
}

#[tokio::test]
async fn editing_needs_an_admin_token_in_the_config() {
    let (status, _) = call(&app(None), "POST", "/api/subscriptions", ADMIN, seat()).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = call(&app(Some(ADMIN)), "POST", "/api/subscriptions", "wrong", seat()).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn subscriptions_and_bills_round_trip() {
    let app = app(Some(ADMIN));
    let (status, saved) = call(&app, "POST", "/api/subscriptions", ADMIN, seat()).await;
    assert_eq!(status, StatusCode::OK);
    let id = saved["id"].as_i64().unwrap();

    let mut changed = seat();
    changed["price"] = json!(100);
    call(&app, "PUT", &format!("/api/subscriptions/{id}"), ADMIN, changed).await;

    call(&app, "POST", "/api/bills", ADMIN, json!({ "subscription_id": id, "month": "2026-11", "amount": 30.39 })).await;
    call(&app, "POST", "/api/bills", ADMIN, json!({ "subscription_id": id, "month": "2026-11", "amount": 31.0 })).await;

    let (_, costs) = call(&app, "GET", "/api/costs", "", Value::Null).await;
    assert_eq!(costs["subscriptions"][0]["price"], 100.0);
    assert_eq!(costs["bills"].as_array().unwrap().len(), 1);
    assert_eq!(costs["bills"][0]["amount"], 31.0);
    assert_eq!(costs["usd_to_eur"], 0.9);

    let (status, _) = call(&app, "DELETE", &format!("/api/subscriptions/{id}"), ADMIN, Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    let (_, costs) = call(&app, "GET", "/api/costs", "", Value::Null).await;
    assert_eq!(costs["bills"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn bad_subscriptions_are_refused_with_a_reason() {
    let app = app(Some(ADMIN));
    let mut bad = seat();
    bad["started"] = json!("2026-13");
    let req = Request::post("/api/subscriptions")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {ADMIN}"))
        .body(Body::from(bad.to_string()))
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::BAD_REQUEST);
    let text = res.into_body().collect().await.unwrap().to_bytes();
    assert_eq!(&text[..], b"Months are YYYY-MM, and the end comes after the start");
}

#[test]
fn reads_usd_rate_from_ecb_xml() {
    let xml = "<Cube time='2026-12-04'><Cube currency='USD' rate='1.0801'/><Cube currency='JPY' rate='160.1'/></Cube>";
    assert_eq!(token_of_time::fx::usd_per_eur(xml), Some(1.0801));
    assert_eq!(token_of_time::fx::usd_per_eur("<Cube currency='JPY' rate='160.1'/>"), None);
}
