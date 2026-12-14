use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tokio::sync::broadcast;

use crate::config::MailConfig;
use crate::db::{Db, Highlights, TotalRow};
use crate::fx::Rate;

use super::live::Live;
use super::prompts::Prompts;
use crate::model::Scope;

const LIVE_BUFFER: usize = 1024;

#[derive(Default)]
pub struct ReadCache {
    pub highlights: Mutex<HashMap<&'static str, (Instant, Highlights)>>,
    pub all_time_totals: Mutex<HashMap<&'static str, (Instant, Vec<TotalRow>)>>,
}

impl ReadCache {
    pub fn scope_key(scope: Scope) -> &'static str {
        scope.team().unwrap_or("all")
    }
}

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Db>,
    pub live: broadcast::Sender<Live>,
    pub prompts: Arc<Prompts>,
    pub ingest_token: Arc<str>,
    pub read_token: Option<Arc<str>>,
    pub admin_token: Option<Arc<str>>,
    pub access: Option<super::Access>,
    pub usd_to_eur: Rate,
    pub mail: Option<MailConfig>,
    pub cache_ttl: Duration,
    pub cache: Arc<ReadCache>,
    /// Names the web files being served, so an open page can tell it is out of date.
    pub build: Arc<str>,
}

impl AppState {
    pub fn new(db: Db, ingest_token: &str, read_token: Option<&str>) -> AppState {
        let (live, _) = broadcast::channel(LIVE_BUFFER);
        AppState {
            db: Arc::new(db),
            live,
            prompts: Arc::default(),
            ingest_token: ingest_token.into(),
            read_token: read_token.map(Into::into),
            admin_token: None,
            access: None,
            usd_to_eur: Rate::default(),
            mail: None,
            cache_ttl: Duration::ZERO,
            cache: Arc::new(ReadCache::default()),
            build: "".into(),
        }
    }

    pub fn with_admin(mut self, admin_token: Option<&str>, usd_to_eur: Option<f64>) -> AppState {
        self.admin_token = admin_token.map(Into::into);
        self.usd_to_eur = Rate::of(usd_to_eur);
        self
    }

    pub fn with_access(mut self, access: super::Access) -> AppState {
        self.access = Some(access);
        self
    }

    pub fn with_mail(mut self, mail: Option<MailConfig>) -> AppState {
        self.mail = mail;
        self
    }

    pub fn with_build(mut self, build: &str) -> AppState {
        self.build = build.into();
        self
    }

    pub fn with_cache(mut self, ttl: Duration) -> AppState {
        self.cache_ttl = ttl;
        self
    }
}
