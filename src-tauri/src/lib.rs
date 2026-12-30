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
            // If launched at login with --minimized, keep main window hidden in tray
            let start_minimized = std::env::args().any(|a| a == "--minimized");
            if start_minimized
                && let Some(main_win) = app.get_webview_window("main")
            {
                let _ = main_win.hide();
            }

            // Create compact frameless Mini Disk-Meter Tray Popover window (hidden by default)
            if let Ok(popover) = tauri::WebviewWindowBuilder::new(
                app,
                "tray-popover",
                tauri::WebviewUrl::App("index.html?mode=tray".into()),
            )
            .title("Cleora Mini Meter")
            .inner_size(368.0, 440.0)
            .resizable(false)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .visible(false)
            .build()
            {
                let pop_clone = popover.clone();
                popover.on_window_event(move |event| {
                    if let tauri::WindowEvent::Focused(false) = event {
                        let _ = pop_clone.hide();
                    }
                });
            }

            let vols = cleora_platform::VolumeProvider::list_volumes();
            let initial_free = vols
                .iter()
                .find(|v| !v.is_network && v.capacity_bytes > 0)
                .or_else(|| vols.first())
                .map(|v| v.available_bytes);
            if let Some(free_b) = initial_free {
                let st = app.state::<AppState>();
                *st.last_tray_free_bytes.lock().unwrap() = Some(free_b);
            }

            let drive_status_label = vols
                .first()
                .map(|v| {
                    let free_gb = (v.available_bytes as f64) / 1_000_000_000.0;
                    format!("Main Drive: {:.1} GB free ({})", free_gb, v.mount_point)
                })
                .unwrap_or_else(|| "Cleora Storage Advisor".into());

            let status_item = MenuItem::with_id(app, "status", drive_status_label, false, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let popover_item = MenuItem::with_id(app, "popover", "Mini Disk Meter", true, None::<&str>)?;
            let show_item = MenuItem::with_id(app, "show", "Open Cleora", true, None::<&str>)?;
            let map_item = MenuItem::with_id(app, "map", "Open Storage Map", true, None::<&str>)?;
            let cleanup_item = MenuItem::with_id(app, "cleanup", "Open Clean Up Hub", true, None::<&str>)?;
            let compress_item = MenuItem::with_id(app, "compress", "Open Lossless Compressor", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Cleora", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &status_item,
                    &sep,
                    &popover_item,
                    &show_item,
                    &map_item,
                    &cleanup_item,
                    &compress_item,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id("cleora-tray")
                .menu(&menu)
                .tooltip("Cleora v0.5.0 — Offline Storage Advisor")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "popover" => {
                        if let Some(pop) = app.get_webview_window("tray-popover") {
                            let is_vis = pop.is_visible().unwrap_or(false);
                            if is_vis {
                                let _ = pop.hide();
                            } else {
                                let _ = pop.show();
                                let _ = pop.set_focus();
                            }
                        }
                    }
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "map" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                            let _ = app.emit("tray:navigate", "explorer");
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
                        if let Some(pop) = app.get_webview_window("tray-popover") {
                            if pop.is_visible().unwrap_or(false) {
                                let _ = pop.hide();
                            } else {
                                let _ = pop.show();
                                let _ = pop.set_focus();
                            }
                        } else if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let tray = tray_builder.build(app)?;

            // Real-time 2s live volume watcher (pure in-memory statvfs, zero disk I/O),
            // tray free-space refresh, 10 GB drop alert, and scheduled reminder.
            let app_handle = app.handle().clone();
            let status_item_bg = status_item.clone();
            let tray_bg = tray.clone();
            tauri::async_runtime::spawn(async move {
                const DROP_ALERT_THRESHOLD_BYTES: u64 = 10 * 1_000_000_000; // 10 GB SI
                let mut tick: u64 = 0;
                let mut last_snapshot: Vec<(String, u64, u64, u64)> = Vec::new();

                loop {
                    tokio::time::sleep(std::time::Duration::from_secs(2)).await;
                    tick = tick.wrapping_add(1);

                    let vols = cleora_platform::VolumeProvider::list_volumes();
                    let sig: Vec<(String, u64, u64, u64)> = vols
                        .iter()
                        .map(|v| (v.mount_point.clone(), v.capacity_bytes, v.used_bytes, v.available_bytes))
                        .collect();

                    let changed = sig != last_snapshot;
                    if changed {
                        last_snapshot = sig;
                        let _ = app_handle.emit("volumes:updated", &vols);
                    }

                    // Refresh tray label & check 10 GB drop alert immediately on change or every 60s
                    if changed || tick.is_multiple_of(30) {
                        let st = app_handle.state::<AppState>();
                        if let Some(primary) = vols
                            .iter()
                            .find(|v| !v.is_network && v.capacity_bytes > 0)
                            .or_else(|| vols.first())
                        {
                            let free_gb = (primary.available_bytes as f64) / 1_000_000_000.0;
                            let reclaimable = *st.tray_reclaimable_bytes.lock().unwrap();
                            let label = if reclaimable >= 100 * 1_000_000 {
                                let rec_gb = (reclaimable as f64) / 1_000_000_000.0;
                                format!(
                                    "Drive {}: {:.1} GB free | ~{:.1} GB reclaimable",
                                    primary.mount_point, free_gb, rec_gb
                                )
                            } else {
                                format!("Main Drive: {:.1} GB free ({})", free_gb, primary.mount_point)
                            };
                            let _ = status_item_bg.set_text(&label);
                            let _ = tray_bg.set_tooltip(Some(format!("Cleora v0.5.0 — {label}")));

                            let mut last_free_guard = st.last_tray_free_bytes.lock().unwrap();
                            if let Some(prev_free) = *last_free_guard {
                                if prev_free.saturating_sub(primary.available_bytes)
                                    >= DROP_ALERT_THRESHOLD_BYTES
                                {
                                    let dropped_gb = (prev_free.saturating_sub(primary.available_bytes)
                                        as f64)
                                        / 1_000_000_000.0;
                                    let _ = cleora_platform::ToolRunner::send_desktop_notification(
                                        "Cleora: Sudden Disk Space Drop",
                                        &format!(
                                            "Free space on {} dropped by {:.1} GB ({:.1} GB remaining). Open Storage Map to see what grew.",
                                            primary.mount_point, dropped_gb, free_gb
                                        ),
                                    );
                                    *last_free_guard = Some(primary.available_bytes);
                                } else if primary.available_bytes > prev_free {
                                    *last_free_guard = Some(primary.available_bytes);
                                }
                            } else {
                                *last_free_guard = Some(primary.available_bytes);
                            }
                        }
                    }

                    // Every 6 hours (10,800 ticks at 2s), check scheduled cleanup reminder
                    if tick.is_multiple_of(10_800) {
                        let st = app_handle.state::<AppState>();
                        let sched = st.schedule_settings.lock().unwrap().clone();
                        if sched.enabled {
                            let should_notify = sched
                                .last_run_at
                                .as_deref()
                                .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
                                .map(|dt| {
                                    (chrono::Utc::now() - dt.with_timezone(&chrono::Utc))
                                        .num_days()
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
            search_external_drive_catalog,
            scan_git_worktrees,
            remove_git_worktree,
            get_autostart_enabled,
            set_autostart_enabled,
            check_for_updates,
            download_verified_update,
            cancel_update_download,
            verify_cached_update_file,
            launch_verified_update_installer,
            open_external_url,
            get_tray_summary,
            open_main_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running cleora application");
}
