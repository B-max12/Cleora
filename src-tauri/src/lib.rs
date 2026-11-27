pub mod commands;
pub mod state;

use commands::*;
use state::AppState;
use tauri::Manager;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt::init();

    let app_state = AppState::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .setup(|app| {
            let show_item = MenuItem::with_id(app, "show", "Show Cleora", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Cleora", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::with_id("cleora-tray")
                .menu(&menu)
                .tooltip("Cleora v0.1.0")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_system_overview,
            list_volumes,
            get_smart_drive_report,
            list_allowlisted_actions,
            check_low_disk_space,
            get_system_audit,
            start_scan,
            cancel_scan,
            list_suggestions,
            list_duplicates,
            list_similar_duplicates,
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
            get_history,
            get_storage_intelligence,
            get_system_health,
            list_operation_journal,
            analyze_developer_environments,
            get_privacy_audit,
            export_local_report
        ])
        .run(tauri::generate_context!())
        .expect("error while running cleora application");
}
