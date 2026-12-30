#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

fn format_gb(bytes: u64) -> String {
    format!("{:.2} GB", (bytes as f64) / 1_000_000_000.0)
}

fn run_cli(args: &[String]) {
    let cmd = args.first().map(String::as_str).unwrap_or("help");
    match cmd {
        "status" => {
            println!("Cleora v0.5.0 — Offline Storage Advisor");
            for v in cleora_platform::VolumeProvider::list_volumes() {
                let used = if v.used_bytes > 0 {
                    v.used_bytes
                } else {
                    v.capacity_bytes.saturating_sub(v.available_bytes)
                };
                println!(
                    "  {} ({}) — {} used / {} free of {}",
                    v.display_name,
                    v.mount_point,
                    format_gb(used),
                    format_gb(v.available_bytes),
                    format_gb(v.capacity_bytes)
                );
            }
        }
        "scan" => {
            let target = args
                .get(1)
                .map(PathBuf::from)
                .unwrap_or_else(cleora_core::catalog::SpaceHogAdvisor::home_dir);
            println!("Scanning {} (read-only parallel walk)...", target.display());
            let res = cleora_core::scan::Scanner::scan_directory(
                "cli-scan",
                &target,
                Arc::new(AtomicBool::new(false)),
                |_| {},
            );
            println!(
                "Scanned {} files ({}) — {} skipped, {} errors",
                res.total_files,
                format_gb(res.total_bytes),
                res.skipped_count,
                res.error_count
            );
        }
        "compress-scan" => {
            let target = args
                .get(1)
                .map(PathBuf::from)
                .unwrap_or_else(cleora_core::catalog::SpaceHogAdvisor::home_dir);
            let report = cleora_core::compressor::LosslessCompressor::scan_compressible(
                &target,
                1_048_576,
            );
            println!(
                "Lossless Compressibility Scan ({}): {} candidates, ~{} estimated savings ({} already-compressed skipped)",
                report.scanned_root,
                report.candidates.len(),
                format_gb(report.total_estimated_savings_bytes),
                report.skipped_incompressible_count
            );
            for c in report.candidates.iter().take(15) {
                println!(
                    "  [{}] {} — {} (est. -{}%)",
                    c.recommended_method,
                    c.path,
                    format_gb(c.size_bytes),
                    c.estimated_savings_pct
                );
            }
        }
        "forensics" => {
            let home = cleora_core::catalog::SpaceHogAdvisor::home_dir();
            let rep = cleora_core::forensics::DeepForensics::analyze(&home, &[], &[]);
            println!(
                "Deep Forensics: {} AI/LLM models ({}) | {} orphan/junk items ({})",
                rep.ai_models.len(),
                format_gb(rep.total_ai_model_bytes),
                rep.orphan_items.len(),
                format_gb(rep.total_orphan_bytes)
            );
            for m in rep.ai_models.iter().take(10) {
                println!("  [{}] {} — {}", m.provider, m.model_name, format_gb(m.size_bytes));
            }
        }
        "worktrees" => {
            let target = args
                .get(1)
                .map(PathBuf::from)
                .unwrap_or_else(cleora_core::catalog::SpaceHogAdvisor::home_dir);
            let rep = cleora_core::worktrees::WorktreeInspector::scan_worktrees(&target, false);
            println!(
                "Git Worktrees ({}): {} found ({} total, {} safe to reclaim)",
                rep.scanned_root,
                rep.total_worktrees,
                format_gb(rep.total_bytes),
                format_gb(rep.safe_to_reclaim_bytes)
            );
            for wt in &rep.worktrees {
                println!(
                    "  [{}] {} ({}) — {} | {}",
                    wt.verdict_level.to_uppercase(),
                    wt.name,
                    wt.branch,
                    format_gb(wt.size_bytes),
                    wt.verdict
                );
            }
        }
        _ => {
            println!("Cleora v0.5.0 CLI");
            println!("Usage: cleora --cli <command> [path]");
            println!("Commands:");
            println!("  status                Show mounted drives and free space");
            println!("  scan [path]           Run parallel read-only folder scan");
            println!("  compress-scan [path]  Preview lossless compression savings (dry-run)");
            println!("  worktrees [path]      Inspect linked Git worktrees (read-only hardened git)");
            println!("  forensics             Audit local AI/LLM models and orphaned leftovers");
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if let Some(pos) = args.iter().position(|a| a == "--cli") {
        run_cli(&args[pos + 1..]);
        return;
    }
    cleora_lib::run();
}
