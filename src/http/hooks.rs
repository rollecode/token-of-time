use std::time::Duration;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use serde::Deserialize;
use serde_json::{Value, json};

use super::AppState;
use super::auth::{require_admin, require_ingest};
use super::error::ApiError;
use super::live::Live;
use super::prompts::{Prompt, Waited};

/// How long one wait from a hook is held open before it asks again.
const WAIT: Duration = Duration::from_secs(2);
/// A prompt whose hook has not asked again in this long is dropped: it was answered in the terminal.
const GRACE: Duration = Duration::from_secs(4);

#[derive(Deserialize)]
pub struct HookEvent {
    pub machine: String,
    pub event: Value,
}

#[derive(Deserialize)]
pub struct Answer {
    pub decision: Value,
}

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn changed(state: &AppState) {
    let _ = state.live.send(Live::Prompts);
}

/// A hook event from a collector machine. A prompt gets an id the hook then waits on.
pub async fn event(State(state): State<AppState>, headers: HeaderMap, Json(body): Json<HookEvent>) -> Result<Json<Value>, ApiError> {
    require_ingest(&state, &headers)?;
    let card = state.prompts.add(&body.machine, &body.event, now());
    changed(&state);
    let id = card.filter(Prompt::waits).map(|c| c.id);
    if let Some(id) = id {
        let lease = state.prompts.renew(id);
        expire_later(state.clone(), id, lease, GRACE);
    }
    Ok(Json(json!({ "id": id })))
}

fn expire_later(state: AppState, id: u64, lease: u64, after: Duration) {
    tokio::spawn(async move {
        tokio::time::sleep(after).await;
        if state.prompts.expire(id, lease) {
            changed(&state);
        }
    });
}

/// Holds the hook for up to WAIT: `decision` once answered, `gone` when the card was dropped.
pub async fn wait(State(state): State<AppState>, headers: HeaderMap, Path(id): Path<u64>) -> Result<Json<Value>, ApiError> {
    require_ingest(&state, &headers)?;
    let lease = state.prompts.renew(id);
    // Set before waiting: a hook that is killed takes this handler with it.
    expire_later(state.clone(), id, lease, WAIT + GRACE);
    let deadline = tokio::time::Instant::now() + WAIT;
    let reply = loop {
        let answered = state.prompts.answered.notified();
        match state.prompts.take(id) {
            Waited::Decided(d) => {
                changed(&state);
                break json!({ "decision": d });
            }
            Waited::Gone => break json!({ "gone": true }),
            Waited::Pending => {}
        }
        if tokio::time::timeout_at(deadline, answered).await.is_err() {
            break json!({});
        }
    };
    Ok(Json(reply))
}

pub async fn list(State(state): State<AppState>) -> Json<Vec<Prompt>> {
    Json(state.prompts.list(now()))
}

/// Answering lets a tool run on a machine, so it takes the admin token or a sign-in, not the read token.
pub async fn answer(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<u64>,
    Json(body): Json<Answer>,
) -> Result<Json<Value>, ApiError> {
    require_admin(&state, &headers).await?;
    if !state.prompts.answer(id, body.decision) {
        return Err(ApiError::NotFound);
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn dismiss(State(state): State<AppState>, Path(id): Path<u64>) -> Result<Json<Value>, ApiError> {
    if !state.prompts.remove(id) {
        return Err(ApiError::NotFound);
    }
    changed(&state);
    Ok(Json(json!({ "ok": true })))
}
