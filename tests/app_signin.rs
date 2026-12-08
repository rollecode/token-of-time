use axum::body::Body;
use axum::http::{Request, StatusCode};
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use http_body_util::BodyExt;
use tower::ServiceExt;

const JWT: &str = "eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6InRAZXhhbXBsZS5jb20ifQ.sig";

fn app() -> axum::Router {
    router(AppState::new(Db::memory().unwrap(), "ingest", None))
}

fn confirm(origin: Option<&str>) -> Request<Body> {
    let mut req = Request::post("/app/signin").header("cf-access-jwt-assertion", JWT).header("host", "tokens.example.com");
    if let Some(o) = origin {
        req = req.header("origin", o);
    }
    req.body(Body::empty()).unwrap()
}

#[tokio::test]
async fn asks_before_handing_over_the_token() {
    let req = Request::get("/app/signin").header("cf-access-jwt-assertion", JWT).body(Body::empty()).unwrap();
    let res = app().oneshot(req).await.unwrap();

    assert_eq!(res.status(), StatusCode::OK);
    assert!(res.headers().get("location").is_none());
    assert_eq!(res.headers()["referrer-policy"], "same-origin", "a no-referrer post sends Origin: null");
    let body = res.into_body().collect().await.unwrap().to_bytes();
    let html = String::from_utf8_lossy(&body);
    assert!(html.contains(r#"method="post""#) && !html.contains(JWT));
}

#[tokio::test]
async fn refuses_a_confirm_from_another_site() {
    for origin in [None, Some("https://evil.example")] {
        let res = app().oneshot(confirm(origin)).await.unwrap();
        assert_eq!(res.status(), StatusCode::FORBIDDEN, "{origin:?}");
    }
}

#[tokio::test]
async fn hands_the_access_token_to_the_app() {
    let res = app().oneshot(confirm(Some("https://tokens.example.com"))).await.unwrap();

    assert_eq!(res.status(), StatusCode::FOUND);
    let to = res.headers()["location"].to_str().unwrap();
    assert_eq!(to, format!("tokenoftime://signed-in?token={JWT}"));
    assert_eq!(res.headers()["cache-control"], "no-store");
}

#[tokio::test]
async fn refuses_without_cloudflare_access() {
    let res = app().oneshot(Request::get("/app/signin").body(Body::empty()).unwrap()).await.unwrap();
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn refuses_a_token_that_is_not_a_jwt() {
    let req = Request::get("/app/signin").header("cf-access-jwt-assertion", "x&y=z").body(Body::empty()).unwrap();
    let res = app().oneshot(req).await.unwrap();
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
}
