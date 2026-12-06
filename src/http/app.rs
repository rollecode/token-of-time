use axum::http::header::{CACHE_CONTROL, LOCATION};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};

use super::error::ApiError;

/// The header Cloudflare Access puts on every request it lets through.
const ACCESS_JWT: &str = "cf-access-jwt-assertion";
/// Where the iPhone app waits for its sign-in to come back.
const APP_CALLBACK: &str = "tokenoftime://signed-in?token=";
const JWT_PARTS: usize = 3;

fn is_jwt(token: &str) -> bool {
    let parts: Vec<&str> = token.split('.').collect();
    parts.len() == JWT_PARTS
        && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'))
}

/// Gives the iPhone app the Access token of the sign-in that just happened, so it can send it as `cf-access-token`.
pub async fn signin(headers: HeaderMap) -> Result<Response, ApiError> {
    let token = headers.get(ACCESS_JWT).and_then(|v| v.to_str().ok()).filter(|t| is_jwt(t)).ok_or(ApiError::Unauthorized)?;
    let to = HeaderValue::from_str(&format!("{APP_CALLBACK}{token}")).map_err(|_| ApiError::Unauthorized)?;
    Ok((StatusCode::FOUND, [(LOCATION, to), (CACHE_CONTROL, HeaderValue::from_static("no-store"))]).into_response())
}
