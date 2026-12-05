use std::sync::Arc;

use tokio::sync::broadcast;

use crate::db::Db;
use crate::model::Event;

const LIVE_BUFFER: usize = 1024;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Db>,
    pub live: broadcast::Sender<Event>,
    pub ingest_token: Arc<str>,
    pub read_token: Option<Arc<str>>,
}

impl AppState {
    pub fn new(db: Db, ingest_token: &str, read_token: Option<&str>) -> AppState {
        let (live, _) = broadcast::channel(LIVE_BUFFER);
        AppState { db: Arc::new(db), live, ingest_token: ingest_token.into(), read_token: read_token.map(Into::into) }
    }
}
