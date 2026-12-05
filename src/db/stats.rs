use rusqlite::{Connection, params};
use serde::Serialize;

use crate::model::Scope;

const TOKENS: &str = "SUM(input + output + cache_read + cache_write)";

#[derive(Debug, Serialize)]
pub struct TotalRow {
    pub provider: String,
    pub who: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
}

#[derive(Debug, Serialize)]
pub struct SeriesRow {
    pub t: i64,
    pub provider: String,
    pub who: String,
    pub tokens: i64,
    pub usd: f64,
}

#[derive(Debug, Serialize)]
pub struct MachineRow {
    pub machine: String,
    pub provider: String,
    pub tokens: i64,
    pub usd: f64,
    pub last: i64,
}

pub fn totals(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<TotalRow>> {
    let sql = format!(
        "SELECT provider, who, {TOKENS}, SUM(usd), COUNT(*) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) GROUP BY provider, who"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team()], |r| {
        Ok(TotalRow { provider: r.get(0)?, who: r.get(1)?, tokens: r.get(2)?, usd: r.get(3)?, requests: r.get(4)? })
    })?;
    rows.collect()
}

/// Buckets start at multiples of `bucket` milliseconds from the epoch.
pub fn series(conn: &Connection, from: i64, to: i64, bucket: i64, scope: Scope) -> rusqlite::Result<Vec<SeriesRow>> {
    let sql = format!(
        "SELECT (ts / ?4) * ?4 AS t, provider, who, {TOKENS}, SUM(usd) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) GROUP BY t, provider, who ORDER BY t"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team(), bucket.max(1)], |r| {
        Ok(SeriesRow { t: r.get(0)?, provider: r.get(1)?, who: r.get(2)?, tokens: r.get(3)?, usd: r.get(4)? })
    })?;
    rows.collect()
}

pub fn machines(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<MachineRow>> {
    let sql = format!(
        "SELECT machine, provider, {TOKENS}, SUM(usd), MAX(ts) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) GROUP BY machine, provider"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team()], |r| {
        Ok(MachineRow { machine: r.get(0)?, provider: r.get(1)?, tokens: r.get(2)?, usd: r.get(3)?, last: r.get(4)? })
    })?;
    rows.collect()
}
