use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::Deserialize;

/// The header Cloudflare Access puts on every request it lets through.
pub const ACCESS_JWT: &str = "cf-access-jwt-assertion";
/// Cloudflare rotates its signing keys; a key we have not seen is fetched at most this often.
const REFETCH: Duration = Duration::from_secs(300);
const TIMEOUT: Duration = Duration::from_secs(10);

/// Checks Cloudflare Access's signed token, so the origin trusts only what Access itself signed.
#[derive(Clone)]
pub struct Access {
    issuer: Arc<str>,
    certs: Arc<str>,
    aud: Arc<str>,
    /// False: check and log, but let requests through. For rolling the check out.
    pub enforce: bool,
    keys: Arc<RwLock<Keys>>,
    /// One fetch at a time; requests that need the same new key wait for it.
    fetching: Arc<tokio::sync::Mutex<()>>,
}

#[derive(Default)]
struct Keys {
    set: Option<JwkSet>,
    fetched: Option<Instant>,
}

#[derive(Debug, Deserialize)]
pub struct Claims {
    #[serde(default)]
    pub email: String,
}

impl Access {
    pub fn new(team: &str, aud: &str, enforce: bool) -> Access {
        let issuer = format!("https://{team}.cloudflareaccess.com");
        Access {
            certs: format!("{issuer}/cdn-cgi/access/certs").into(),
            issuer: issuer.into(),
            aud: aud.into(),
            enforce,
            keys: Arc::default(),
            fetching: Arc::default(),
        }
    }

    /// Fetches keys from another address, as tests do.
    pub fn with_certs(mut self, url: &str) -> Access {
        self.certs = url.into();
        self
    }

    /// Keys given up front, as tests do; the server fetches its own.
    pub fn with_keys(self, jwks: &str) -> Result<Access, serde_json::Error> {
        let set: JwkSet = serde_json::from_str(jwks)?;
        *self.keys.write().unwrap() = Keys { set: Some(set), fetched: Some(Instant::now()) };
        Ok(self)
    }

    /// The signed-in person, or why the token is not good.
    pub async fn verify(&self, token: &str) -> Result<Claims, String> {
        let kid = decode_header(token).map_err(|e| e.to_string())?.kid.ok_or("token has no key id")?;
        let key = match self.key(&kid) {
            Some(k) => k,
            None => self.refetch(&kid).await?,
        };
        let mut v = Validation::new(Algorithm::RS256);
        v.set_audience(&[&*self.aud]);
        v.set_issuer(&[&*self.issuer]);
        decode::<Claims>(token, &key, &v).map(|d| d.claims).map_err(|e| e.to_string())
    }

    fn key(&self, kid: &str) -> Option<DecodingKey> {
        let keys = self.keys.read().unwrap();
        let jwk = keys.set.as_ref()?.find(kid)?;
        DecodingKey::from_jwk(jwk).ok()
    }

    async fn refetch(&self, kid: &str) -> Result<DecodingKey, String> {
        let _one = self.fetching.lock().await;
        if let Some(k) = self.key(kid) {
            return Ok(k);
        }
        if self.keys.read().unwrap().fetched.is_some_and(|t| t.elapsed() < REFETCH) {
            return Err("unknown signing key".into());
        }
        self.keys.write().unwrap().fetched = Some(Instant::now());
        let url = self.certs.to_string();
        let set = tokio::task::spawn_blocking(move || -> Result<JwkSet, String> {
            let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(TIMEOUT)).build().into();
            agent.get(&url).call().map_err(|e| e.to_string())?.body_mut().read_json::<JwkSet>().map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())??;
        self.keys.write().unwrap().set = Some(set);
        self.key(kid).ok_or_else(|| "unknown signing key".into())
    }
}
