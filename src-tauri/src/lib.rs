pub mod commands;
pub mod state;

use commands::*;
use state::AppState;
use tauri::{Emitter, Manager};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt::init();

    let app_state = AppState::new();

    // Restore persisted user-defined "Never Touch" locked folders into ProtectedPathEngine
    if let Ok(locks) = cleora_db::ScanRepository::list_custom_locks(&app_state.db) {
        let paths: Vec<String> = locks.into_iter().map(|l| l.path).collect();
        cleora_policy::ProtectedPathEngine::set_custom_protected_paths(paths);
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .setup(|app| {
            let vols = cleora_platform::VolumeProvider::list_volumes();
            let drive_status_label = vols
                .first()
                .map(|v| {
                    let free_gb = (v.available_bytes as f64) / 1_073_741_824.0;
                    format!("Main Drive: {:.1} GB free ({})", free_gb, v.mount_point)
                })
                .unwrap_or_else(|| "Cleora Storage Advisor".into());

            let status_item = MenuItem::with_id(app, "status", drive_status_label, false, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let show_item = MenuItem::with_id(app, "show", "Show Cleora", true, None::<&str>)?;
            let cleanup_item = MenuItem::with_id(app, "cleanup", "Open Clean Up Hub", true, None::<&str>)?;
            let compress_item = MenuItem::with_id(app, "compress", "Open Lossless Compressor", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Cleora", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&status_item, &sep, &show_item, &cleanup_item, &compress_item, &quit_item],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("cleora-tray")
                .menu(&menu)
                .tooltip("Cleora v0.3.0")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "cleanup" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                            let _ = app.emit("tray:navigate", "recommendations");
                        }
                    }
                    "compress" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                            let _ = app.emit("tray:navigate", "compressor");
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

            // Lightweight local background automation & storage alert monitor
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::time::sleep(std::time::Duration::from_secs(6 * 3600)).await;
                    let st = app_handle.state::<AppState>();
                    let sched = st.schedule_settings.lock().unwrap().clone();
                    if sched.enabled {
                        let should_notify = sched
                            .last_run_at
                            .as_deref()
                            .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                            .map(|dt| {
                                (chrono::Utc::now() - dt.with_timezone(&chrono::Utc)).num_days()
                                    >= i64::from(sched.frequency_days)
                            })
                            .unwrap_or(true);
                        if should_notify {
                            let _ = cleora_platform::ToolRunner::send_desktop_notification(
                                "Cleora: Scheduled Storage Check",
                                "Your scheduled cleanup reminder is ready in Settings.",
                            );
                        }
                    }
                }
            });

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
            list_startup_items,
            compare_folders,
            record_and_list_storage_snapshots,
            export_local_report,
            scan_compressible_files,
            compress_file_lossless,
            decompress_file_lossless,
            deduplicate_keep_both,
            discover_freezable_projects,
            freeze_project_folder,
            thaw_project_folder,
            list_frozen_projects,
            get_deep_forensics,
            find_similar_photos,
            quick_preview_file,
            list_custom_locks,
            add_custom_lock,
            remove_custom_lock,
            catalog_external_drive,
            search_external_drive_catalog
        ])
        .run(tauri::generate_context!())
        .expect("error while running cleora application");
}
