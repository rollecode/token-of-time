use std::time::Instant;

use axum::Json;
use axum::extract::{Query, State};

use super::AppState;
use super::blocking::blocking;
use super::error::ApiError;
use super::params::Params;
use super::state::ReadCache;
use crate::db;
use crate::model::{Event, Snapshot};

pub async fn totals(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::TotalRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    if from == 0 && !s.cache_ttl.is_zero() {
        let key = ReadCache::scope_key(scope);
        if let Some((at, rows)) = s.cache.all_time_totals.lock().unwrap_or_else(|e| e.into_inner()).get(key).cloned()
            && at.elapsed() < s.cache_ttl
        {
            return Ok(Json(rows));
        }
        let rows = blocking(&s, move |c| db::totals(c, from, to, scope)).await?;
        s.cache.all_time_totals.lock().unwrap_or_else(|e| e.into_inner()).insert(key, (Instant::now(), rows.clone()));
        return Ok(Json(rows));
    }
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

pub async fn sessions(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<Vec<db::SessionRow>>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    Ok(Json(blocking(&s, move |c| db::sessions(c, from, to, scope)).await?))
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
    if !s.cache_ttl.is_zero() {
        let key = ReadCache::scope_key(scope);
        if let Some((at, hl)) = s.cache.highlights.lock().unwrap_or_else(|e| e.into_inner()).get(key).cloned()
            && at.elapsed() < s.cache_ttl
        {
            return Ok(Json(hl));
        }
        let hl = blocking(&s, move |c| db::highlights(c, scope)).await?;
        s.cache.highlights.lock().unwrap_or_else(|e| e.into_inner()).insert(key, (Instant::now(), hl.clone()));
        return Ok(Json(hl));
    }
    Ok(Json(blocking(&s, move |c| db::highlights(c, scope)).await?))
}

pub async fn drill(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<db::DrillReport>, ApiError> {
    let ((from, to), scope) = (p.range(), p.scope());
    let kind = p.kind.unwrap_or_default();
    let value = p.value.unwrap_or_default();
    let report = blocking(&s, move |c| db::drilldown(c, &kind, &value, from, to, scope)).await?;
    report.map(Json).ok_or_else(|| ApiError::BadRequest("Unknown drill kind".into()))
}

#[derive(serde::Serialize)]
pub struct BootPayload {
    pub totals: Vec<db::TotalRow>,
    pub all_time_totals: Vec<db::TotalRow>,
    pub series: Vec<db::SeriesRow>,
    pub series_projects: Vec<db::SeriesProjectRow>,
    pub machines: Vec<db::MachineRow>,
    pub projects: Vec<db::ProjectRow>,
    pub models: Vec<db::ModelRow>,
    pub platforms: Vec<db::PlatformRow>,
    pub sessions: Vec<db::SessionRow>,
    pub highlights: db::Highlights,
    pub recent: Vec<Event>,
    pub snapshots: Vec<Snapshot>,
    pub looks: Vec<crate::model::Look>,
    pub layout: Vec<String>,
    pub resets: Vec<db::PlanReset>,
}

/// Returns everything needed for the initial Usage paint in one round trip and one DB lock.
pub async fn boot(State(s): State<AppState>, Query(p): Query<Params>) -> Result<Json<BootPayload>, ApiError> {
    let ((from, to), scope, bucket, limit) = (p.range(), p.scope(), p.bucket(), p.limit());
    let key = ReadCache::scope_key(scope);
    let cached_hl = if !s.cache_ttl.is_zero() {
        s.cache.highlights.lock().unwrap_or_else(|e| e.into_inner()).get(key).map(|(_, v)| v.clone())
    } else {
        None
    };
    let cached_all = if !s.cache_ttl.is_zero() {
        s.cache.all_time_totals.lock().unwrap_or_else(|e| e.into_inner()).get(key).map(|(_, v)| v.clone())
    } else {
        None
    };

    let (payload, new_hl, new_all) = blocking(&s, move |c| {
        let totals = db::totals(c, from, to, scope)?;
        let (all_time_totals, fresh_all) = match cached_all {
            Some(v) => (v, None),
            None => {
                let v = db::totals(c, 0, to, scope)?;
                (v.clone(), Some(v))
            }
        };
        let series = db::series(c, from, to, bucket, scope)?;
        let series_projects = db::series_projects(c, from, to, bucket, scope)?;
        let machines = db::machines(c, from, to, scope)?;
        let projects = db::projects(c, from, to, scope)?;
        let models = db::models(c, from, to, scope)?;
        let platforms = db::platforms(c, from, to, scope)?;
        let sessions = db::sessions(c, from, to, scope)?;
        let (highlights, fresh_hl) = match cached_hl {
            Some(v) => (v, None),
            None => {
                let v = db::highlights(c, scope)?;
                (v.clone(), Some(v))
            }
        };
        let recent = db::recent_events(c, limit, scope)?;
        let snapshots = db::latest_snapshots(c)?;
        let looks = db::list_looks(c)?;
        let layout = super::layout::order(c)?;
        let resets = db::plan_resets(c, from, to, scope.team())?;
        Ok((
            BootPayload {
                totals,
                all_time_totals,
                series,
                series_projects,
                machines,
                projects,
                models,
                platforms,
                sessions,
                highlights,
                recent,
                snapshots,
                looks,
                layout,
                resets,
            },
            fresh_hl,
            fresh_all,
        ))
    })
    .await?;

    if !s.cache_ttl.is_zero() {
        if let Some(hl) = new_hl {
            s.cache.highlights.lock().unwrap_or_else(|e| e.into_inner()).insert(key, (Instant::now(), hl));
        }
        if let Some(all) = new_all {
            s.cache.all_time_totals.lock().unwrap_or_else(|e| e.into_inner()).insert(key, (Instant::now(), all));
        }
    }
    Ok(Json(payload))
}
