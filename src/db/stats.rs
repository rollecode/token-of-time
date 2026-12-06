use rusqlite::{Connection, params};
use serde::Serialize;

use crate::model::Scope;

const TOKENS: &str = "SUM(input + output + cache_read + cache_write)";

#[derive(Debug, Clone, Serialize)]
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
         WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) AND source != 'openrouter-api'
         GROUP BY machine, user, provider"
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

#[derive(Debug, Clone, Default, Serialize)]
pub struct TopProject {
    pub project: String,
    pub tokens: i64,
    pub usd: f64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct BusiestDay {
    pub day: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct PeakAgents {
    pub count: i64,
    pub at: i64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct LongestSession {
    pub duration_ms: i64,
    pub project: String,
    pub machine: String,
    pub at: i64,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Highlights {
    pub top_project: Option<TopProject>,
    pub busiest_day: Option<BusiestDay>,
    pub peak_agents: Option<PeakAgents>,
    pub longest_session: Option<LongestSession>,
    pub total_requests: i64,
    pub total_projects: i64,
    pub total_machines: i64,
    pub cache_hit_pct: f64,
    pub human_pct: f64,
}

const SESSION_GAP_MS: i64 = 15 * 60_000;

/// All-time and recent records for the dashboard stats panel.
pub fn highlights(conn: &Connection, scope: Scope) -> rusqlite::Result<Highlights> {
    let team = scope.team();
    let (total_requests, total_projects, total_machines, cache_read, input_all, human_tok, all_tok): (i64, i64, i64, i64, i64, i64, i64) =
        conn.query_row(
            "SELECT COALESCE(SUM(requests), 0),
                    COUNT(DISTINCT NULLIF(project, '')),
                    COUNT(DISTINCT NULLIF(machine, '')),
                    COALESCE(SUM(cache_read), 0),
                    COALESCE(SUM(input + cache_read + cache_write), 0),
                    COALESCE(SUM(CASE WHEN who = 'you' THEN input + output + cache_read + cache_write ELSE 0 END), 0),
                    COALESCE(SUM(input + output + cache_read + cache_write), 0)
             FROM events WHERE (?1 IS NULL OR team = ?1)",
            params![team],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
        )?;
    let cache_hit_pct = if input_all > 0 { (cache_read as f64 / input_all as f64) * 100.0 } else { 0.0 };
    let human_pct = if all_tok > 0 { (human_tok as f64 / all_tok as f64) * 100.0 } else { 0.0 };

    let top_project = conn
        .query_row(
            &format!(
                "SELECT project, {TOKENS}, SUM(usd) FROM events
                 WHERE project != '' AND (?1 IS NULL OR team = ?1)
                 GROUP BY project ORDER BY 2 DESC LIMIT 1"
            ),
            params![team],
            |r| Ok(TopProject { project: r.get(0)?, tokens: r.get(1)?, usd: r.get(2)? }),
        )
        .ok();

    let busiest_day = conn
        .query_row(
            &format!(
                "SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS d, {TOKENS}, SUM(usd), SUM(requests)
                 FROM events WHERE (?1 IS NULL OR team = ?1)
                 GROUP BY d ORDER BY 2 DESC LIMIT 1"
            ),
            params![team],
            |r| Ok(BusiestDay { day: r.get(0)?, tokens: r.get(1)?, usd: r.get(2)?, requests: r.get(3)? }),
        )
        .ok();

    let peak_agents = conn
        .query_row(
            "SELECT (ts / 60000) * 60000 AS m, COUNT(DISTINCT machine || ':' || project || ':' || source) AS c
             FROM events WHERE (?1 IS NULL OR team = ?1) AND requests = 1
             GROUP BY m ORDER BY c DESC, m DESC LIMIT 1",
            params![team],
            |r| Ok(PeakAgents { at: r.get(0)?, count: r.get(1)? }),
        )
        .ok();

    // Longest continuous session (consecutive events on the same machine+project within 15 min).
    let mut stmt = conn.prepare_cached(
        "SELECT machine, project, ts FROM events
         WHERE (?1 IS NULL OR team = ?1) AND project != '' AND requests = 1
         ORDER BY machine, project, ts",
    )?;
    let mut rows = stmt.query(params![team])?;
    let mut best: Option<LongestSession> = None;
    let mut cur_key: Option<(String, String)> = None;
    let mut start_ts: i64 = 0;
    let mut last_ts: i64 = 0;

    while let Some(r) = rows.next()? {
        let machine: String = r.get(0)?;
        let project: String = r.get(1)?;
        let ts: i64 = r.get(2)?;
        let same = cur_key.as_ref().is_some_and(|(m, p)| m == &machine && p == &project);
        if same && ts - last_ts <= SESSION_GAP_MS {
            last_ts = ts;
            let dur = last_ts - start_ts;
            if best.as_ref().is_none_or(|b| dur > b.duration_ms) {
                best = Some(LongestSession { duration_ms: dur, project, machine, at: start_ts });
            }
        } else {
            cur_key = Some((machine, project));
            start_ts = ts;
            last_ts = ts;
        }
    }

    Ok(Highlights {
        top_project,
        busiest_day,
        peak_agents,
        longest_session: best.filter(|b| b.duration_ms > 0),
        total_requests,
        total_projects,
        total_machines,
        cache_hit_pct,
        human_pct,
    })
}

#[derive(Debug, Serialize)]
pub struct DrillDay {
    pub day: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
}

#[derive(Debug, Serialize)]
pub struct DrillItem {
    pub label: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
}

#[derive(Debug, Serialize)]
pub struct DrillReport {
    pub kind: String,
    pub value: String,
    pub tokens: i64,
    pub usd: f64,
    pub requests: i64,
    pub daily: Vec<DrillDay>,
    pub by_model: Vec<DrillItem>,
    pub by_project: Vec<DrillItem>,
    pub by_machine: Vec<DrillItem>,
    pub recent: Vec<crate::model::Event>,
}

fn drill_column(kind: &str) -> Option<&'static str> {
    match kind {
        "provider" => Some("provider"),
        "project" => Some("project"),
        "model" => Some("model"),
        "platform" => Some("source"),
        "machine" => Some("CASE WHEN user != '' THEN user || '@' || machine ELSE machine END"),
        _ => None,
    }
}

pub fn drilldown(conn: &Connection, kind: &str, value: &str, from: i64, to: i64, scope: Scope) -> rusqlite::Result<Option<DrillReport>> {
    let Some(col) = drill_column(kind) else {
        return Ok(None);
    };
    let team = scope.team();
    let where_clause = format!("WHERE ts >= ?1 AND ts < ?2 AND (?3 IS NULL OR team = ?3) AND ({col}) = ?4");

    let (tokens, usd, requests): (i64, f64, i64) = conn.query_row(
        &format!("SELECT COALESCE({TOKENS}, 0), COALESCE(SUM(usd), 0.0), COALESCE(SUM(requests), 0) FROM events {where_clause}"),
        params![from, to, team, value],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;

    let daily = {
        let mut stmt = conn.prepare(&format!(
            "SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS d, {TOKENS}, SUM(usd), SUM(requests)
             FROM events {where_clause} GROUP BY d ORDER BY d"
        ))?;
        let rows = stmt.query_map(params![from, to, team, value], |r| {
            Ok(DrillDay { day: r.get(0)?, tokens: r.get(1)?, usd: r.get(2)?, requests: r.get(3)? })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    let group = |expr: &str| -> rusqlite::Result<Vec<DrillItem>> {
        let mut stmt = conn.prepare(&format!(
            "SELECT {expr} AS k, {TOKENS}, SUM(usd), SUM(requests)
             FROM events {where_clause} GROUP BY k ORDER BY 2 DESC, 3 DESC LIMIT 10"
        ))?;
        let rows = stmt.query_map(params![from, to, team, value], |r| {
            Ok(DrillItem { label: r.get(0)?, tokens: r.get(1)?, usd: r.get(2)?, requests: r.get(3)? })
        })?;
        rows.collect()
    };

    let by_model = group("CASE WHEN model != '' THEN model ELSE provider END")?;
    let by_project = group("CASE WHEN project != '' THEN project ELSE source END")?;
    let by_machine = group("CASE WHEN user != '' THEN user || '@' || machine ELSE machine END")?;

    let recent = {
        let mut stmt = conn.prepare(&format!(
            "SELECT ts, machine, source, provider, account, team, model, job, who, input, output, cache_read, cache_write, usd, dedupe, project, repo, user, requests
             FROM events {where_clause} ORDER BY ts DESC LIMIT 25"
        ))?;
        let rows = stmt.query_map(params![from, to, team, value], |r| {
            Ok(crate::model::Event {
                ts: r.get(0)?,
                machine: r.get(1)?,
                source: r.get(2)?,
                provider: r.get(3)?,
                account: r.get(4)?,
                team: r.get(5)?,
                model: r.get(6)?,
                job: r.get(7)?,
                who: crate::model::Who::parse(&r.get::<_, String>(8)?),
                input: r.get(9)?,
                output: r.get(10)?,
                cache_read: r.get(11)?,
                cache_write: r.get(12)?,
                usd: r.get(13)?,
                dedupe: r.get(14)?,
                project: r.get(15)?,
                repo: r.get(16)?,
                user: r.get(17)?,
                requests: r.get(18)?,
            })
        })?;
        rows.collect::<rusqlite::Result<Vec<_>>>()?
    };

    Ok(Some(DrillReport {
        kind: kind.to_string(),
        value: value.to_string(),
        tokens,
        usd,
        requests,
        daily,
        by_model,
        by_project,
        by_machine,
        recent,
    }))
}
