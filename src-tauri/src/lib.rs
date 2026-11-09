pub mod commands;
pub mod state;

use commands::*;
use state::AppState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt::init();

    let app_state = AppState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            get_system_overview,
            list_volumes,
            list_allowlisted_actions,
            check_low_disk_space,
            get_system_audit,
            start_scan,
            cancel_scan,
            list_suggestions,
            list_duplicates,
            preview_cleanup_plan,
            execute_cleanup_plan,
            run_tool_action,
            move_folder_to_drive,
            undo_move_folder,
            get_schedule_settings,
            set_schedule_settings,
            run_scheduled_cleanup_now,
            restore_item,
            list_software,
            open_uninstaller,
            pick_directory,
            reveal_path,
            get_history
        ])
        .run(tauri::generate_context!())
        .expect("error while running cleora application");
}
