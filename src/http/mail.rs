use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Redirect, Response};
use serde::{Deserialize, Serialize};

use super::AppState;
use super::auth::{require_admin, same};
use super::blocking::blocking;
use super::error::ApiError;
use crate::db::{self, Mailbox, Receipt};
use crate::mail::sync;

#[derive(Debug, Serialize)]
pub struct MailStatus {
    pub configured: bool,
    pub mailboxes: Vec<Mailbox>,
    pub unmatched: Vec<Receipt>,
}

#[derive(Debug, Deserialize)]
pub struct CallbackQuery {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

pub async fn status(State(s): State<AppState>) -> Result<Json<MailStatus>, ApiError> {
    let configured = s.mail.is_some();
    let (mailboxes, unmatched) = blocking(&s, |c| Ok((db::list_mailboxes(c)?, db::list_unmatched_receipts(c)?))).await?;
    Ok(Json(MailStatus { configured, mailboxes, unmatched }))
}

pub async fn connect(State(s): State<AppState>, headers: HeaderMap) -> Response {
    if let Err(e) = require_admin(&s, &headers).await {
        return e.into_response();
    }
    let Some(cfg) = s.mail.as_ref() else {
        return (StatusCode::SERVICE_UNAVAILABLE, "Mail OAuth is not configured in server.toml").into_response();
    };
    let Ok(state) = random_state() else {
        return (StatusCode::INTERNAL_SERVER_ERROR, "Cannot make an OAuth state").into_response();
    };
    let cookie = format!("{STATE_COOKIE}={state}; Path=/api/mail; Max-Age={STATE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax");
    let mut res = Redirect::temporary(&sync::authorize_url(cfg, &state)).into_response();
    if let Ok(v) = HeaderValue::from_str(&cookie) {
        res.headers_mut().insert(header::SET_COOKIE, v);
    }
    res
}

const STATE_COOKIE: &str = "tot-oauth-state";
const STATE_MAX_AGE: u32 = 600;
const STATE_BYTES: usize = 32;

fn random_state() -> std::io::Result<String> {
    use std::io::Read;
    let mut bytes = [0u8; STATE_BYTES];
    std::fs::File::open("/dev/urandom")?.read_exact(&mut bytes)?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

fn cookie_state(headers: &HeaderMap) -> Option<&str> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .find_map(|c| c.trim().strip_prefix(STATE_COOKIE)?.strip_prefix('='))
}

pub async fn callback(State(s): State<AppState>, headers: HeaderMap, Query(q): Query<CallbackQuery>) -> Response {
    if let Err(e) = require_admin(&s, &headers).await {
        return e.into_response();
    }
    let issued = matches!((cookie_state(&headers), q.state.as_deref()), (Some(c), Some(q)) if !c.is_empty() && same(c, q));
    if !issued {
        return (StatusCode::BAD_REQUEST, "OAuth state does not match, start again from Connect").into_response();
    }
    if let Some(err) = q.error {
        return (StatusCode::BAD_REQUEST, format!("Google OAuth error: {err}")).into_response();
    }
    let Some(code) = q.code else {
        return (StatusCode::BAD_REQUEST, "Missing OAuth code").into_response();
    };
    let Some(cfg) = s.mail.clone() else {
        return (StatusCode::SERVICE_UNAVAILABLE, "Mail OAuth is not configured").into_response();
    };
    let db = s.db.clone();
    let res = tokio::task::spawn_blocking(move || {
        let (email, refresh) = sync::exchange_code(&cfg, &code)?;
        db.with(|c| db::upsert_mailbox(c, &email, &refresh)).map_err(|e| e.to_string())?;
        let _ = sync::sync_all(&db, &cfg);
        Ok::<(), String>(())
    })
    .await;

    match res {
        Ok(Ok(())) => Redirect::temporary("/#costs").into_response(),
        Ok(Err(e)) => (StatusCode::BAD_GATEWAY, e).into_response(),
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()).into_response(),
    }
}

pub async fn trigger_sync(State(s): State<AppState>, headers: HeaderMap) -> Result<Json<serde_json::Value>, ApiError> {
    require_admin(&s, &headers).await?;
    let Some(cfg) = s.mail.clone() else {
        return Err(ApiError::BadRequest("Mail OAuth is not configured in server.toml".into()));
    };
    let db = s.db.clone();
    let added = tokio::task::spawn_blocking(move || sync::sync_all(&db, &cfg))
        .await
        .map_err(|e| ApiError::Internal(e.to_string()))?
        .map_err(ApiError::Internal)?;
    Ok(Json(serde_json::json!({ "added": added })))
}

pub async fn remove(State(s): State<AppState>, headers: HeaderMap, Path(email): Path<String>) -> Result<StatusCode, ApiError> {
    require_admin(&s, &headers).await?;
    let deleted = blocking(&s, move |c| db::delete_mailbox(c, &email)).await?;
    Ok(if deleted { StatusCode::NO_CONTENT } else { StatusCode::NOT_FOUND })
}
