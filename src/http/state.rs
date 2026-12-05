use std::sync::Arc;

use tokio::sync::broadcast;

use crate::config::MailConfig;
use crate::db::Db;
use crate::fx::Rate;
use crate::model::Event;

const LIVE_BUFFER: usize = 1024;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Db>,
    pub live: broadcast::Sender<Event>,
    pub ingest_token: Arc<str>,
    pub read_token: Option<Arc<str>>,
    pub admin_token: Option<Arc<str>>,
    pub usd_to_eur: Rate,
    pub mail: Option<MailConfig>,
}

impl AppState {
    pub fn new(db: Db, ingest_token: &str, read_token: Option<&str>) -> AppState {
        let (live, _) = broadcast::channel(LIVE_BUFFER);
        AppState {
            db: Arc::new(db),
            live,
            ingest_token: ingest_token.into(),
            read_token: read_token.map(Into::into),
            admin_token: None,
            usd_to_eur: Rate::default(),
            mail: None,
        }
    }

    pub fn with_admin(mut self, admin_token: Option<&str>, usd_to_eur: Option<f64>) -> AppState {
        self.admin_token = admin_token.map(Into::into);
        self.usd_to_eur = Rate::of(usd_to_eur);
        self
    }

    pub fn with_mail(mut self, mail: Option<MailConfig>) -> AppState {
        self.mail = mail;
        self
    }
}
