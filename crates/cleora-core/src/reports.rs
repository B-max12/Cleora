use crate::catalog::SystemAuditReport;
use crate::drive_advisor::SmartDriveReport;
use cleora_platform::{InstalledSoftware, SystemHealthReport};

pub struct ReportExporter;

impl ReportExporter {
    fn redact(input: &str, home_dir: &str, redact_paths: bool) -> String {
        if !redact_paths || home_dir.is_empty() {
            return input.to_string();
        }
        input.replace(home_dir, "[HOME]")
    }

    pub fn build_csv(
        audit: &SystemAuditReport,
        drives: &SmartDriveReport,
        software: &[InstalledSoftware],
        redact_paths: bool,
    ) -> String {
        let mut lines = vec![
            "Section,Name,Location,SizeBytes,ClassificationOrTier,Notes".to_string(),
        ];

        for d in &drives.drives {
            lines.push(format!(
                "Drive,\"{}\",\"{}\",{},\"{}\",\"Free {}%\"",
                d.volume.display_name.replace('"', "'"),
                Self::redact(&d.volume.mount_point, &audit.home_dir, redact_paths).replace('"', "'"),
                d.volume.capacity_bytes,
                d.suitability_tier,
                d.free_percent
            ));
        }

        for hog in &audit.space_hogs {
            lines.push(format!(
                "SpaceHog,\"{}\",\"{}\",{},\"{}\",\"{}\"",
                hog.id,
                Self::redact(&hog.location, &audit.home_dir, redact_paths).replace('"', "'"),
                hog.size_bytes,
                hog.safety_badge.replace('"', "'"),
                hog.what_it_is.replace('"', "'")
            ));
        }

        for app in software.iter().take(100) {
            lines.push(format!(
                "Software,\"{}\",\"{}\",{},\"{}\",\"{}\"",
                app.display_name.replace('"', "'"),
                app.package_name.replace('"', "'"),
                app.total_footprint_bytes,
                app.source.replace('"', "'"),
                app.version.as_deref().unwrap_or("Unknown").replace('"', "'")
            ));
        }

        lines.join("\n")
    }

    pub fn build_html(
        audit: &SystemAuditReport,
        drives: &SmartDriveReport,
        health: &SystemHealthReport,
        software: &[InstalledSoftware],
        redact_paths: bool,
    ) -> String {
        let mut rows_drives = String::new();
        for d in &drives.drives {
            let gb_cap = d.volume.capacity_bytes as f64 / 1_073_741_824.0;
            let gb_free = d.volume.available_bytes as f64 / 1_073_741_824.0;
            rows_drives.push_str(&format!(
                "<tr><td>{}</td><td>{}</td><td>{:.1} GB</td><td>{:.1} GB ({}%)</td><td>{} ({}/100)</td></tr>",
                d.volume.display_name,
                d.volume.storage_type,
                gb_cap,
                gb_free,
                d.free_percent,
                d.suitability_tier,
                d.suitability_score
            ));
        }

        let mut rows_hogs = String::new();
        for h in &audit.space_hogs {
            let gb = h.size_bytes as f64 / 1_073_741_824.0;
            rows_hogs.push_str(&format!(
                "<tr><td><code>{}</code></td><td>{:.2} GB</td><td>{}</td><td>{}</td></tr>",
                Self::redact(&h.location, &audit.home_dir, redact_paths),
                gb,
                h.safety_badge,
                h.what_it_is
            ));
        }

        format!(
            r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Cleora System & Storage Report</title>
<style>
  body {{ font-family: system-ui, sans-serif; margin: 32px; color: #1f2937; line-height: 1.5; }}
  h1, h2 {{ color: #0f172a; }}
  table {{ width: 100%; border-collapse: collapse; margin: 16px 0 32px; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 8px 12px; text-align: left; font-size: 13px; }}
  th {{ background: #f1f5f9; }}
  .meta {{ background: #f8fafc; padding: 12px 16px; border-radius: 8px; border: 1px solid #e2e8f0; }}
</style>
</head>
<body>
  <h1>Cleora System & Storage Report</h1>
  <div class="meta">
    <strong>Generated:</strong> {}<br />
    <strong>OS:</strong> {} ({})<br />
    <strong>CPU:</strong> {} ({} cores)<br />
    <strong>Installed Desktop Apps Tracked:</strong> {}
  </div>
  <h2>Detected Drives</h2>
  <table>
    <thead><tr><th>Drive</th><th>Type</th><th>Capacity</th><th>Free</th><th>Suitability</th></tr></thead>
    <tbody>{}</tbody>
  </table>
  <h2>Top Space Consumers</h2>
  <table>
    <thead><tr><th>Location</th><th>Size</th><th>Safety</th><th>Description</th></tr></thead>
    <tbody>{}</tbody>
  </table>
</body>
</html>"#,
            audit.generated_at,
            health.os_label,
            health.architecture,
            health.cpu_model,
            health.cpu_cores,
            software.len(),
            rows_drives,
            rows_hogs
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::SpaceHogAdvisor;
    use crate::drive_advisor::{ReservePolicy, SmartDriveAdvisor};

    #[test]
    fn test_csv_report_redacts_home_paths_when_enabled() {
        let tmp = tempfile::tempdir().unwrap();
        let home = tmp.path();
        std::fs::create_dir_all(home.join(".gradle/caches")).unwrap();
        std::fs::write(home.join(".gradle/caches/a.bin"), vec![0u8; 2_000_000]).unwrap();

        let audit = SpaceHogAdvisor::analyze_with_home(home, None);
        let drives = SmartDriveAdvisor::analyze_with_inputs(home, &[], ReservePolicy::default());
        let csv = ReportExporter::build_csv(&audit, &drives, &[], true);
        assert!(csv.contains("[HOME]"));
        assert!(!csv.contains(&home.to_string_lossy().to_string()));
    }
}

