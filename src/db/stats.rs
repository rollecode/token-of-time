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
    pub user: String,
    pub provider: String,
    pub tokens: i64,
    pub usd: f64,
    pub last: i64,
}

pub fn totals(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<TotalRow>> {
    let sql = format!(
        "SELECT provider, who, {TOKENS}, SUM(usd), SUM(requests) FROM events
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

#[derive(Debug, Serialize)]
pub struct SeriesProjectRow {
    pub t: i64,
    pub project: String,
    pub provider: String,
    pub tokens: i64,
    pub usd: f64,
}

pub fn series_projects(conn: &Connection, from: i64, to: i64, bucket: i64, scope: Scope) -> rusqlite::Result<Vec<SeriesProjectRow>> {
    let sql = format!(
        "SELECT (ts / ?4) * ?4 AS t, project, provider, {TOKENS}, SUM(usd) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) AND project != ''
         GROUP BY t, project, provider ORDER BY t"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team(), bucket.max(1)], |r| {
        Ok(SeriesProjectRow { t: r.get(0)?, project: r.get(1)?, provider: r.get(2)?, tokens: r.get(3)?, usd: r.get(4)? })
    })?;
    rows.collect()
}

pub fn machines(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<MachineRow>> {
    let sql = format!(
        "SELECT machine, user, provider, {TOKENS}, SUM(usd), MAX(ts) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) GROUP BY machine, user, provider"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team()], |r| {
        Ok(MachineRow { machine: r.get(0)?, user: r.get(1)?, provider: r.get(2)?, tokens: r.get(3)?, usd: r.get(4)?, last: r.get(5)? })
    })?;
    rows.collect()
}

#[derive(Debug, Serialize)]
pub struct ProjectRow {
    pub project: String,
    pub repo: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
    pub last: i64,
    /// The provider that billed the most in the range.
    pub provider: String,
}

/// Use per project. A folder seen without its repository, on a mirrored host, takes the repository seen elsewhere under that name.
pub fn projects(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<ProjectRow>> {
    let sql = format!(
        "WITH known AS (SELECT project, MAX(repo) AS repo FROM events WHERE repo != '' GROUP BY project),
         ranked AS (SELECT project, provider, ROW_NUMBER() OVER (PARTITION BY project ORDER BY SUM(usd) DESC, SUM(requests) DESC) AS n
                    FROM events WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) GROUP BY project, provider)
         SELECT e.project, COALESCE(k.repo, ''), {TOKENS}, SUM(e.usd), SUM(e.requests), MAX(e.ts), COALESCE(r.provider, '') FROM events e
         LEFT JOIN known k ON k.project = e.project
         LEFT JOIN ranked r ON r.project = e.project AND r.n = 1
         WHERE e.ts >= ?1 AND e.ts < ?2 AND (?3 IS NULL OR e.team = ?3) GROUP BY e.project ORDER BY SUM(e.usd) DESC"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team()], |r| {
        Ok(ProjectRow {
            project: r.get(0)?,
            repo: r.get(1)?,
            tokens: r.get(2)?,
            usd: r.get(3)?,
            requests: r.get(4)?,
            last: r.get(5)?,
            provider: r.get(6)?,
        })
    })?;
    rows.collect()
}

#[derive(Debug, Serialize)]
pub struct ModelRow {
    pub provider: String,
    pub model: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
    pub last: i64,
}

pub fn models(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<ModelRow>> {
    let sql = format!(
        "SELECT provider, model, {TOKENS}, SUM(usd), SUM(requests), MAX(ts) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3)
         GROUP BY provider, model ORDER BY SUM(usd) DESC"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team()], |r| {
        Ok(ModelRow { provider: r.get(0)?, model: r.get(1)?, tokens: r.get(2)?, usd: r.get(3)?, requests: r.get(4)?, last: r.get(5)? })
    })?;
    rows.collect()
}

#[derive(Debug, Serialize)]
pub struct PlatformRow {
    pub source: String,
    pub provider: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
    pub last: i64,
}

pub fn platforms(conn: &Connection, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Vec<PlatformRow>> {
    let sql = format!(
        "SELECT source, provider, {TOKENS}, SUM(usd), SUM(requests), MAX(ts) FROM events
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3)
         GROUP BY source, provider ORDER BY SUM(usd) DESC"
    );
    let mut stmt = conn.prepare_cached(&sql)?;
    let rows = stmt.query_map(params![from, to, scope.team()], |r| {
        Ok(PlatformRow { source: r.get(0)?, provider: r.get(1)?, tokens: r.get(2)?, usd: r.get(3)?, requests: r.get(4)?, last: r.get(5)? })
    })?;
    rows.collect()
}
