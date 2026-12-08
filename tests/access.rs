use axum::body::Body;
use axum::http::{Request, StatusCode};
use jsonwebtoken::{Algorithm, EncodingKey, Header, encode};
use serde_json::json;
use token_of_time::db::Db;
use token_of_time::http::{Access, AppState, router};
use tower::ServiceExt;

const INGEST: &str = "ingest-secret";
const AUD: &str = "aud-1";
const TEAM: &str = "test";
const JWT: &str = "cf-access-jwt-assertion";

fn app(enforce: bool) -> axum::Router {
    let jwks = include_str!("fixtures/access-test-jwks.json");
    let access = Access::new(TEAM, AUD, enforce).with_keys(jwks).unwrap();
    router(AppState::new(Db::memory().unwrap(), INGEST, None).with_admin(Some("admin-secret"), None).with_access(access))
}

fn token(aud: &str, exp_in: i64) -> String {
    let key = EncodingKey::from_rsa_pem(include_bytes!("fixtures/access-test-key.pem")).unwrap();
    let mut header = Header::new(Algorithm::RS256);
    header.kid = Some("test-kid".into());
    let now = chrono::Utc::now().timestamp();
    let claims = json!({ "aud": [aud], "iss": format!("https://{TEAM}.cloudflareaccess.com"), "exp": now + exp_in, "iat": now, "email": "a@example.com" });
    encode(&header, &claims, &key).unwrap()
}

async fn status(app: &axum::Router, req: Request<Body>) -> StatusCode {
    app.clone().oneshot(req).await.unwrap().status()
}

fn boot(jwt: Option<&str>) -> Request<Body> {
    let mut r = Request::get("/api/boot");
    if let Some(t) = jwt {
        r = r.header(JWT, t);
    }
    r.body(Body::empty()).unwrap()
}

fn layout() -> axum::http::request::Builder {
    Request::put("/api/layout").header("content-type", "application/json")
}

const ORDER: &str = r#"{"order":["hero"]}"#;

#[tokio::test]
async fn reads_need_a_signed_access_token() {
    let app = app(true);
    assert_eq!(status(&app, boot(None)).await, StatusCode::UNAUTHORIZED);
    assert_eq!(status(&app, boot(Some(&token(AUD, 3600)))).await, StatusCode::OK);
    assert_eq!(status(&app, boot(Some(&token("other-app", 3600)))).await, StatusCode::UNAUTHORIZED);
    assert_eq!(status(&app, boot(Some(&token(AUD, -3600)))).await, StatusCode::UNAUTHORIZED);
    assert_eq!(status(&app, boot(Some("a.b.c"))).await, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn an_email_header_alone_is_not_a_sign_in() {
    let app = app(true);
    let forged = layout().header("cf-access-authenticated-user-email", "a@example.com").body(Body::from(ORDER)).unwrap();
    assert_eq!(status(&app, forged).await, StatusCode::UNAUTHORIZED);
    let signed = layout().header(JWT, token(AUD, 3600)).body(Body::from(ORDER)).unwrap();
    assert_eq!(status(&app, signed).await, StatusCode::OK);
}

#[tokio::test]
async fn writes_from_another_site_are_refused() {
    let app = app(true);
    let req = layout()
        .header(JWT, token(AUD, 3600))
        .header("host", "tokens.example.com")
        .header("origin", "https://evil.example")
        .body(Body::from(ORDER))
        .unwrap();
    assert_eq!(status(&app, req).await, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn collectors_still_send_with_the_ingest_token() {
    let app = app(true);
    let body = json!({ "machine": "m", "source": "s", "events": [] });
    let req = Request::post("/api/ingest")
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {INGEST}"))
        .body(Body::from(body.to_string()))
        .unwrap();
    assert_eq!(status(&app, req).await, StatusCode::OK);
}

#[tokio::test]
async fn report_mode_lets_requests_through() {
    let app = app(false);
    assert_eq!(status(&app, boot(None)).await, StatusCode::OK);
}

#[tokio::test]
async fn requests_arriving_together_wait_for_the_first_key_fetch() {
    let jwks = include_str!("fixtures/access-test-jwks.json");
    let certs = axum::Router::new().route(
        "/certs",
        axum::routing::get(move || async move {
            tokio::time::sleep(std::time::Duration::from_millis(300)).await;
            jwks
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/certs", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, certs).await.unwrap() });

    let access = Access::new(TEAM, AUD, true).with_certs(&url);
    let t = token(AUD, 3600);
    let (a, b, c) = tokio::join!(access.verify(&t), access.verify(&t), access.verify(&t));
    assert!(a.is_ok() && b.is_ok() && c.is_ok(), "{a:?} {b:?} {c:?}");
}

#[tokio::test]
async fn report_mode_still_asks_for_the_tokens() {
    let jwks = include_str!("fixtures/access-test-jwks.json");
    let access = Access::new(TEAM, AUD, false).with_keys(jwks).unwrap();
    let app = router(
        AppState::new(Db::memory().unwrap(), INGEST, Some("read-secret")).with_admin(Some("admin-secret"), None).with_access(access),
    );

    assert_eq!(status(&app, boot(None)).await, StatusCode::UNAUTHORIZED);
    let with_read = Request::get("/api/boot").header("authorization", "Bearer read-secret").body(Body::empty()).unwrap();
    assert_eq!(status(&app, with_read).await, StatusCode::OK);
    assert_eq!(status(&app, layout().body(Body::from(ORDER)).unwrap()).await, StatusCode::UNAUTHORIZED);
    let with_admin = layout().header("authorization", "Bearer admin-secret").body(Body::from(ORDER)).unwrap();
    assert_eq!(status(&app, with_admin).await, StatusCode::OK);
}
