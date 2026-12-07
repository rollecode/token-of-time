mod events;
mod looks;
mod mail;
mod migrate;
mod prefs;
mod runs;
mod snapshots;
mod stats;
mod subscriptions;

use std::path::Path;
use std::sync::Mutex;

use rusqlite::Connection;

pub use events::{InsertResult, insert_events, recent_events};
pub use looks::{list_looks, save_look};
pub use mail::{
    Mailbox, MailboxToken, Receipt, delete_mailbox, list_mailbox_tokens, list_mailboxes, list_unmatched_receipts, save_receipt,
    set_mailbox_status, sync_receipt_bills, upsert_mailbox,
};
pub use prefs::{get_pref, set_pref};
pub use runs::{Run, record_run};
pub use snapshots::{PlanReset, Reading, insert_snapshots, latest_snapshots, plan_resets, snapshot_history};
pub use stats::{
    DrillReport, Highlights, MachineRow, ModelRow, PlatformRow, ProjectRow, SeriesProjectRow, SeriesRow, SessionRow, TotalRow, drilldown,
    highlights, machines, models, platforms, projects, series, series_projects, sessions, totals,
};
pub use subscriptions::{delete_bill, delete_subscription, get_subscription, list_bills, list_subscriptions, save_bill, save_subscription};

/// One SQLite connection behind a lock. One user, small writes: no pool needed.
pub struct Db {
    conn: Mutex<Connection>,
}

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Db> {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        Db::setup(Connection::open(path)?)
    }

    pub fn memory() -> rusqlite::Result<Db> {
        Db::setup(Connection::open_in_memory()?)
    }

    fn setup(conn: Connection) -> rusqlite::Result<Db> {
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.pragma_update(None, "busy_timeout", 5000)?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        migrate::run(&conn)?;
        Ok(Db { conn: Mutex::new(conn) })
    }

    pub fn with<T>(&self, f: impl FnOnce(&mut Connection) -> rusqlite::Result<T>) -> rusqlite::Result<T> {
        let mut conn = self.conn.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        f(&mut conn)
    }
}
