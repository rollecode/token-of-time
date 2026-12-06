use axum::Json;
use axum::extract::State;
use axum::http::HeaderMap;

use super::AppState;
use super::auth::require_admin;
use super::blocking::blocking;
use super::error::ApiError;
use crate::db;
use crate::model::Look;

pub async fn list(State(s): State<AppState>) -> Result<Json<Vec<Look>>, ApiError> {
    Ok(Json(blocking(&s, |c| db::list_looks(c)).await?))
}

pub async fn save(State(s): State<AppState>, headers: HeaderMap, Json(mut look): Json<Look>) -> Result<Json<Look>, ApiError> {
    require_admin(&s, &headers).await?;
    look.name = look.name.trim().to_string();
    look.repo = look.repo.trim().to_string();
    if let Some(problem) = look.problem() {
        return Err(ApiError::BadRequest(problem.into()));
    }
    let now = chrono::Utc::now().timestamp_millis();
    let saved = look.clone();
    blocking(&s, move |c| db::save_look(c, &look, now)).await?;
    Ok(Json(saved))
}
