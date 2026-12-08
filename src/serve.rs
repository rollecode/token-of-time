use std::path::Path;

use axum::http::header::CACHE_CONTROL;
use tower_http::services::ServeDir;
use tower_http::set_header::SetResponseHeader;

use crate::config::{self, ServerConfig};
use crate::db::Db;
use crate::fx::{self, Rate};
use crate::http::{Access, AppState, router};
use crate::page;

pub fn run(config_path: &Path) -> Result<(), String> {
    let cfg: ServerConfig = config::load(config_path)?;
    cfg.check_tokens()?;
    let db = Db::open(&cfg.database).map_err(|e| format!("Cannot open {}: {e}", cfg.database.display()))?;
    let mut state = AppState::new(db, &cfg.ingest_token, cfg.read_token.as_deref()).with_admin(cfg.admin_token.as_deref(), cfg.usd_to_eur);
    if let Some(a) = &cfg.access {
        state = state.with_access(Access::new(&a.team, &a.aud, a.enforce));
    }
    let state = state.with_mail(cfg.mail.clone()).with_cache(std::time::Duration::from_secs(60)).with_build(&web_build(&cfg.web));
    let rate = state.usd_to_eur.clone();
    let mail_db = state.db.clone();
    let mail_live = state.live.clone();
    let mail_cfg = cfg.mail.clone();
    let warm_state = state.clone();
    let app = page::harden(router(state).merge(page::routes(cfg.web.clone())).fallback_service(SetResponseHeader::overriding(
        ServeDir::new(&cfg.web),
        CACHE_CONTROL,
        page::NO_CACHE,
    )));

    let rt = tokio::runtime::Runtime::new().map_err(|e| e.to_string())?;
    rt.block_on(async {
        tokio::spawn(warm_cache(warm_state));
        if cfg.usd_to_eur.is_none() {
            tokio::spawn(follow_ecb(rate));
        }
        if let Some(mcfg) = mail_cfg {
            tokio::spawn(follow_mail(mail_db, mail_live, mcfg));
        }
        let listener = tokio::net::TcpListener::bind(&cfg.listen).await.map_err(|e| format!("Cannot listen on {}: {e}", cfg.listen))?;
        tracing::info!("Listening on http://{}", cfg.listen);
        axum::serve(listener, app).with_graceful_shutdown(shutdown()).await.map_err(|e| e.to_string())
    })
}

async fn shutdown() {
    let _ = tokio::signal::ctrl_c().await;
    tracing::info!("Stopping");
}

/// Keeps the dollar-to-euro rate at the ECB's latest when the config does not fix one.
async fn follow_ecb(rate: Rate) {
    loop {
        match tokio::task::spawn_blocking(fx::fetch_usd_to_eur).await {
            Ok(Ok(v)) => rate.set(v),
            Ok(Err(e)) => tracing::warn!("{e}"),
            Err(e) => tracing::warn!("ECB fetch stopped: {e}"),
        }
        tokio::time::sleep(fx::REFRESH).await;
    }
}

async fn follow_mail(db: std::sync::Arc<Db>, live: tokio::sync::broadcast::Sender<crate::http::Live>, cfg: crate::config::MailConfig) {
    loop {
        let db2 = db.clone();
        let cfg2 = cfg.clone();
        match tokio::task::spawn_blocking(move || crate::mail::sync::sync_all(&db2, &cfg2)).await {
            Ok(Ok(n)) if n > 0 => {
                tracing::info!("Synced {n} receipt emails");
                let _ = live.send(crate::http::Live::Readings(n));
            }
            Ok(Ok(_)) => {}
            Ok(Err(e)) => tracing::warn!("Mail sync error: {e}"),
            Err(e) => tracing::warn!("Mail sync stopped: {e}"),
        }
        tokio::time::sleep(crate::mail::SYNC_INTERVAL).await;
    }
}

/// Keeps all-time highlights and totals warm in the background so no page load ever waits for a full scan.
async fn warm_cache(state: AppState) {
    let scopes =
        [("all", crate::model::Scope::All), ("company", crate::model::Scope::Company), ("personal", crate::model::Scope::Personal)];
    loop {
        for &(key, scope) in &scopes {
            let db = state.db.clone();
            let cache = state.cache.clone();
            let now = chrono::Utc::now().timestamp_millis() + 1;
            let _ = tokio::task::spawn_blocking(move || {
                if let Ok(hl) = db.with(|c| crate::db::highlights(c, scope)) {
                    cache.highlights.lock().unwrap_or_else(|e| e.into_inner()).insert(key, (std::time::Instant::now(), hl));
                }
                if let Ok(rows) = db.with(|c| crate::db::totals(c, 0, now, scope)) {
                    cache.all_time_totals.lock().unwrap_or_else(|e| e.into_inner()).insert(key, (std::time::Instant::now(), rows));
                }
            })
            .await;
        }
        tokio::time::sleep(std::time::Duration::from_secs(120)).await;
    }
}

/// A name for the web files as they are now: every file's path, size and change time, hashed.
fn web_build(dir: &std::path::Path) -> String {
    use std::hash::{Hash, Hasher};
    let mut files = Vec::new();
    let mut stack = vec![dir.to_path_buf()];
    while let Some(d) = stack.pop() {
        for entry in std::fs::read_dir(&d).into_iter().flatten().flatten() {
            let path = entry.path();
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.is_dir() {
                stack.push(path);
                continue;
            }
            files.push((path, meta.len(), meta.modified().ok()));
        }
    }
    files.sort();
    let mut h = std::collections::hash_map::DefaultHasher::new();
    files.hash(&mut h);
    format!("{:016x}", h.finish())
}
