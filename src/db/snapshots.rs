use rusqlite::{Connection, params};

use crate::model::Snapshot;

pub fn insert_snapshot(conn: &Connection, s: &Snapshot) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO snapshots (at, kind, name, team, data) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![s.at, s.kind, s.name, s.team, s.data.to_string()],
    )?;
    Ok(())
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
