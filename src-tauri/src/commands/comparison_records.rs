use crate::db::db_core::get_conn;
use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonWindowSnapshot {
  pub window_id: String,
  pub page_name: String,
  pub left: f64,
  pub top: f64,
  pub width: f64,
  pub height: f64,
  pub stack_order: usize,
  pub page_content: ComparisonPageContent,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonPageContent {
  pub visible_text: String,
  pub form_values: Vec<ComparisonFormValue>,
  #[serde(default)]
  pub canvas_images: Vec<String>,
  #[serde(default)]
  pub capture_warnings: Vec<String>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonFormValue {
  #[serde(default)]
  pub key: Option<String>,
  pub label: String,
  pub value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateComparisonRecord {
  pub title: String,
  pub details: String,
  pub connection_conditions: String,
  pub links: Vec<String>,
  pub tags: Vec<String>,
  pub windows: Vec<ComparisonWindowSnapshot>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComparisonRecord {
  pub id: i64,
  pub title: String,
  pub details: String,
  pub connection_conditions: String,
  pub links: Vec<String>,
  pub tags: Vec<String>,
  pub windows: Vec<ComparisonWindowSnapshot>,
  pub created_at: String,
}

#[tauri::command]
pub fn create_comparison_record(input: CreateComparisonRecord) -> Result<ComparisonRecord, String> {
  let title = input.title.trim();
  if title.is_empty() {
    return Err("Comparison record title must not be empty".to_string());
  }
  if title.chars().count() > 200 {
    return Err("Comparison record title must be 200 characters or fewer".to_string());
  }
  if input.details.len() > 100_000 || input.connection_conditions.len() > 100_000 {
    return Err("Comparison record text fields must be 100 KB or smaller".to_string());
  }
  if input.links.len() > 100 || input.tags.len() > 100 || input.windows.len() > 100 {
    return Err("Comparison record supports at most 100 links, tags, and windows".to_string());
  }

  let links_json = serde_json::to_string(&input.links)
    .map_err(|e| format!("Serialize comparison links error: {e}"))?;
  let tags_json = serde_json::to_string(&input.tags)
    .map_err(|e| format!("Serialize comparison tags error: {e}"))?;
  let windows_json = serde_json::to_string(&input.windows)
    .map_err(|e| format!("Serialize comparison windows error: {e}"))?;
  if windows_json.len() > 8 * 1024 * 1024 {
    return Err("Comparison window snapshot exceeds the 8 MiB limit".to_string());
  }
  let created_at = Utc::now().to_rfc3339();
  let conn = get_conn()?;
  conn
    .execute(
      "INSERT INTO comparison_records
        (title, details, connection_conditions, links_json, tags_json, window_snapshot_json, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
      params![
        title,
        input.details.trim(),
        input.connection_conditions.trim(),
        links_json,
        tags_json,
        windows_json,
        created_at
      ],
    )
    .map_err(|e| format!("Create comparison record error: {e}"))?;

  Ok(ComparisonRecord {
    id: conn.last_insert_rowid(),
    title: title.to_string(),
    details: input.details.trim().to_string(),
    connection_conditions: input.connection_conditions.trim().to_string(),
    links: input.links,
    tags: input.tags,
    windows: input.windows,
    created_at,
  })
}

#[tauri::command]
pub fn list_comparison_records() -> Result<Vec<ComparisonRecord>, String> {
  let conn = get_conn()?;
  let mut statement = conn
    .prepare(
      "SELECT id, title, details, connection_conditions, links_json, tags_json,
              window_snapshot_json, created_at
       FROM comparison_records
       ORDER BY created_at DESC, id DESC",
    )
    .map_err(|e| format!("Prepare comparison record list error: {e}"))?;

  let rows = statement
    .query_map([], |row| {
      Ok((
        row.get::<_, i64>(0)?,
        row.get::<_, String>(1)?,
        row.get::<_, String>(2)?,
        row.get::<_, String>(3)?,
        row.get::<_, String>(4)?,
        row.get::<_, String>(5)?,
        row.get::<_, String>(6)?,
        row.get::<_, String>(7)?,
      ))
    })
    .map_err(|e| format!("Query comparison records error: {e}"))?;

  let mut records = Vec::new();
  for row in rows {
    let (id, title, details, connection_conditions, links, tags, windows, created_at) =
      row.map_err(|e| format!("Read comparison record error: {e}"))?;
    records.push(ComparisonRecord {
      id,
      title,
      details,
      connection_conditions,
      links: serde_json::from_str(&links)
        .map_err(|e| format!("Deserialize comparison links error: {e}"))?,
      tags: serde_json::from_str(&tags)
        .map_err(|e| format!("Deserialize comparison tags error: {e}"))?,
      windows: serde_json::from_str(&windows)
        .map_err(|e| format!("Deserialize comparison windows error: {e}"))?,
      created_at,
    });
  }

  Ok(records)
}

#[tauri::command]
pub fn delete_comparison_record(id: i64) -> Result<(), String> {
  let conn = get_conn()?;
  let deleted = conn
    .execute("DELETE FROM comparison_records WHERE id = ?1", [id])
    .map_err(|e| format!("Delete comparison record error: {e}"))?;
  if deleted == 0 {
    return Err(format!("Comparison record {id} was not found"));
  }
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn reads_snapshots_saved_before_canvas_metadata_was_added() {
    let snapshot: ComparisonWindowSnapshot = serde_json::from_str(
      r#"{
        "windowId":"window-1",
        "pageName":"searchTotal",
        "left":10,
        "top":20,
        "width":600,
        "height":400,
        "stackOrder":0,
        "pageContent":{
          "visibleText":"previous results",
          "formValues":[{"label":"title","value":"query"}]
        }
      }"#,
    )
    .unwrap();

    assert_eq!(snapshot.page_content.form_values[0].value, "query");
    assert!(snapshot.page_content.form_values[0].key.is_none());
    assert!(snapshot.page_content.canvas_images.is_empty());
  }
}
