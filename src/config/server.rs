use std::path::PathBuf;

use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct ServerConfig {
    #[serde(default = "default_listen")]
    pub listen: String,
    #[serde(default = "default_database")]
    pub database: PathBuf,
    #[serde(default = "default_web")]
    pub web: PathBuf,
    /// Collectors send this as a bearer token.
    pub ingest_token: String,
    /// When set, the dashboard and the read API ask for it too.
    #[serde(default)]
    pub read_token: Option<String>,
}

fn default_listen() -> String {
    "127.0.0.1:8790".into()
}

fn default_database() -> PathBuf {
    "data/token-of-time.db".into()
}

fn default_web() -> PathBuf {
    "web".into()
}
