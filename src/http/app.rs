use axum::http::header::{CACHE_CONTROL, CONTENT_SECURITY_POLICY, CONTENT_TYPE, HOST, LOCATION, ORIGIN, REFERRER_POLICY};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};

use super::AppState;
use super::access::ACCESS_JWT;
use super::auth::signed_in;
use super::error::ApiError;
use axum::extract::State;
/// Where the iPhone and Mac apps wait for its sign-in to come back.
const APP_CALLBACK: &str = "tokenoftime://signed-in?token=";
const JWT_PARTS: usize = 3;

fn is_jwt(token: &str) -> bool {
    let parts: Vec<&str> = token.split('.').collect();
    parts.len() == JWT_PARTS
        && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

/// What the app's sign-in window shows: a button, so a page elsewhere cannot send the token to an app that claims the scheme.
const CONFIRM_PAGE: &str = r#"<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Token of time</title>
<style>
@font-face{font-family:"Instrument Sans";src:url(/fonts/InstrumentSans-400-700-latin.woff2) format("woff2");font-weight:400 700}
body{margin:0;min-height:100vh;display:grid;align-items:end;padding:0 clamp(20px,4vw,56px) clamp(32px,6vh,72px);box-sizing:border-box;background:#000;color:#fff;font:17px/1.45 "Instrument Sans",-apple-system,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
form{max-width:400px;display:grid;justify-items:start;gap:24px}
img{width:72px;height:72px;margin-left:-12px}
h1{margin:0;font-size:28px;font-weight:600;letter-spacing:-0.02em;line-height:1.15}
p{margin:-12px 0 0;color:#a3a3a3}
button{font:inherit;font-weight:600;min-height:44px;padding:0 28px;border:0;border-radius:0;background:#fff;color:#000;cursor:pointer}
button:hover{background:#a3a3a3}button:focus-visible{outline:2px solid #fff;outline-offset:3px}
</style></head>
<body><form method="post" action="/app/signin"><img src="/icon.svg" alt=""><h1>Sign in to Token of time</h1><p>The app on this device gets to read your dashboard.</p><button type="submit">Sign in</button></form></body></html>"#;
/// The confirm page may post only to itself, and that post may only redirect to the app.
const CONFIRM_POLICY: &str =
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; form-action 'self' tokenoftime:; frame-ancestors 'none'; base-uri 'none'";

async fn access_token(state: &AppState, headers: &HeaderMap) -> Result<String, ApiError> {
    let enforced = state.access.as_ref().is_some_and(|a| a.enforce);
    if enforced && signed_in(state, headers, "/app/signin").await == Some(false) {
        return Err(ApiError::Unauthorized);
    }
    headers.get(ACCESS_JWT).and_then(|v| v.to_str().ok()).filter(|t| is_jwt(t)).map(str::to_string).ok_or(ApiError::Unauthorized)
}

pub async fn signin(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, ApiError> {
    access_token(&state, &headers).await?;
    let headers = [
        (CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8")),
        (CACHE_CONTROL, HeaderValue::from_static("no-store")),
        (CONTENT_SECURITY_POLICY, HeaderValue::from_static(CONFIRM_POLICY)),
        (REFERRER_POLICY, HeaderValue::from_static("same-origin")),
    ];
    Ok((headers, CONFIRM_PAGE).into_response())
}

/// Gives the iPhone or Mac app the Access token of the sign-in that just happened, so it can send it as `cf-access-token`.
pub async fn confirm(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, ApiError> {
    let host = headers.get(HOST).and_then(|v| v.to_str().ok());
    let origin = headers.get(ORIGIN).and_then(|v| v.to_str().ok()).and_then(|o| o.split_once("://")).map(|(_, rest)| rest);
    if host.is_none() || origin != host {
        tracing::warn!(?host, ?origin, "app sign-in: origin is not this host");
        return Err(ApiError::Forbidden("Sign in from the app's own window"));
    }
    let token = access_token(&state, &headers).await.inspect_err(|_| tracing::warn!("app sign-in: no Access token"))?;
    tracing::info!("app sign-in: token handed to the app");
    let to = HeaderValue::from_str(&format!("{APP_CALLBACK}{token}")).map_err(|_| ApiError::Unauthorized)?;
    Ok((StatusCode::FOUND, [(LOCATION, to), (CACHE_CONTROL, HeaderValue::from_static("no-store"))]).into_response())
}
