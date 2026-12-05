use rusqlite::{Connection, OptionalExtension, Row, params};

use crate::model::{Bill, Subscription};

const COLUMNS: &str = "id, name, vendor, account, kind, card, price, currency, period, started, ended, notes";

fn from_row(r: &Row) -> rusqlite::Result<Subscription> {
    Ok(Subscription {
        id: r.get(0)?,
        name: r.get(1)?,
        vendor: r.get(2)?,
        account: r.get(3)?,
        kind: r.get(4)?,
        card: r.get(5)?,
        price: r.get(6)?,
        currency: r.get(7)?,
        period: r.get(8)?,
        started: r.get(9)?,
        ended: r.get(10)?,
        notes: r.get(11)?,
    })
}

pub fn list_subscriptions(conn: &Connection) -> rusqlite::Result<Vec<Subscription>> {
    let mut stmt = conn.prepare_cached(&format!("SELECT {COLUMNS} FROM subscriptions ORDER BY card, vendor, name"))?;
    let rows = stmt.query_map([], from_row)?;
    rows.collect()
}

pub fn get_subscription(conn: &Connection, id: i64) -> rusqlite::Result<Option<Subscription>> {
    conn.query_row(&format!("SELECT {COLUMNS} FROM subscriptions WHERE id = ?1"), [id], from_row).optional()
}

/// Inserts when `id` is 0, otherwise updates. Returns the id, or None when the id does not exist.
pub fn save_subscription(conn: &Connection, s: &Subscription, now: i64) -> rusqlite::Result<Option<i64>> {
    if s.id == 0 {
        conn.execute(
            "INSERT INTO subscriptions (name, vendor, account, kind, card, price, currency, period, started, ended, notes, updated)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![s.name, s.vendor, s.account, s.kind, s.card, s.price, s.currency, s.period, s.started, s.ended, s.notes, now],
        )?;
        return Ok(Some(conn.last_insert_rowid()));
    }
    let n = conn.execute(
        "UPDATE subscriptions SET name = ?2, vendor = ?3, account = ?4, kind = ?5, card = ?6, price = ?7, currency = ?8,
         period = ?9, started = ?10, ended = ?11, notes = ?12, updated = ?13 WHERE id = ?1",
        params![s.id, s.name, s.vendor, s.account, s.kind, s.card, s.price, s.currency, s.period, s.started, s.ended, s.notes, now],
    )?;
    Ok((n == 1).then_some(s.id))
}

pub fn delete_subscription(conn: &Connection, id: i64) -> rusqlite::Result<bool> {
    Ok(conn.execute("DELETE FROM subscriptions WHERE id = ?1", [id])? == 1)
}

pub fn list_bills(conn: &Connection) -> rusqlite::Result<Vec<Bill>> {
    let mut stmt = conn.prepare_cached("SELECT id, subscription_id, month, amount FROM bills ORDER BY month")?;
    let rows = stmt.query_map([], |r| Ok(Bill { id: r.get(0)?, subscription_id: r.get(1)?, month: r.get(2)?, amount: r.get(3)? }))?;
    rows.collect()
}

/// One bill per subscription and month: saving the same month again replaces it.
pub fn save_bill(conn: &Connection, b: &Bill) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO bills (subscription_id, month, amount) VALUES (?1, ?2, ?3)
         ON CONFLICT (subscription_id, month) DO UPDATE SET amount = excluded.amount",
        params![b.subscription_id, b.month, b.amount],
    )?;
    conn.query_row("SELECT id FROM bills WHERE subscription_id = ?1 AND month = ?2", params![b.subscription_id, b.month], |r| r.get(0))
}

pub fn delete_bill(conn: &Connection, id: i64) -> rusqlite::Result<bool> {
    Ok(conn.execute("DELETE FROM bills WHERE id = ?1", [id])? == 1)
}
