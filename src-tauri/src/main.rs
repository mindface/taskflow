#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod db;
mod migrations;
mod models;
mod window_capture;

use db::init_db::{init_db, init_schedule_db};
use migrations::run_migrations::run_migrations;

use crate::models::state::PreviewState;
use crate::models::state::ScheduleState;
use std::sync::Mutex;
use std::time::Duration;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[cfg(target_os = "macos")]
const CLIPBOARD_SHORTCUT: &str = "Cmd+Shift+P";

#[cfg(not(target_os = "macos"))]
const CLIPBOARD_SHORTCUT: &str = "Ctrl+Shift+P";

/// Watches clipboard changes outside the shortcut callback, so native Cmd/Ctrl+C
/// continues to work without blocking the OS keyboard event handler.
fn start_clipboard_history_monitor(app: tauri::AppHandle) {
  std::thread::spawn(move || {
    // Do not save clipboard content that existed before Taskflow started.
    let mut last_content = app.clipboard().read_text().ok();

    loop {
      std::thread::sleep(Duration::from_millis(250));

      let Ok(content) = app.clipboard().read_text() else {
        continue;
      };

      if last_content.as_ref() == Some(&content) {
        continue;
      }

      last_content = Some(content.clone());
      if let Err(error) = db::clipboard_history::save_clipboard_content(&content) {
        log::error!("Failed to save clipboard history: {error}");
      }
    }
  });
}

fn load_runtime_env() {
  let mut candidates = Vec::new();

  if let Ok(current_dir) = std::env::current_dir() {
    candidates.push(current_dir.join(".env"));
    candidates.push(current_dir.join(".env.local"));
    candidates.push(current_dir.join(".env.production"));
    candidates.push(current_dir.join("../.env"));
    candidates.push(current_dir.join("../.env.local"));
    candidates.push(current_dir.join("../.env.production"));
  }

  if let Ok(exe) = std::env::current_exe() {
    if let Some(dir) = exe.parent() {
      candidates.push(dir.join(".env"));
      candidates.push(dir.join(".env.local"));
      candidates.push(dir.join(".env.production"));
      if let Some(parent) = dir.parent() {
        candidates.push(parent.join(".env"));
        candidates.push(parent.join(".env.local"));
        candidates.push(parent.join(".env.production"));
      }
    }
  }

  let mut seen = std::collections::HashSet::new();
  for path in candidates {
    if path.is_file() {
      let key = path.to_string_lossy().to_string();
      if seen.insert(key.clone()) {
        match dotenvy::from_path(&path) {
          Ok(_) => println!("Loaded env file: {}", path.display()),
          Err(error) => println!("Skipping env file {}: {}", path.display(), error),
        }
      }
    }
  }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
  crate::commands::user::init_firebase_credentials_from_user_config();
  load_runtime_env();

  if let Ok(path) = std::env::var("GOOGLE_APPLICATION_CREDENTIALS") {
    println!("認証ファイルを読み込みました: {}", path);
  } else {
    println!("警告: GOOGLE_APPLICATION_CREDENTIALS が設定されていません");
  }

  init_db().unwrap();
  init_schedule_db().unwrap();
  run_migrations().unwrap();

  // if let Ok(firebase_uid) = std::env::var("FIREBASE_UID") {
  //   let _ = crate::commands::user::ensure_user_credential_config(&firebase_uid);
  //   if let Ok(Some(path)) = crate::commands::user::load_saved_user_firebase_credential(&firebase_uid) {
  //     let _ = crate::commands::firestore::google_credentials::apply_saved_google_credentials(&path);
  //   }
  // }

  tauri::Builder::default()
    .plugin(tauri_plugin_clipboard_manager::init())
    .plugin(
      tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, _shortcut, event| {
          if event.state() != ShortcutState::Pressed {
            return;
          }

          match app.clipboard().read_text() {
            Ok(content) => {
              if let Err(error) = db::clipboard_history::save_clipboard_content(&content) {
                log::error!("Failed to save clipboard history: {error}");
              }
            }
            Err(error) => log::error!("Failed to read clipboard text: {error}"),
          }
        })
        .build(),
    )
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_dialog::init())
    .manage(Mutex::new(PreviewState::default()))
    .manage(Mutex::new(ScheduleState::default()))
    .setup(|app| {
      start_clipboard_history_monitor(app.handle().clone());
      app
        .global_shortcut()
        .register(CLIPBOARD_SHORTCUT)
        .map_err(|error| format!("Failed to register {CLIPBOARD_SHORTCUT}: {error}"))?;

      commands::window_view::open_initial_windows(app.handle())?;
      Ok(())
    })
    .on_window_event(|window, event| {
      commands::window_view::handle_app_window_event(window, event);
    })
    .invoke_handler(tauri::generate_handler![
      commands::file_operations::add_file,
      commands::file_operations::list_files,
      commands::file_operations::list_image_files,
      commands::file_operations::reading_file,
      commands::file_operations::read_binary_file,
      commands::file_operations::writing_file,
      commands::file_operations::write_binary_file,
      commands::file_operations::ensure_image_dir,
      commands::file_operations::get_desktop_path,
      commands::file_operations::deleting_file,
      commands::file_operations::export_pdf,
      commands::file_operations::export_notes,
      commands::file_operations::import_notes,
      commands::file_operations::store_uploaded_data_file,
      commands::file_operations::read_uploaded_data_file_preview,
      commands::file_operations::read_uploaded_molecule,
      commands::file_operations::get_uploaded_3d_model_path,
      commands::file_operations::save_cad_process_snapshot,
      commands::file_operations::read_cad_process_snapshot,
      commands::file_operations::delete_cad_process_snapshot,
      commands::file_operations::delete_uploaded_data_file,
      // SQL Memo commands
      commands::sql_memo::add_note,
      commands::sql_memo::list_notes,
      commands::sql_memo::get_note,
      commands::sql_memo::update_note,
      commands::sql_memo::delete_note,
      commands::sql_memo::get_note_detail,
      commands::note_tags::list_notes_with_tags,
      commands::note_tags::update_note_tags,
      commands::note_tags::get_note_tags,
      commands::note_tags::create_note_with_tags,
      commands::note_tags::save_note_with_tags,
      commands::tasks::create_task,
      commands::tasks::list_tasks,
      commands::tasks::update_task,
      commands::tasks::delete_task,
      commands::tasks::add_task_component,
      commands::tasks::list_task_components,
      commands::tasks::remove_task_component,
      commands::search_memo::add_search_memo::add_llm_memo,
      commands::search_memo::list_search_memo::list_llm_memo,
      commands::search_memo::get_search_memo::get_llm_memo,
      commands::search_memo::update_search_memo::update_llm_memo,
      commands::search_memo::delete_search_memo::delete_llm_memo,
      commands::search::common_items::search_common_items,
      commands::comparison_records::create_comparison_record,
      commands::comparison_records::list_comparison_records,
      commands::comparison_records::delete_comparison_record,
      // commands::sql_memo::list_concepts,
      // commands::sql_memo::get_note_detail,
      // commands::sql_memo::search_concepts,
      commands::window_view::open_preview_window,
      commands::window_view::sync_content_to_preview,
      commands::window_view::open_submemo_window,
      commands::window_view::sync_note_data_to_preview,
      commands::window_view::start_main_window,
      commands::window_view::get_current_preview_content,
      commands::turso_notes::turso_create_table,
      commands::turso_notes::turso_create_share_note,
      commands::turso_notes::turso_insert_share_note,
      commands::turso_notes::turso_list_share_notes,
      commands::turso_notes::turso_get_share_note,
      commands::turso_notes::turso_update_share_note,
      commands::turso_notes::turso_delete_share_note,
      commands::view_schedule_window::sync_schedule_to_preview,
      commands::view_schedule_window::open_schedule_window,
      commands::view_schedule_window::get_target_schedule_content,
      commands::window_manager::get_all_windows,
      commands::window_manager::get_all_windows_with_thumbnails,
      commands::window_manager::list_app_windows,
      commands::window_manager::focus_app_window,
      commands::window_manager::set_app_window_always_on_top,
      commands::window_manager::set_window_page_path,
      commands::window_manager::remove_window,
      commands::window_manager::capture_window,
      commands::window_manager::focus_window,
      commands::window_manager::test_enum_windows,
      commands::concept::add_concept::add_concept,
      commands::concept::add_concept_process_factor::add_concept_process_factor,
      commands::concept::add_concept_relation::add_concept_relation,
      commands::concept::add_concept_to_note::add_concept_to_note,
      commands::concept::add_note_concept::add_note_concept,
      commands::concept::list_concepts::list_concepts,
      commands::search::note_concepts::search_note_concepts,
      commands::schedule::add_schedule_task::add_schedule_task,
      commands::schedule::update_schedule_task::update_schedule_task,
      commands::schedule::update_schedule_task::update_start_task,
      commands::schedule::update_schedule_task::update_end_task,
      commands::schedule::add_schedule::add_schedule,
      commands::schedule::update_schedule::update_schedule,
      commands::schedule::delete_schedule::delete_schedule,
      commands::schedule::get_schedule::get_schedule_detail,
      commands::schedule::get_schedule::get_schedule_detail_list,
      commands::schedule::list_schedule_task::list_schedule_task,
      commands::schedule::update_list_schedule_task::update_list_schedule_task,
      commands::firestore::andoroid_list_note::andoroid_list_note,
      commands::firestore::andoroid_update_note::andoroid_update_note,
      commands::firestore::andoroid_list_symbol::andoroid_list_symbol,
      commands::firestore::andoroid_update_symbol::andoroid_update_symbol,
      commands::firestore::andoroid_create_symbol::andoroid_create_symbol,
      commands::user::add_user,
      commands::user::list_users,
      commands::user::save_user_firebase_credential,
      commands::user::get_user_firebase_credential,
      commands::user::update_user,
      commands::user::apply_user_turso_credentials,
      db::db_stats::get_db_stats,
      db::clipboard_history::list_clipboard_history,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");

  Ok(())
}
