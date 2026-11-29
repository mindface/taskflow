use rusqlite::Connection;

pub fn up(conn: &Connection) -> Result<(), String> {
  conn
    .execute_batch(
      "
        CREATE TABLE comparison_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            details TEXT NOT NULL,
            connection_conditions TEXT NOT NULL,
            links_json TEXT NOT NULL,
            tags_json TEXT NOT NULL,
            window_snapshot_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE INDEX comparison_records_created_at_idx
        ON comparison_records(created_at DESC);
        ",
    )
    .map_err(|e| e.to_string())?;

  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn creates_comparison_record_storage() {
    let conn = Connection::open_in_memory().unwrap();

    up(&conn).unwrap();

    let table_exists: bool = conn
      .query_row(
        "SELECT EXISTS(
           SELECT 1 FROM sqlite_master
           WHERE type = 'table' AND name = 'comparison_records'
         )",
        [],
        |row| row.get(0),
      )
      .unwrap();
    assert!(table_exists);
  }
}
