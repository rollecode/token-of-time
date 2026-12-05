use axum::Json;
use axum::extract::State;
use axum::http::HeaderMap;
use serde::{Deserialize, Serialize};

use super::AppState;
use super::auth::require_ingest;
use super::error::ApiError;
use crate::db::{self, Run};
use crate::model::{Event, Snapshot};

const MAX_BATCH: usize = 5000;
/// Only events this fresh go to open dashboards; an old backlog would flood the feed.
const LIVE_WINDOW_MS: i64 = 10 * 60 * 1000;

#[derive(Debug, Deserialize)]
pub struct Batch {
    pub machine: String,
    pub source: String,
    pub events: Vec<Event>,
}

#[derive(Debug, Serialize, Deserialize, PartialEq)]
pub struct Receipt {
    pub added: usize,
    pub duplicates: usize,
    pub rejected: usize,
}

pub async fn events(State(state): State<AppState>, headers: HeaderMap, Json(batch): Json<Batch>) -> Result<Json<Receipt>, ApiError> {
    require_ingest(&state, &headers)?;
    if batch.events.len() > MAX_BATCH {
        return Err(ApiError::BadRequest(format!("At most {MAX_BATCH} events a batch")));
    }

    let now = chrono::Utc::now().timestamp_millis();
    let sent = batch.events.len();
    let (valid, invalid): (Vec<Event>, Vec<Event>) = batch.events.into_iter().partition(Event::is_valid);
    let rejected = invalid.len();

    let db = state.db.clone();
    let (machine, source) = (batch.machine.clone(), batch.source.clone());
    let result = tokio::task::spawn_blocking(move || {
        db.with(|c| {
            let result = db::insert_events(c, valid, now)?;
            let run = Run {
                at: now,
                machine: &machine,
                source: &source,
                sent,
                added: result.added.len(),
                duplicates: result.duplicates,
                rejected,
            };
            db::record_run(c, &run)?;
            Ok(result)
        })
    })
    .await??;

    tracing::info!(
        "{} {}: {} added, {} duplicates, {} rejected",
        batch.machine,
        batch.source,
        result.added.len(),
        result.duplicates,
        rejected
    );
    for e in result.added.iter().filter(|e| now - e.ts < LIVE_WINDOW_MS) {
        let _ = state.live.send(e.clone());
    }
    Ok(Json(Receipt { added: result.added.len(), duplicates: result.duplicates, rejected }))
}

pub async fn snapshot(State(state): State<AppState>, headers: HeaderMap, Json(s): Json<Snapshot>) -> Result<Json<Receipt>, ApiError> {
    require_ingest(&state, &headers)?;
    if s.team != "company" && s.team != "personal" {
        return Err(ApiError::BadRequest("team must be company or personal".into()));
    }
    let db = state.db.clone();
    tokio::task::spawn_blocking(move || db.with(|c| db::insert_snapshot(c, &s))).await??;
    Ok(Json(Receipt { added: 1, duplicates: 0, rejected: 0 }))
}
