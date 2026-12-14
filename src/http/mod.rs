mod access;
mod app;
mod auth;
mod blocking;
mod costs;
mod error;
mod hooks;
mod ingest;
mod layout;
mod live;
mod looks;
mod mail;
mod params;
mod prompts;
mod read;
mod state;

use axum::Router;
use axum::middleware::from_fn_with_state;
use axum::routing::{delete, get, post, put};

pub use access::Access;
pub use live::Live;
pub use state::AppState;

pub fn router(state: AppState) -> Router {
    let read_api = Router::new()
        .route("/api/totals", get(read::totals))
        .route("/api/boot", get(read::boot))
        .route("/api/series", get(read::series))
        .route("/api/series/projects", get(read::series_projects))
        .route("/api/machines", get(read::machines))
        .route("/api/projects", get(read::projects))
        .route("/api/models", get(read::models))
        .route("/api/platforms", get(read::platforms))
        .route("/api/sessions", get(read::sessions))
        .route("/api/highlights", get(read::highlights))
        .route("/api/drill", get(read::drill))
        .route("/api/projects/looks", get(looks::list))
        .route("/api/recent", get(read::recent))
        .route("/api/snapshots", get(read::snapshots))
        .route("/api/snapshots/history", get(read::history))
        .route("/api/live", get(live::stream))
        .route("/api/layout", get(layout::get))
        .route("/api/costs", get(costs::list))
        .route("/api/mail", get(mail::status))
        .route("/api/hooks", get(hooks::list))
        .route("/api/hooks/{id}/dismiss", post(hooks::dismiss))
        .route_layer(from_fn_with_state(state.clone(), auth::require_read));

    Router::new()
        .route("/api/health", get(|| async { "ok" }))
        .route("/app/signin", get(app::signin).post(app::confirm))
        .route("/api/ingest", post(ingest::events))
        .route("/api/snapshot", post(ingest::snapshot))
        .route("/api/hooks", post(hooks::event))
        .route("/api/hooks/{id}/wait", post(hooks::wait))
        .route("/api/hooks/{id}/answer", post(hooks::answer))
        .route("/api/subscriptions", post(costs::create))
        .route("/api/subscriptions/{id}", put(costs::update).delete(costs::remove))
        .route("/api/bills", post(costs::save_bill))
        .route("/api/projects/looks", put(looks::save))
        .route("/api/layout", put(layout::save))
        .route("/api/bills/{id}", delete(costs::remove_bill))
        .route("/api/mail/connect", get(mail::connect))
        .route("/api/mail/callback", get(mail::callback))
        .route("/api/mail/sync", post(mail::trigger_sync))
        .route("/api/mail/{email}", delete(mail::remove))
        .merge(read_api)
        .layer(axum::middleware::from_fn(auth::same_site))
        .with_state(state)
}
