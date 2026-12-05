mod auth;
mod error;
mod ingest;
mod live;
mod params;
mod read;
mod state;

use axum::Router;
use axum::middleware::from_fn_with_state;
use axum::routing::{get, post};

pub use state::AppState;

pub fn router(state: AppState) -> Router {
    let read_api = Router::new()
        .route("/api/totals", get(read::totals))
        .route("/api/series", get(read::series))
        .route("/api/machines", get(read::machines))
        .route("/api/recent", get(read::recent))
        .route("/api/snapshots", get(read::snapshots))
        .route("/api/live", get(live::stream))
        .route_layer(from_fn_with_state(state.clone(), auth::require_read));

    Router::new()
        .route("/api/health", get(|| async { "ok" }))
        .route("/api/ingest", post(ingest::events))
        .route("/api/snapshot", post(ingest::snapshot))
        .merge(read_api)
        .with_state(state)
}
