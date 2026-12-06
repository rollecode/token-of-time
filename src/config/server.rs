use std::path::PathBuf;

use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct MailConfig {
    pub client_id: String,
    pub client_secret: String,
    pub redirect_url: String,
}

/// The Cloudflare Access app in front of the server: its team name and application audience tag.
#[derive(Debug, Clone, Deserialize)]
pub struct AccessConfig {
    pub team: String,
    pub aud: String,
    /// False checks and logs but lets requests through, for trying it out.
    #[serde(default = "yes")]
    pub enforce: bool,
}

fn yes() -> bool {
    true
}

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
    /// Needed to add, change and remove subscriptions. Without it they cannot be edited.
    #[serde(default)]
    pub admin_token: Option<String>,
    /// When set, costs in dollars are added to euro totals at this rate.
    #[serde(default)]
    pub usd_to_eur: Option<f64>,
    /// When set, reads and changes need a sign-in Cloudflare Access signed for this app.
    #[serde(default)]
    pub access: Option<AccessConfig>,
    /// Optional Google OAuth client for reading receipt emails into bills.
    #[serde(default)]
    pub mail: Option<MailConfig>,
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
