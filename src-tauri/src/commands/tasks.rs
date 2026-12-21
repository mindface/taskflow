use crate::db::db_core::get_conn;
use chrono::Utc;
use rusqlite::params;
use serde::Serialize;

const COMPONENT_TYPES: [&str; 3] = ["note", "llm_memo", "concept"];

#[derive(Serialize)]
pub struct Task {
  id: i64,
  title: String,
  detail: String,
  status: String,
  priority: i64,
  due_at: Option<String>,
  created_at: String,
  updated_at: String,
  completed_at: Option<String>,
}

#[derive(Serialize)]
pub struct TaskComponent {
  id: i64,
  task_id: i64,
  component_type: String,
  component_id: i64,
  added_at: String,
}

#[tauri::command]
pub fn create_task(
  title: String,
  detail: String,
  priority: i64,
  due_at: Option<String>,
) -> Result<i64, String> {
  validate_task_fields(&title, &priority, "todo")?;
  let conn = get_conn()?;
  let now = Utc::now().to_rfc3339();
  conn
    .execute(
      "INSERT INTO tasks (title, detail, priority, due_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
      params![title.trim(), detail, priority, due_at, now],
    )
    .map_err(|error| format!("Create task error: {error}"))?;
  Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub fn list_tasks() -> Result<Vec<Task>, String> {
  let conn = get_conn()?;
  let mut statement = conn
    .prepare(
      "SELECT id, title, detail, status, priority, due_at, created_at, updated_at, completed_at
       FROM tasks ORDER BY
         CASE status WHEN 'done' THEN 1 ELSE 0 END,
         due_at IS NULL, due_at, priority, updated_at DESC",
    )
    .map_err(|error| format!("Prepare tasks query error: {error}"))?;
  let rows = statement
    .query_map([], |row| {
      Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        detail: row.get(2)?,
        status: row.get(3)?,
        priority: row.get(4)?,
        due_at: row.get(5)?,
        created_at: row.get(6)?,
        updated_at: row.get(7)?,
        completed_at: row.get(8)?,
      })
    })
    .map_err(|error| format!("Query tasks error: {error}"))?;

  rows
    .map(|row| row.map_err(|error| format!("Read task row error: {error}")))
    .collect()
}

#[tauri::command]
pub fn update_task(
  id: i64,
  title: String,
  detail: String,
  status: String,
  priority: i64,
  due_at: Option<String>,
) -> Result<(), String> {
  validate_task_fields(&title, &priority, &status)?;
  let conn = get_conn()?;
  let now = Utc::now().to_rfc3339();
  let completed_at = if status == "done" {
    Some(now.clone())
  } else {
    None
  };
  let updated = conn
    .execute(
      "UPDATE tasks
       SET title = ?1, detail = ?2, status = ?3, priority = ?4, due_at = ?5,
           updated_at = ?6, completed_at = ?7
       WHERE id = ?8",
      params![
        title.trim(),
        detail,
        status,
        priority,
        due_at,
        now,
        completed_at,
        id
      ],
    )
    .map_err(|error| format!("Update task error: {error}"))?;
  if updated == 0 {
    return Err(format!("Task {id} does not exist"));
  }
  Ok(())
}

#[tauri::command]
pub fn delete_task(id: i64) -> Result<(), String> {
  let conn = get_conn()?;
  conn
    .execute("DELETE FROM tasks WHERE id = ?1", params![id])
    .map_err(|error| format!("Delete task error: {error}"))?;
  Ok(())
}

#[tauri::command]
pub fn add_task_component(
  task_id: i64,
  component_type: String,
  component_id: i64,
) -> Result<i64, String> {
  if !COMPONENT_TYPES.contains(&component_type.as_str()) {
    return Err(format!(
      "Unsupported component type '{component_type}'. Expected note, llm_memo, or concept"
    ));
  }

  let conn = get_conn()?;
  let source_table = match component_type.as_str() {
    "note" => "notes",
    "llm_memo" => "llm_memos",
    "concept" => "concepts",
    _ => unreachable!("component type was validated"),
  };
  let source_exists = conn
    .query_row(
      &format!("SELECT EXISTS(SELECT 1 FROM {source_table} WHERE id = ?1)"),
      params![component_id],
      |row| row.get::<_, bool>(0),
    )
    .map_err(|error| format!("Check task component source error: {error}"))?;
  if !source_exists {
    return Err(format!(
      "Component {component_type} with id {component_id} does not exist"
    ));
  }

  let now = Utc::now().to_rfc3339();
  conn
    .execute(
      "INSERT INTO task_components (task_id, component_type, component_id, added_at)
       VALUES (?1, ?2, ?3, ?4)",
      params![task_id, component_type, component_id, now],
    )
    .map_err(|error| format!("Add task component error: {error}"))?;
  Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub fn list_task_components(task_id: i64) -> Result<Vec<TaskComponent>, String> {
  let conn = get_conn()?;
  let mut statement = conn
    .prepare(
      "SELECT id, task_id, component_type, component_id, added_at
       FROM task_components WHERE task_id = ?1 ORDER BY added_at, id",
    )
    .map_err(|error| format!("Prepare task components query error: {error}"))?;
  let rows = statement
    .query_map(params![task_id], |row| {
      Ok(TaskComponent {
        id: row.get(0)?,
        task_id: row.get(1)?,
        component_type: row.get(2)?,
        component_id: row.get(3)?,
        added_at: row.get(4)?,
      })
    })
    .map_err(|error| format!("Query task components error: {error}"))?;

  rows
    .map(|row| row.map_err(|error| format!("Read task component row error: {error}")))
    .collect()
}

#[tauri::command]
pub fn remove_task_component(
  task_id: i64,
  component_type: String,
  component_id: i64,
) -> Result<(), String> {
  if !COMPONENT_TYPES.contains(&component_type.as_str()) {
    return Err(format!("Unsupported component type '{component_type}'"));
  }
  let conn = get_conn()?;
  let removed = conn
    .execute(
      "DELETE FROM task_components
       WHERE task_id = ?1 AND component_type = ?2 AND component_id = ?3",
      params![task_id, component_type, component_id],
    )
    .map_err(|error| format!("Remove task component error: {error}"))?;
  if removed == 0 {
    return Err("Task component does not exist".to_string());
  }
  Ok(())
}

fn validate_task_fields(title: &str, priority: &i64, status: &str) -> Result<(), String> {
  if title.trim().is_empty() {
    return Err("Task title must not be empty".to_string());
  }
  if !(1..=5).contains(priority) {
    return Err("Task priority must be between 1 and 5".to_string());
  }
  if !["todo", "in_progress", "blocked", "done"].contains(&status) {
    return Err(format!("Unsupported task status '{status}'"));
  }
  Ok(())
}
