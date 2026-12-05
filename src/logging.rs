use tracing_subscriber::EnvFilter;

/// Logs to stderr, which systemd keeps in the journal. RUST_LOG overrides the level.
pub fn init() {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt().with_env_filter(filter).with_target(false).init();
}
