use axum::Json;
use axum::extract::{Query, State};

use super::AppState;
use super::blocking::blocking;
use super::error::ApiError;
use super::params::Params;
use crate::db;
use crate::model::{Event, Snapshot};

pub async fn totals(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::TotalRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::totals(c, from, to, scope)).await?))
}

pub async fn series(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::SeriesRow>>, ApiError> {
    let ((from, to), scope, bucket) = (p.range(), p.scope(), p.bucket());
    Ok(Json(blocking(&s, move |c| db::series(c, from, to, bucket, scope)).await?))
}

pub async fn series_projects(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::SeriesProjectRow>>, ApiError> {
    let ((from, to), scope, bucket) = (p.range(), p.scope(), p.bucket());
    Ok(Json(blocking(&s, move |c| db::series_projects(c, from, to, bucket, scope)).await?))
}

pub async fn machines(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::MachineRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::machines(c, from, to, scope)).await?))
}

pub async fn projects(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::ProjectRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::projects(c, from, to, scope)).await?))
}

pub async fn models(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::ModelRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::models(c, from, to, scope)).await?))
}

pub async fn platforms(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::PlatformRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::platforms(c, from, to, scope)).await?))
}

pub async fn recent(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<Event>>, ApiError> {
    let (limit, scope) = (p.limit(), p.scope());
    Ok(Json(blocking(&s, move |c| db::recent_events(c, limit, scope)).await?))
}

pub async fn history(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::Reading>>, ApiError> {
    let ((from, to), bucket) = (p.range(), p.bucket());
    let name = p.name.clone().unwrap_or_default();
    Ok(Json(blocking(&s, move |c| db::snapshot_history(c, &name, from, to, bucket)).await?))
}

pub async fn snapshots(State(s): State<AppState>) -> Result<Json<Vec<Snapshot>>, ApiError> {
    Ok(Json(blocking(&s, |c| db::latest_snapshots(c)).await?))
}

pub async fn highlights(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<db::Highlights>, ApiError> {
    let scope = p.scope();
    Ok(Json(blocking(&s, move |c| db::highlights(c, scope)).await?))
}

pub async fn drill(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<db::DrillReport>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    let kind = p.kind.unwrap_or_default();
    let value = p.value.unwrap_or_default();
    let report = blocking(&s, move |c| db::drilldown(c, &kind, &value, from, to, scope)).await?;
    report.map(Json).ok_or_else(|| ApiError::BadRequest("Unknown drill kind".into()))
}
