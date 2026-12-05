use axum::extract::{Request, State};
use axum::http::HeaderMap;
use axum::http::header::AUTHORIZATION;
use axum::middleware::Next;
use axum::response::Response;

use super::AppState;
use super::error::ApiError;

const BEARER: &str = "Bearer ";
const CF_ACCESS_EMAIL: &str = "cf-access-authenticated-user-email";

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

pub async fn require_read(State(state): State<AppState>, req: Request, next: Next) -> Result<Response, ApiError> {
    let Some(expected) = &state.read_token else {
        return Ok(next.run(req).await);
    };
    match token_of(req.headers(), req.uri().query()) {
        Some(t) if same(&t, expected) => Ok(next.run(req).await),
        _ => Err(ApiError::Unauthorized),
    }
}

pub fn require_admin(state: &AppState, headers: &HeaderMap) -> Result<(), ApiError> {
    let Some(expected) = &state.admin_token else {
        return Err(ApiError::Forbidden("Set admin_token in server.toml to edit subscriptions"));
    };
    if headers.get(CF_ACCESS_EMAIL).and_then(|v| v.to_str().ok()).is_some_and(|s| !s.trim().is_empty()) {
        return Ok(());
    }
    match token_of(headers, None) {
        Some(t) if same(&t, expected) => Ok(()),
        _ => Err(ApiError::Unauthorized),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Db;
    use axum::http::HeaderValue;

    #[test]
    fn cloudflare_access_header_authorizes_admin() {
        let state = AppState::new(Db::memory().unwrap(), "in", None).with_admin(Some("secret"), None);
        let empty = HeaderMap::new();
        assert!(require_admin(&state, &empty).is_err());

        let mut cf = HeaderMap::new();
        cf.insert(CF_ACCESS_EMAIL, HeaderValue::from_static("user@example.com"));
        assert!(require_admin(&state, &cf).is_ok());
    }
}
