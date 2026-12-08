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

/// Shorter tokens are easy to guess; the installer writes 40 or more characters.
const MIN_TOKEN_LEN: usize = 16;
const PLACEHOLDER: &str = "change-me";

impl ServerConfig {
    /// Refuses tokens left empty, at the example's placeholder, or too short.
    pub fn check_tokens(&self) -> Result<(), String> {
        let tokens = [
            ("ingest_token", Some(&self.ingest_token)),
            ("read_token", self.read_token.as_ref()),
            ("admin_token", self.admin_token.as_ref()),
        ];
        for (key, value) in tokens {
            let Some(value) = value else {
                continue;
            };
            if value.contains(PLACEHOLDER) || value.len() < MIN_TOKEN_LEN {
                return Err(format!("{key} in server.toml is too weak: use {MIN_TOKEN_LEN} or more random characters"));
            }
        }
        Ok(())
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn with(ingest: &str, read: Option<&str>, admin: Option<&str>) -> ServerConfig {
        let mut cfg: ServerConfig = toml::from_str(&format!("ingest_token = \"{ingest}\"")).unwrap();
        cfg.read_token = read.map(Into::into);
        cfg.admin_token = admin.map(Into::into);
        cfg
    }

    #[test]
    fn weak_tokens_stop_the_server() {
        let strong = "k3J9xQ2mV7pL1wZ8";
        assert!(with(strong, None, None).check_tokens().is_ok());
        assert!(with(strong, Some(strong), Some(strong)).check_tokens().is_ok());
        for weak in ["", "change-me", "short"] {
            assert!(with(weak, None, None).check_tokens().is_err(), "ingest {weak:?}");
            assert!(with(strong, Some(weak), None).check_tokens().is_err(), "read {weak:?}");
            assert!(with(strong, None, Some(weak)).check_tokens().is_err(), "admin {weak:?}");
        }
    }
}
