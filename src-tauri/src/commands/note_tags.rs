use crate::db::db_core::get_conn;
use chrono::Utc;
use rusqlite::params;
use serde::Serialize;

#[derive(Serialize)]
pub struct TaggedNote {
  id: i64,
  title: String,
  content: String,
  created_at: String,
  updated_at: String,
  tags: Vec<String>,
}

#[tauri::command]
pub fn list_notes_with_tags() -> Result<Vec<TaggedNote>, String> {
  let conn = get_conn()?;
  let mut statement = conn
    .prepare(
      "SELECT id, title, content, created_at, updated_at, tags_json
       FROM notes ORDER BY updated_at DESC",
    )
    .map_err(|error| format!("Prepare tagged notes query error: {error}"))?;
  let rows = statement
    .query_map([], |row| {
      let note_id = row.get::<_, i64>(0)?;
      let tags_json = row.get::<_, String>(5)?;
      let tags = serde_json::from_str::<Vec<String>>(&tags_json).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(5, rusqlite::types::Type::Text, Box::new(error))
      })?;
      Ok(TaggedNote {
        id: note_id,
        title: row.get(1)?,
        content: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
        tags,
      })
    })
    .map_err(|error| format!("Query tagged notes error: {error}"))?;

  rows
    .map(|row| row.map_err(|error| format!("Read tagged note row error: {error}")))
    .collect()
}

#[tauri::command]
pub fn update_note_tags(id: i64, tags: Vec<String>) -> Result<(), String> {
  let tags = normalize_tags(tags);
  let tags_json =
    serde_json::to_string(&tags).map_err(|error| format!("Serialize note tags error: {error}"))?;
  let now = Utc::now().to_rfc3339();
  let conn = get_conn()?;
  let updated = conn
    .execute(
      "UPDATE notes SET tags_json = ?1, updated_at = ?2 WHERE id = ?3",
      params![tags_json, now, id],
    )
    .map_err(|error| format!("Update note tags error: {error}"))?;
  if updated == 0 {
    return Err(format!("Note {id} does not exist"));
  }
  Ok(())
}

#[tauri::command]
pub fn get_note_tags(id: i64) -> Result<Vec<String>, String> {
  let conn = get_conn()?;
  let tags_json = conn
    .query_row(
      "SELECT tags_json FROM notes WHERE id = ?1",
      params![id],
      |row| row.get::<_, String>(0),
    )
    .map_err(|error| format!("Get note tags error: {error}"))?;
  serde_json::from_str(&tags_json).map_err(|error| format!("Parse note tags error: {error}"))
}

#[tauri::command]
pub fn create_note_with_tags(
  title: String,
  content: String,
  tags: Vec<String>,
) -> Result<i64, String> {
  let tags_json = serde_json::to_string(&normalize_tags(tags))
    .map_err(|error| format!("Serialize note tags error: {error}"))?;
  let conn = get_conn()?;
  let now = Utc::now().to_rfc3339();
  conn
    .execute(
      "INSERT INTO notes (title, content, created_at, updated_at, tags_json)
       VALUES (?1, ?2, ?3, ?3, ?4)",
      params![title, content, now, tags_json],
    )
    .map_err(|error| format!("Create note with tags error: {error}"))?;
  Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub fn save_note_with_tags(
  id: i64,
  title: String,
  content: String,
  tags: Vec<String>,
) -> Result<(), String> {
  let tags_json = serde_json::to_string(&normalize_tags(tags))
    .map_err(|error| format!("Serialize note tags error: {error}"))?;
  let conn = get_conn()?;
  let now = Utc::now().to_rfc3339();
  let updated = conn
    .execute(
      "UPDATE notes
       SET title = ?1, content = ?2, tags_json = ?3, updated_at = ?4
       WHERE id = ?5",
      params![title, content, tags_json, now, id],
    )
    .map_err(|error| format!("Save note with tags error: {error}"))?;
  if updated == 0 {
    return Err(format!("Note {id} does not exist"));
  }
  Ok(())
}

fn normalize_tags(tags: Vec<String>) -> Vec<String> {
  let mut normalized = Vec::new();
  for tag in tags {
    let tag = tag.trim();
    if !tag.is_empty() && !normalized.iter().any(|existing| existing == tag) {
      normalized.push(tag.to_string());
    }
  }
  normalized
}

#[cfg(test)]
mod tests {
  use super::normalize_tags;

  #[test]
  fn trims_and_deduplicates_tags() {
    assert_eq!(
      normalize_tags(vec![
        " rust ".to_string(),
        "".to_string(),
        "rust".to_string(),
        " design ".to_string(),
      ]),
      vec!["rust".to_string(), "design".to_string()]
    );
  }
}
