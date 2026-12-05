use rusqlite::{Connection, params};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct Mailbox {
    pub email: String,
    pub last_sync: i64,
    pub error: String,
}

#[derive(Debug, Clone)]
pub struct MailboxToken {
    pub email: String,
    pub refresh_token: String,
    pub last_sync: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Receipt {
    pub id: i64,
    pub mailbox: String,
    pub message_id: String,
    pub at: i64,
    pub sender: String,
    pub vendor: String,
    pub label: String,
    pub amount: f64,
    pub currency: String,
    pub subscription_id: Option<i64>,
    pub month: String,
}

pub fn list_mailboxes(conn: &Connection) -> rusqlite::Result<Vec<Mailbox>> {
    let mut stmt = conn.prepare_cached("SELECT email, last_sync, error FROM mailboxes ORDER BY email")?;
    let rows = stmt.query_map([], |r| Ok(Mailbox { email: r.get(0)?, last_sync: r.get(1)?, error: r.get(2)? }))?;
    rows.collect()
}

pub fn list_mailbox_tokens(conn: &Connection) -> rusqlite::Result<Vec<MailboxToken>> {
    let mut stmt = conn.prepare_cached("SELECT email, refresh_token, last_sync FROM mailboxes ORDER BY email")?;
    let rows = stmt.query_map([], |r| Ok(MailboxToken { email: r.get(0)?, refresh_token: r.get(1)?, last_sync: r.get(2)? }))?;
    rows.collect()
}

pub fn upsert_mailbox(conn: &Connection, email: &str, refresh_token: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO mailboxes (email, refresh_token, last_sync, error) VALUES (?1, ?2, 0, '')
         ON CONFLICT (email) DO UPDATE SET refresh_token = excluded.refresh_token, error = ''",
        params![email, refresh_token],
    )?;
    Ok(())
}

pub fn set_mailbox_status(conn: &Connection, email: &str, last_sync: i64, error: &str) -> rusqlite::Result<()> {
    conn.execute("UPDATE mailboxes SET last_sync = ?2, error = ?3 WHERE email = ?1", params![email, last_sync, error])?;
    Ok(())
}

pub fn delete_mailbox(conn: &Connection, email: &str) -> rusqlite::Result<bool> {
    Ok(conn.execute("DELETE FROM mailboxes WHERE email = ?1", [email])? == 1)
}

pub fn save_receipt(conn: &Connection, r: &Receipt) -> rusqlite::Result<bool> {
    let n = conn.execute(
        "INSERT OR IGNORE INTO receipts (mailbox, message_id, at, sender, vendor, label, amount, currency, subscription_id, month)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![r.mailbox, r.message_id, r.at, r.sender, r.vendor, r.label, r.amount, r.currency, r.subscription_id, r.month],
    )?;
    Ok(n == 1)
}

pub fn list_unmatched_receipts(conn: &Connection) -> rusqlite::Result<Vec<Receipt>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, mailbox, message_id, at, sender, vendor, label, amount, currency, subscription_id, month
         FROM receipts WHERE subscription_id IS NULL ORDER BY at DESC LIMIT 100",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(Receipt {
            id: r.get(0)?,
            mailbox: r.get(1)?,
            message_id: r.get(2)?,
            at: r.get(3)?,
            sender: r.get(4)?,
            vendor: r.get(5)?,
            label: r.get(6)?,
            amount: r.get(7)?,
            currency: r.get(8)?,
            subscription_id: r.get(9)?,
            month: r.get(10)?,
        })
    })?;
    rows.collect()
}

/// Recomputes each matched `(subscription_id, month)` bill from stored receipts.
pub fn sync_receipt_bills(conn: &Connection) -> rusqlite::Result<usize> {
    let mut stmt = conn.prepare_cached(
        "SELECT subscription_id, month, ROUND(SUM(amount), 2)
         FROM receipts WHERE subscription_id IS NOT NULL
         GROUP BY subscription_id, month",
    )?;
    let totals: Vec<(i64, String, f64)> =
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<Vec<_>>>()?;
    for (sub_id, month, amount) in &totals {
        conn.execute(
            "INSERT INTO bills (subscription_id, month, amount) VALUES (?1, ?2, ?3)
             ON CONFLICT (subscription_id, month) DO UPDATE SET amount = excluded.amount",
            params![sub_id, month, amount],
        )?;
    }
    Ok(totals.len())
}
