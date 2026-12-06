use rusqlite::{Connection, params};

use crate::model::Snapshot;

/// Stores readings, skipping any already kept for the same name and moment. Returns how many were new.
pub fn insert_snapshots(conn: &mut Connection, readings: &[Snapshot]) -> rusqlite::Result<usize> {
    let tx = conn.transaction()?;
    let mut added = 0;
    {
        let mut stmt = tx.prepare("INSERT OR IGNORE INTO snapshots (at, kind, name, team, data) VALUES (?1, ?2, ?3, ?4, ?5)")?;
        for s in readings {
            added += stmt.execute(params![s.at, s.kind, s.name, s.team, s.data.to_string()])?;
        }
    }
    tx.commit()?;
    Ok(added)
}

/// The newest reading of each name.
pub fn latest_snapshots(conn: &Connection) -> rusqlite::Result<Vec<Snapshot>> {
    let mut stmt = conn.prepare_cached(
        "SELECT s.at, s.kind, s.name, s.team, s.data FROM snapshots s
         JOIN (SELECT name, MAX(at) AS at FROM snapshots GROUP BY name) m ON m.name = s.name AND m.at = s.at
         ORDER BY s.team, s.kind, s.name",
    )?;
    let rows = stmt.query_map([], |r| {
        let data: String = r.get(4)?;
        Ok(Snapshot {
            at: r.get(0)?,
            kind: r.get(1)?,
            name: r.get(2)?,
            team: r.get(3)?,
            data: serde_json::from_str(&data).unwrap_or_default(),
        })
    })?;
    rows.collect()
}

#[derive(Debug, serde::Serialize)]
pub struct Reading {
    pub at: i64,
    pub data: serde_json::Value,
}

/// One name's readings over time, the last of each `bucket` milliseconds, oldest first.
pub fn snapshot_history(conn: &Connection, name: &str, from: i64, to: i64, bucket: i64) -> rusqlite::Result<Vec<Reading>> {
    let mut stmt = conn.prepare_cached(
        "SELECT at, data FROM snapshots WHERE name = ?1 AND at IN (
           SELECT MAX(at) FROM snapshots WHERE name = ?1 AND at >= ?2 AND at < ?3 GROUP BY at / ?4)
         ORDER BY at",
    )?;
    let rows = stmt.query_map(params![name, from, to, bucket.max(1)], |r| {
        let data: String = r.get(1)?;
        Ok(Reading { at: r.get(0)?, data: serde_json::from_str(&data).unwrap_or_default() })
    })?;
    rows.collect()
}

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct PlanReset {
    pub at: i64,
    pub name: String,
    pub provider: String,
    pub team: String,
}

/// Readings of one plan that disagree by less than this still describe the same reset.
const SAME_RESET_MS: i64 = 3_600_000;
/// How far back to read so the reading just before an early reset in the range is seen.
const LOOKBACK_MS: i64 = 8 * 86_400_000;

/// Weekly plan resets between `from` and `to`. Each machine and profile reports on its own, and models
/// can have their own reset time, so a reset counts only when one reporter's scheduled reset passed
/// before its next reading showed a later one.
pub fn plan_resets(conn: &Connection, from: i64, to: i64, team: Option<&str>) -> rusqlite::Result<Vec<PlanReset>> {
    let mut stmt = conn.prepare_cached(
        "SELECT name, team, COALESCE(json_extract(data, '$.provider'), ''),
                COALESCE(json_extract(data, '$.machine'), '') || '/' || COALESCE(json_extract(data, '$.profile'), ''),
                at, json_extract(data, '$.weekly_reset')
         FROM snapshots
         WHERE kind = 'plan' AND at >= ?1 AND at < ?2 AND (?3 IS NULL OR team = ?3)
           AND json_extract(data, '$.weekly_reset') IS NOT NULL
         ORDER BY name, 4, at",
    )?;
    let rows: Vec<(String, String, String, String, i64, i64)> = stmt
        .query_map(params![from - LOOKBACK_MS, to, team], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)))?
        .collect::<rusqlite::Result<_>>()?;

    let mut out: Vec<PlanReset> = Vec::new();
    for pair in rows.windows(2) {
        let (a, b) = (&pair[0], &pair[1]);
        let same_reporter = a.0 == b.0 && a.3 == b.3;
        let passed = a.5 <= b.4 && b.5 - a.5 > SAME_RESET_MS;
        if !same_reporter || !passed || a.5 < from || a.5 >= to {
            continue;
        }
        if let Some(seen) = out.iter_mut().find(|r| r.name == a.0 && (r.at - a.5).abs() < SAME_RESET_MS) {
            seen.at = seen.at.min(a.5);
            continue;
        }
        out.push(PlanReset { at: a.5, name: a.0.clone(), provider: a.2.clone(), team: a.1.clone() });
    }
    out.sort_by_key(|r| r.at);
    Ok(out)
}
