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
