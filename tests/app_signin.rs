use axum::body::Body;
use axum::http::{Request, StatusCode};
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use tower::ServiceExt;

const JWT: &str = "eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6InRAZXhhbXBsZS5jb20ifQ.sig";

fn app() -> axum::Router {
    router(AppState::new(Db::memory().unwrap(), "ingest", None))
}

#[tokio::test]
async fn hands_the_access_token_to_the_app() {
    let req = Request::get("/app/signin").header("cf-access-jwt-assertion", JWT).body(Body::empty()).unwrap();
    let res = app().oneshot(req).await.unwrap();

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
