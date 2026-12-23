mod bluetooth;
mod sharing;
mod storage;
mod sync;
use storage::{Database, Note};
use tauri::{Manager, State};

#[tauri::command]
fn list_notes(db: State<std::sync::Arc<Database>>) -> Result<Vec<Note>, String> {
    db.list()
}
#[tauri::command]
fn search_notes(db: State<std::sync::Arc<Database>>, query: String) -> Result<Vec<Note>, String> {
    db.search(&query)
}
#[tauri::command]
fn save_note(db: State<std::sync::Arc<Database>>, note: Note) -> Result<Note, String> {
    db.save(note)
}
#[tauri::command]
fn create_backup(db: State<std::sync::Arc<Database>>) -> Result<String, String> {
    db.export()
}
#[tauri::command]
fn restore_backup(db: State<std::sync::Arc<Database>>, content: String) -> Result<usize, String> {
    db.restore(&content)
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(sharing::init())
        .plugin(bluetooth::init())
        .on_page_load(|_webview, _payload| {
            #[cfg(desktop)]
            if matches!(_payload.event(), tauri::webview::PageLoadEvent::Finished) {
                if let Some(window) = _webview.app_handle().get_webview_window("main") {
                    let _ = window.show();
                }
            }
        })
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = Database::open(&dir).map_err(std::io::Error::other)?;
            let db = std::sync::Arc::new(db);
            app.manage(db.clone());
            bluetooth::resume(db, app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_notes,
            search_notes,
            save_note,
            create_backup,
            restore_backup,
            sync::sync_conflicts,
            bluetooth::bt_status,
            bluetooth::bt_enable,
            bluetooth::bt_disable,
            bluetooth::bt_devices,
            bluetooth::bt_pair,
            bluetooth::bt_sync,
            bluetooth::bt_forget,
            sharing::share_text,
            sharing::set_app_theme
        ])
        .run(tauri::generate_context!())
        .expect("Unable to start Daybook");
}
