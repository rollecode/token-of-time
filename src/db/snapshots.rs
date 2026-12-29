use rusqlite::{Connection, params};

use crate::model::Snapshot;

/// Stores readings, skipping any already kept for the same name and moment. Returns how many were new.
pub fn insert_snapshots(conn: &mut Connection, readings: &[Snapshot]) -> rusqlite::Result<usize> {
    let tx = conn.transaction()?;
    let mut added = 0;
    {
        let mut stmt = tx.prepare("INSERT OR IGNORE INTO snapshots (at, kind, name, team, data) VALUES (?1, ?2, ?3, ?4, ?5)")?;
        let mut segment = tx.prepare(
            "SELECT MAX(COALESCE(json_extract(data, '$.since'), ?2 - ?3)) FROM snapshots
             WHERE name = ?1 AND json_extract(data, '$.weekly_reset') = ?2",
        )?;
        let mut peak = tx.prepare(
            "SELECT MAX(json_extract(data, '$.used')) FROM snapshots
             WHERE name = ?1 AND json_extract(data, '$.weekly_reset') = ?2
               AND COALESCE(json_extract(data, '$.since'), ?2 - ?3) = ?4",
        )?;
        for s in readings {
            let mut data = s.data.clone();
            if let Some((reset, used)) = claude_week(s) {
                let fresh = s.data["fresh"].as_bool();
                if fresh == Some(false) {
                    continue;
                }
                let normal = reset - WEEK_MS;
                let since: i64 = segment.query_row(params![s.name, reset, WEEK_MS], |r| r.get::<_, Option<i64>>(0))?.unwrap_or(normal);
                let most: Option<f64> = peak.query_row(params![s.name, reset, WEEK_MS, since], |r| r.get(0))?;
                let dropped = most.is_some_and(|m| used < m);
                let started_over = most.is_some_and(|m| m - used >= RESET_DROP && used <= m * RESET_SHARE);
                let early = since != normal;
                match (dropped, fresh) {
                    (true, Some(true)) if started_over => data["since"] = s.at.into(),
                    (true, _) => continue,
                    (false, None) if early => continue,
                    _ if early => data["since"] = since.into(),
                    _ => {}
                }
            }
            added += stmt.execute(params![s.at, s.kind, s.name, s.team, data.to_string()])?;
        }
    }
    tx.commit()?;
    Ok(added)
}

/// Points a fresh reading must drop by to count as an allowance that started over.
const RESET_DROP: f64 = 2.0;
/// Share of the week's peak a fresh reading must fall to: sessions can disagree by a few points.
const RESET_SHARE: f64 = 0.25;

/// A Claude week's use only grows, so a lower figure for the same week is an idle session repeating its last one,
/// unless the reporter marks it `fresh`: then the allowance started over early and `since` records when.
/// A smaller drop is a reply that landed out of order. After a reset, a reporter that cannot tell fresh from idle
/// readings is not believed until the week ends.
fn claude_week(s: &Snapshot) -> Option<(i64, f64)> {
    if s.kind != "plan" || s.data["provider"] != "claude" {
        return None;
    }
    Some((s.data["weekly_reset"].as_i64()?, s.data["used"].as_f64()?))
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
const WEEK_MS: i64 = 7 * 86_400_000;
/// How far back to read so the reading just before an early reset in the range is seen.
const LOOKBACK_MS: i64 = 8 * 86_400_000;

/// Weekly plan resets between `from` and `to`. Each machine and profile reports on its own, and models
/// can have their own reset time, so a reset counts only when one reporter's scheduled reset passed
/// before its next reading showed a later one, or when the allowance emptied and a new week started between two readings.
pub fn plan_resets(conn: &Connection, from: i64, to: i64, team: Option<&str>) -> rusqlite::Result<Vec<PlanReset>> {
    let mut stmt = conn.prepare_cached(
        "SELECT name, team, COALESCE(json_extract(data, '$.provider'), ''),
                COALESCE(json_extract(data, '$.machine'), '') || '/' || COALESCE(json_extract(data, '$.profile'), ''),
                at, json_extract(data, '$.weekly_reset'), json_extract(data, '$.used')
         FROM snapshots
         WHERE kind = 'plan' AND at >= ?1 AND at < ?2 AND (?3 IS NULL OR team = ?3)
           AND json_extract(data, '$.weekly_reset') IS NOT NULL
         ORDER BY name, 4, at",
    )?;
    type Row = (String, String, String, String, i64, i64, Option<f64>);
    let rows: Vec<Row> = stmt
        .query_map(params![from - LOOKBACK_MS, to, team], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?))
        })?
        .collect::<rusqlite::Result<_>>()?;

    let mut out: Vec<PlanReset> = Vec::new();
    for pair in rows.windows(2) {
        let (a, b) = (&pair[0], &pair[1]);
        let moved = a.0 == b.0 && a.3 == b.3 && b.5 - a.5 > SAME_RESET_MS;
        if !moved {
            continue;
        }
        let emptied = matches!((a.6, b.6), (Some(was), Some(now)) if now < was);
        let started = b.5 - WEEK_MS;
        let at = if a.5 <= b.4 {
            a.5
        } else if emptied && (a.4 - SAME_RESET_MS..=b.4).contains(&started) {
            started
        } else {
            continue;
        };
        if at < from || at >= to {
            continue;
        }
        if let Some(seen) = out.iter_mut().find(|r| r.name == a.0 && (r.at - at).abs() < SAME_RESET_MS) {
            seen.at = seen.at.min(at);
            continue;
        }
        out.push(PlanReset { at, name: a.0.clone(), provider: a.2.clone(), team: a.1.clone() });
    }
    for early in early_resets(conn, from, to, team)? {
        if !out.iter().any(|r| r.name == early.name && (r.at - early.at).abs() < SAME_RESET_MS) {
            out.push(early);
        }
    }
    out.sort_by_key(|r| r.at);
    Ok(out)
}

/// Weeks that started over before their reset time, as `insert_snapshots` marked them.
fn early_resets(conn: &Connection, from: i64, to: i64, team: Option<&str>) -> rusqlite::Result<Vec<PlanReset>> {
    let mut stmt = conn.prepare_cached(
        "SELECT DISTINCT name, team, COALESCE(json_extract(data, '$.provider'), ''), json_extract(data, '$.since') AS since
         FROM snapshots
         WHERE kind = 'plan' AND since >= ?1 AND since < ?2 AND (?3 IS NULL OR team = ?3)",
    )?;
    stmt.query_map(params![from, to, team], |r| Ok(PlanReset { name: r.get(0)?, team: r.get(1)?, provider: r.get(2)?, at: r.get(3)? }))?
        .collect()
}
