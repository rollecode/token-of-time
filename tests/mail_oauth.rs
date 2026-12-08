use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use token_of_time::config::MailConfig;
use token_of_time::db::Db;
use token_of_time::http::{AppState, router};
use tower::ServiceExt;

const ADMIN: &str = "admin-secret-for-tests";

fn app() -> axum::Router {
    let mail =
        MailConfig { client_id: "id".into(), client_secret: "secret".into(), redirect_url: "https://x.test/api/mail/callback".into() };
    router(AppState::new(Db::memory().unwrap(), "ingest-secret-for-tests", None).with_admin(Some(ADMIN), None).with_mail(Some(mail)))
}

async fn get(app: &axum::Router, uri: &str, cookie: Option<&str>, admin: bool) -> axum::response::Response {
    let mut req = Request::get(uri);
    if let Some(c) = cookie {
        req = req.header(header::COOKIE, c);
    }
    if admin {
        req = req.header(header::AUTHORIZATION, format!("Bearer {ADMIN}"));
    }
    app.clone().oneshot(req.body(Body::empty()).unwrap()).await.unwrap()
}

#[tokio::test]
async fn callback_refuses_a_request_without_sign_in() {
    let res = get(&app(), "/api/mail/callback?code=attacker&state=s", Some("tot-oauth-state=s"), false).await;
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn callback_refuses_a_state_it_did_not_issue() {
    let app = app();
    let missing = get(&app, "/api/mail/callback?code=attacker", None, true).await;
    assert_eq!(missing.status(), StatusCode::BAD_REQUEST);
    let wrong = get(&app, "/api/mail/callback?code=attacker&state=b", Some("tot-oauth-state=a"), true).await;
    assert_eq!(wrong.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn connect_sends_the_same_state_to_google_and_the_cookie() {
    let res = get(&app(), "/api/mail/connect", None, true).await;
    let to = res.headers()[header::LOCATION].to_str().unwrap().to_string();
    let cookie = res.headers()[header::SET_COOKIE].to_str().unwrap().to_string();
    let state = to.split("state=").nth(1).unwrap().split('&').next().unwrap();
    assert!(state.len() >= 32, "state too short: {state}");
    assert!(cookie.starts_with(&format!("tot-oauth-state={state};")), "{cookie}");
    assert!(cookie.contains("HttpOnly") && cookie.contains("Secure") && cookie.contains("SameSite=Lax"));
}
