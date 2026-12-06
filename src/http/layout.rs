use axum::Json;
use axum::extract::State;
use axum::http::HeaderMap;
use serde::{Deserialize, Serialize};

use super::AppState;
use super::auth::require_admin;
use super::blocking::blocking;
use super::error::ApiError;
use crate::db;

const KEY: &str = "usage_order";
const ALLOWED: &[&str] = &["hero", "week", "feed", "lanes", "cards", "pair"];

#[derive(Debug, Serialize, Deserialize)]
pub struct Layout {
    pub order: Vec<String>,
}

/// The saved section order, empty when none was saved.
pub fn order(c: &rusqlite::Connection) -> rusqlite::Result<Vec<String>> {
    Ok(db::get_pref(c, KEY)?.and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok()).unwrap_or_default())
}

pub async fn get(State(s): State<AppState>) -> Result<Json<Layout>, ApiError> {
    let order = blocking(&s, |c| order(c)).await?;
    Ok(Json(Layout { order }))
}

pub async fn save(State(s): State<AppState>, headers: HeaderMap, Json(body): Json<Layout>) -> Result<Json<Layout>, ApiError> {
    require_admin(&s, &headers).await?;
    let mut clean = Vec::new();
    for id in body.order {
        if !ALLOWED.contains(&id.as_str()) {
            return Err(ApiError::BadRequest(format!("Unknown section: {id}")));
        }
        if !clean.contains(&id) {
            clean.push(id);
        }
    }
    let json = serde_json::to_string(&clean).map_err(|e| ApiError::BadRequest(e.to_string()))?;
    let now = chrono::Utc::now().timestamp_millis();
    blocking(&s, move |c| db::set_pref(c, KEY, &json, now)).await?;
    Ok(Json(Layout { order: clean }))
}
