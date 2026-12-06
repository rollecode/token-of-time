use axum::Json;
use axum::extract::{Path, State};
use axum::http::HeaderMap;
use serde::Serialize;

use super::AppState;
use super::auth::require_admin;
use super::blocking::blocking;
use super::error::ApiError;
use crate::db;
use crate::model::{Bill, Subscription};

#[derive(Serialize)]
pub struct Costs {
    pub subscriptions: Vec<Subscription>,
    pub bills: Vec<Bill>,
    pub usd_to_eur: Option<f64>,
}

#[derive(Serialize)]
pub struct Saved {
    pub id: i64,
}

pub async fn list(State(s): State<AppState>) -> Result<Json<Costs>, ApiError> {
    let usd_to_eur = s.usd_to_eur.get();
    let (subscriptions, bills) = blocking(&s, |c| Ok((db::list_subscriptions(c)?, db::list_bills(c)?))).await?;
    Ok(Json(Costs { subscriptions, bills, usd_to_eur }))
}

pub async fn create(State(s): State<AppState>, headers: HeaderMap, Json(mut sub): Json<Subscription>) -> Result<Json<Saved>, ApiError> {
    require_admin(&s, &headers).await?;
    sub.id = 0;
    save(&s, sub).await
}

pub async fn update(
    State(s): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<i64>,
    Json(mut sub): Json<Subscription>,
) -> Result<Json<Saved>, ApiError> {
    require_admin(&s, &headers).await?;
    sub.id = id;
    save(&s, sub).await
}

async fn save(s: &AppState, sub: Subscription) -> Result<Json<Saved>, ApiError> {
    if let Some(problem) = sub.problem() {
        return Err(ApiError::BadRequest(problem.into()));
    }
    let now = chrono::Utc::now().timestamp_millis();
    let id = blocking(s, move |c| db::save_subscription(c, &sub, now)).await?.ok_or(ApiError::NotFound)?;
    tracing::info!("Saved subscription {id}");
    Ok(Json(Saved { id }))
}

pub async fn remove(State(s): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Saved>, ApiError> {
    require_admin(&s, &headers).await?;
    if !blocking(&s, move |c| db::delete_subscription(c, id)).await? {
        return Err(ApiError::NotFound);
    }
    tracing::info!("Removed subscription {id}");
    Ok(Json(Saved { id }))
}

pub async fn save_bill(State(s): State<AppState>, headers: HeaderMap, Json(bill): Json<Bill>) -> Result<Json<Saved>, ApiError> {
    require_admin(&s, &headers).await?;
    if let Some(problem) = bill.problem() {
        return Err(ApiError::BadRequest(problem.into()));
    }
    let sub_id = bill.subscription_id;
    if blocking(&s, move |c| db::get_subscription(c, sub_id)).await?.is_none() {
        return Err(ApiError::NotFound);
    }
    let id = blocking(&s, move |c| db::save_bill(c, &bill)).await?;
    Ok(Json(Saved { id }))
}

pub async fn remove_bill(State(s): State<AppState>, headers: HeaderMap, Path(id): Path<i64>) -> Result<Json<Saved>, ApiError> {
    require_admin(&s, &headers).await?;
    if !blocking(&s, move |c| db::delete_bill(c, id)).await? {
        return Err(ApiError::NotFound);
    }
    Ok(Json(Saved { id }))
}
