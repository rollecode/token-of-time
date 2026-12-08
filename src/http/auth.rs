use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::http::header::AUTHORIZATION;
use axum::middleware::Next;
use axum::response::Response;

use super::AppState;
use super::access::ACCESS_JWT;
use super::error::ApiError;

const BEARER: &str = "Bearer ";

/// The token from `Authorization: Bearer`, or from `?token=` since EventSource cannot set headers.
pub fn token_of(headers: &HeaderMap, query: Option<&str>) -> Option<String> {
    let header = headers.get(AUTHORIZATION).and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix(BEARER));
    if let Some(t) = header {
        return Some(t.to_string());
    }
    query?.split('&').find_map(|pair| pair.strip_prefix("token=")).map(str::to_string)
}

/// Compares without stopping at the first different byte.
pub fn same(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

pub fn require_ingest(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    match token_of(headers, None) {
        Some(t) if same(&t, &state.ingest_token) => Ok(()),
        _ => Err(ApiError::Unauthorized),
    }
}

/// Whether the request carries a sign-in Cloudflare Access signed for this app. None when Access is not set up.
pub async fn signed_in(state: &AppState, headers: &HeaderMap, path: &str) -> Option<bool> {
    let access = state.access.as_ref()?;
    let Some(token) = headers.get(ACCESS_JWT).and_then(|v| v.to_str().ok()) else {
        if !access.enforce {
            tracing::warn!(path, "access: no token");
        }
        return Some(false);
    };
    match access.verify(token).await {
        Ok(c) => {
            tracing::debug!(path, email = c.email, "access: ok");
            Some(true)
        }
        Err(why) => {
            tracing::warn!(path, why, "access: token refused");
            Some(false)
        }
    }
}

fn bearer_is(headers: &HeaderMap, query: Option<&str>, expected: Option<&str>) -> bool {
    matches!((token_of(headers, query), expected), (Some(t), Some(e)) if same(&t, e))
}

pub async fn require_read(State(state): State<AppState>, req: Request, next: Next) -> Result<Response, ApiError> {
    let path = req.uri().path().to_string();
    let token_ok = bearer_is(req.headers(), req.uri().query(), state.read_token.as_deref());
    let open = match signed_in(&state, req.headers(), &path).await {
        Some(true) => true,
        Some(false) if enforced(&state) => token_ok,
        // Without a sign-in, report mode is the same as no Access at all.
        _ => state.read_token.is_none() || token_ok,
    };
    if !open {
        return Err(ApiError::Unauthorized);
    }
    Ok(next.run(req).await)
}

fn enforced(state: &AppState) -> bool {
    state.access.as_ref().is_some_and(|a| a.enforce)
}

/// A signed-in person, or the admin token from a script.
pub async fn require_admin(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    if signed_in(state, headers, "admin").await == Some(true) {
        return Ok(());
    }
    let Some(expected) = &state.admin_token else {
        return Err(ApiError::Forbidden("Set admin_token in server.toml to edit subscriptions"));
    };
    if bearer_is(headers, None, Some(expected)) {
        return Ok(());
    }
    Err(ApiError::Unauthorized)
}

/// Refuses a change sent from another site's page, which a browser would sign in for with its Access cookie.
pub async fn same_site(req: Request, next: Next) -> Result<Response, ApiError> {
    let reads = req.method() == axum::http::Method::GET || req.method() == axum::http::Method::HEAD;
    let origin = req.headers().get(axum::http::header::ORIGIN).and_then(|v| v.to_str().ok());
    let host = req.headers().get(axum::http::header::HOST).and_then(|v| v.to_str().ok());
    if let (false, Some(origin), Some(host)) = (reads, origin, host) {
        let from = origin.split_once("://").map_or(origin, |(_, rest)| rest);
        if from != host {
            return Err(ApiError::Forbidden("Changes come only from this site's own pages"));
        }
    }
    Ok(next.run(req).await)
}
