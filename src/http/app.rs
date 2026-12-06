use axum::http::header::{CACHE_CONTROL, LOCATION};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};

use super::AppState;
use super::access::ACCESS_JWT;
use super::auth::signed_in;
use super::error::ApiError;
use axum::extract::State;
/// Where the iPhone app waits for its sign-in to come back.
const APP_CALLBACK: &str = "tokenoftime://signed-in?token=";
const JWT_PARTS: usize = 3;

fn is_jwt(token: &str) -> bool {
    let parts: Vec<&str> = token.split('.').collect();
    parts.len() == JWT_PARTS
        && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

/// Gives the iPhone app the Access token of the sign-in that just happened, so it can send it as `cf-access-token`.
pub async fn signin(State(state): State<AppState>, headers: HeaderMap) -> Result<Response, ApiError> {
    let enforced = state.access.as_ref().is_some_and(|a| a.enforce);
    if enforced && signed_in(&state, &headers, "/app/signin").await == Some(false) {
        return Err(ApiError::Unauthorized);
    }
    let token = headers.get(ACCESS_JWT).and_then(|v| v.to_str().ok()).filter(|t| is_jwt(t)).ok_or(ApiError::Unauthorized)?;
    let to = HeaderValue::from_str(&format!("{APP_CALLBACK}{token}")).map_err(|_| ApiError::Unauthorized)?;
    Ok((StatusCode::FOUND, [(LOCATION, to), (CACHE_CONTROL, HeaderValue::from_static("no-store"))]).into_response())
}
