use std::path::Path;

use tower_http::services::ServeDir;

use crate::config::{self, ServerConfig};
use crate::db::Db;
use crate::http::{AppState, router};

pub fn run(config_path: &Path) -> Result<(), String> {
    let cfg: ServerConfig = config::load(config_path)?;
    let db = Db::open(&cfg.database).map_err(|e| format!("Cannot open {}: {e}", cfg.database.display()))?;
    let state = AppState::new(db, &cfg.ingest_token, cfg.read_token.as_deref()).with_admin(cfg.admin_token.as_deref(), cfg.usd_to_eur);
    let app = router(state).fallback_service(ServeDir::new(&cfg.web));

    let rt = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    rt.block_on(async {
        let listener = tokio::net::TcpListener::bind(&cfg.listen).await.map_err(|e| format!("Cannot listen on {}: {e}", cfg.listen))?;
        tracing::info!("Listening on http://{}", cfg.listen);
        axum::serve(listener, app).with_graceful_shutdown(shutdown()).await.map_err(|e| e.to_string())
    })
}

async fn shutdown() {
    let _ = tokio::signal::ctrl_c().await;
    tracing::info!("Stopping");
}
