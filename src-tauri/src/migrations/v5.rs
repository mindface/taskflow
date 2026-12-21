use rusqlite::Connection;

pub fn up(conn: &Connection) -> Result<(), String> {
  conn
    .execute_batch(
      "
        ALTER TABLE notes
        ADD COLUMN category TEXT NOT NULL DEFAULT '';

        ALTER TABLE notes
        ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';

        CREATE TABLE tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            detail TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'todo'
                CHECK (status IN ('todo', 'in_progress', 'blocked', 'done')),
            priority INTEGER NOT NULL DEFAULT 3
                CHECK (priority BETWEEN 1 AND 5),
            due_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            completed_at TEXT
        );

        CREATE INDEX tasks_status_due_at_idx
        ON tasks(status, due_at);

        CREATE TABLE task_components (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
            component_type TEXT NOT NULL
                CHECK (component_type IN ('note', 'llm_memo', 'concept')),
            component_id INTEGER NOT NULL,
            added_at TEXT NOT NULL,
            UNIQUE (task_id, component_type, component_id)
        );

        CREATE INDEX task_components_task_idx
        ON task_components(task_id);

        CREATE TRIGGER task_components_validate_insert
        BEFORE INSERT ON task_components
        BEGIN
            SELECT CASE
                WHEN NOT EXISTS (SELECT 1 FROM tasks WHERE id = NEW.task_id)
                THEN RAISE(ABORT, 'task does not exist')
                WHEN NEW.component_type = 'note'
                    AND NOT EXISTS (SELECT 1 FROM notes WHERE id = NEW.component_id)
                THEN RAISE(ABORT, 'note does not exist')
                WHEN NEW.component_type = 'llm_memo'
                    AND NOT EXISTS (SELECT 1 FROM llm_memos WHERE id = NEW.component_id)
                THEN RAISE(ABORT, 'llm_memo does not exist')
                WHEN NEW.component_type = 'concept'
                    AND NOT EXISTS (SELECT 1 FROM concepts WHERE id = NEW.component_id)
                THEN RAISE(ABORT, 'concept does not exist')
            END;
        END;

        CREATE TRIGGER task_components_validate_update
        BEFORE UPDATE OF task_id, component_type, component_id ON task_components
        BEGIN
            SELECT CASE
                WHEN NOT EXISTS (SELECT 1 FROM tasks WHERE id = NEW.task_id)
                THEN RAISE(ABORT, 'task does not exist')
                WHEN NEW.component_type = 'note'
                    AND NOT EXISTS (SELECT 1 FROM notes WHERE id = NEW.component_id)
                THEN RAISE(ABORT, 'note does not exist')
                WHEN NEW.component_type = 'llm_memo'
                    AND NOT EXISTS (SELECT 1 FROM llm_memos WHERE id = NEW.component_id)
                THEN RAISE(ABORT, 'llm_memo does not exist')
                WHEN NEW.component_type = 'concept'
                    AND NOT EXISTS (SELECT 1 FROM concepts WHERE id = NEW.component_id)
                THEN RAISE(ABORT, 'concept does not exist')
            END;
        END;

        CREATE TRIGGER task_components_cleanup_task
        AFTER DELETE ON tasks
        BEGIN
            DELETE FROM task_components WHERE task_id = OLD.id;
        END;

        CREATE TRIGGER task_components_cleanup_note
        AFTER DELETE ON notes
        BEGIN
            DELETE FROM task_components
            WHERE component_type = 'note' AND component_id = OLD.id;
        END;

        CREATE TRIGGER task_components_cleanup_llm_memo
        AFTER DELETE ON llm_memos
        BEGIN
            DELETE FROM task_components
            WHERE component_type = 'llm_memo' AND component_id = OLD.id;
        END;

        CREATE TRIGGER task_components_cleanup_concept
        AFTER DELETE ON concepts
        BEGIN
            DELETE FROM task_components
            WHERE component_type = 'concept' AND component_id = OLD.id;
        END;
        ",
    )
    .map_err(|error| format!("Task schema migration error: {error}"))?;

  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn adds_task_components_and_note_metadata_without_losing_existing_notes() {
    let conn = Connection::open_in_memory().unwrap();
    conn
      .execute_batch(
        "
        CREATE TABLE notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE llm_memos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            tag TEXT NOT NULL,
            role TEXT NOT NULL
        );
        CREATE TABLE concepts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            description TEXT,
            infolink TEXT,
            tag TEXT NOT NULL
        );
        INSERT INTO notes (title, content, created_at, updated_at)
        VALUES ('existing note', 'keep this', 'created', 'updated');
        INSERT INTO llm_memos (title, content, created_at, updated_at, tag, role)
        VALUES ('llm memo', 'content', 'created', 'updated', '', '');
        INSERT INTO concepts (name, tag) VALUES ('concept', '');
      ",
      )
      .unwrap();

    up(&conn).unwrap();

    let (title, content, category, tags_json): (String, String, String, String) = conn
      .query_row(
        "SELECT title, content, category, tags_json FROM notes WHERE id = 1",
        [],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
      )
      .unwrap();
    assert_eq!(title, "existing note");
    assert_eq!(content, "keep this");
    assert_eq!(category, "");
    assert_eq!(tags_json, "[]");

    conn
      .execute(
        "INSERT INTO tasks (title, created_at, updated_at) VALUES ('task', 'now', 'now')",
        [],
      )
      .unwrap();
    for (component_type, component_id) in [("note", 1), ("llm_memo", 1), ("concept", 1)] {
      conn
        .execute(
          "INSERT INTO task_components (task_id, component_type, component_id, added_at)
           VALUES (1, ?1, ?2, 'now')",
          (component_type, component_id),
        )
        .unwrap();
    }

    let component_count: i64 = conn
      .query_row(
        "SELECT COUNT(*) FROM task_components WHERE task_id = 1",
        [],
        |row| row.get(0),
      )
      .unwrap();
    assert_eq!(component_count, 3);

    conn.execute("DELETE FROM notes WHERE id = 1", []).unwrap();
    let note_component_count: i64 = conn
      .query_row(
        "SELECT COUNT(*) FROM task_components WHERE component_type = 'note'",
        [],
        |row| row.get(0),
      )
      .unwrap();
    assert_eq!(note_component_count, 0);
  }
}
