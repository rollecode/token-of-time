use axum::Json;
use axum::extract::{Query, State};

use super::AppState;
use super::error::ApiError;
use super::params::Params;
use crate::db;
use crate::model::{Event, Snapshot};

/// Runs a database read off the async workers.
async fn blocking<T: Send + 'static>(
    state: &AppState,
    f: impl FnOnce(&mut rusqlite::Connection) -> rusqlite::Result<T> + Send + 'static,
) -> Result<T, ApiError> {
    let db = state.db.clone();
    Ok(tokio::task::spawn_blocking(move || db.with(f)).await??)
}

pub async fn totals(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::TotalRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::totals(c, from, to, scope)).await?))
}

pub async fn series(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::SeriesRow>>, ApiError> {
    let ((from, to), scope, bucket) = (p.range(), p.scope(), p.bucket());
    Ok(Json(blocking(&s, move |c| db::series(c, from, to, bucket, scope)).await?))
}

pub async fn machines(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::MachineRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::machines(c, from, to, scope)).await?))
}

pub async fn recent(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<Event>>, ApiError> {
    let (limit, scope) = (p.limit(), p.scope());
    Ok(Json(blocking(&s, move |c| db::recent_events(c, limit, scope)).await?))
}

pub async fn snapshots(State(s): State<AppState>) -> Result<Json<Vec<Snapshot>>, ApiError> {
    Ok(Json(blocking(&s, |c| db::latest_snapshots(c)).await?))
}
