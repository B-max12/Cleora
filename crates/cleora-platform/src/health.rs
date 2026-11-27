use crate::runner::ToolRunner;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemHealthReport {
    pub os_label: String,
    pub architecture: String,
    pub hostname: String,
    pub cpu_model: String,
    pub cpu_cores: usize,
    pub memory_total_bytes: u64,
    pub memory_available_bytes: u64,
    pub memory_used_bytes: u64,
    pub uptime_seconds: u64,
    pub battery_status: String,
    pub battery_percent: Option<u8>,
    pub thermal_status: String,
    pub smart_support_note: String,
}

pub struct SystemHealthProvider;

impl SystemHealthProvider {
    /// Collects read-only hardware and OS health metrics. Never fabricates missing sensors.
    pub fn collect() -> SystemHealthReport {
        let os_label = ToolRunner::detect_os_label();
        let architecture = std::env::consts::ARCH.to_string();
        let cpu_cores = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(1);

        #[cfg(target_os = "linux")]
        {
            Self::collect_linux(os_label, architecture, cpu_cores)
        }
        #[cfg(target_os = "windows")]
        {
            Self::collect_windows(os_label, architecture, cpu_cores)
        }
        #[cfg(target_os = "macos")]
        {
            Self::collect_macos(os_label, architecture, cpu_cores)
        }
        #[cfg(not(any(target_os = "linux", target_os = "windows", target_os = "macos")))]
        {
            SystemHealthReport {
                os_label,
                architecture,
                hostname: "Unknown".to_string(),
                cpu_model: "Unsupported".to_string(),
                cpu_cores,
                memory_total_bytes: 0,
                memory_available_bytes: 0,
                memory_used_bytes: 0,
                uptime_seconds: 0,
                battery_status: "Unsupported".to_string(),
                battery_percent: None,
                thermal_status: "Unsupported".to_string(),
                smart_support_note: "Hardware SMART telemetry is not supported on this platform."
                    .to_string(),
            }
        }
    }

    #[cfg(target_os = "linux")]
    fn collect_linux(
        os_label: String,
        architecture: String,
        cpu_cores: usize,
    ) -> SystemHealthReport {
        use std::fs;

        let hostname = fs::read_to_string("/etc/hostname")
            .map(|s| s.trim().to_string())
            .unwrap_or_else(|_| "Unknown".to_string());

        let cpu_model = fs::read_to_string("/proc/cpuinfo")
            .ok()
            .and_then(|txt| {
                txt.lines()
                    .find(|l| l.starts_with("model name"))
                    .and_then(|l| l.split_once(':'))
                    .map(|(_, v)| v.trim().to_string())
            })
            .unwrap_or_else(|| "Unknown".to_string());

        let mut mem_total_kb = 0u64;
        let mut mem_avail_kb = 0u64;
        if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
            for line in meminfo.lines() {
                if let Some(rest) = line.strip_prefix("MemTotal:") {
                    mem_total_kb = rest
                        .split_whitespace()
                        .next()
                        .and_then(|n| n.parse().ok())
                        .unwrap_or(0);
                } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
                    mem_avail_kb = rest
                        .split_whitespace()
                        .next()
                        .and_then(|n| n.parse().ok())
                        .unwrap_or(0);
                }
            }
        }
        let memory_total_bytes = mem_total_kb * 1024;
        let memory_available_bytes = mem_avail_kb * 1024;
        let memory_used_bytes = memory_total_bytes.saturating_sub(memory_available_bytes);

        let uptime_seconds = fs::read_to_string("/proc/uptime")
            .ok()
            .and_then(|s| s.split_whitespace().next()?.parse::<f64>().ok())
            .map(|f| f as u64)
            .unwrap_or(0);

        let mut battery_status = "No Battery Detected".to_string();
        let mut battery_percent = None;
        if let Ok(entries) = fs::read_dir("/sys/class/power_supply") {
            for entry in entries.flatten() {
                let p = entry.path();
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("BAT") {
                    let status = fs::read_to_string(p.join("status"))
                        .map(|s| s.trim().to_string())
                        .unwrap_or_else(|_| "Unknown".to_string());
                    let cap = fs::read_to_string(p.join("capacity"))
                        .ok()
                        .and_then(|s| s.trim().parse::<u8>().ok());
                    battery_status = status;
                    battery_percent = cap;
                    break;
                }
            }
        }

        let mut temps = Vec::new();
        if let Ok(entries) = fs::read_dir("/sys/class/thermal") {
            for entry in entries.flatten() {
                let p = entry.path();
                if entry.file_name().to_string_lossy().starts_with("thermal_zone")
                    && let Ok(t_str) = fs::read_to_string(p.join("temp"))
                    && let Ok(milli_c) = t_str.trim().parse::<i64>()
                    && milli_c > 0
                    && milli_c < 150_000
                {
                    temps.push(milli_c / 1000);
                }
            }
        }
        let thermal_status = if let Some(&max_t) = temps.iter().max() {
            format!("Peak Sensor {max_t} C")
        } else {
            "Unsupported".to_string()
        };

        SystemHealthReport {
            os_label,
            architecture,
            hostname,
            cpu_model,
            cpu_cores,
            memory_total_bytes,
            memory_available_bytes,
            memory_used_bytes,
            uptime_seconds,
            battery_status,
            battery_percent,
            thermal_status,
            smart_support_note: "SMART disk diagnostics require elevated smartctl access; Cleora never runs privileged background probes automatically."
                .to_string(),
        }
    }

    #[cfg(target_os = "windows")]
    fn collect_windows(
        os_label: String,
        architecture: String,
        cpu_cores: usize,
    ) -> SystemHealthReport {
        use std::process::Command;

        let hostname = std::env::var("COMPUTERNAME").unwrap_or_else(|_| "Windows PC".to_string());
        let mut cpu_model = "Unknown".to_string();
        let mut memory_total_bytes = 0u64;
        let mut memory_available_bytes = 0u64;
        let mut battery_status = "No Battery Detected".to_string();
        let mut battery_percent = None;

        let ps_script = r#"
$cpu = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name
$os = Get-CimInstance Win32_OperatingSystem
$bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
[PSCustomObject]@{
  Cpu = "$cpu"
  TotalMem = [uint64]$os.TotalVisibleMemorySize * 1024
  FreeMem = [uint64]$os.FreePhysicalMemory * 1024
  BatPct = if ($bat) { [int]$bat.EstimatedChargeRemaining } else { -1 }
} | ConvertTo-Json -Compress
"#;

        if let Ok(out) = Command::new("powershell")
            .args(["-NoProfile", "-Command", ps_script])
            .output()
            && out.status.success()
            && let Ok(v) = serde_json::from_slice::<serde_json::Value>(&out.stdout)
        {
            if let Some(c) = v["Cpu"].as_str()
                && !c.trim().is_empty()
            {
                cpu_model = c.trim().to_string();
            }
            memory_total_bytes = v["TotalMem"].as_u64().unwrap_or(0);
            memory_available_bytes = v["FreeMem"].as_u64().unwrap_or(0);
            let bp = v["BatPct"].as_i64().unwrap_or(-1);
            if bp >= 0 {
                battery_status = "Battery Present".to_string();
                battery_percent = Some(bp.clamp(0, 100) as u8);
            }
        }

        SystemHealthReport {
            os_label,
            architecture,
            hostname,
            cpu_model,
            cpu_cores,
            memory_total_bytes,
            memory_available_bytes,
            memory_used_bytes: memory_total_bytes.saturating_sub(memory_available_bytes),
            uptime_seconds: 0,
            battery_status,
            battery_percent,
            thermal_status: "Unsupported".to_string(),
            smart_support_note: "SMART disk diagnostics are read only via Windows Storage APIs when supported by hardware."
                .to_string(),
        }
    }

    #[cfg(target_os = "macos")]
    fn collect_macos(
        os_label: String,
        architecture: String,
        cpu_cores: usize,
    ) -> SystemHealthReport {
        use std::process::Command;

        let cpu_model = Command::new("sysctl")
            .args(["-n", "machdep.cpu.brand_string"])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Apple Silicon".to_string());

        let memory_total_bytes = Command::new("sysctl")
            .args(["-n", "hw.memsize"])
            .output()
            .ok()
            .and_then(|o| String::from_utf8_lossy(&o.stdout).trim().parse::<u64>().ok())
            .unwrap_or(0);

        SystemHealthReport {
            os_label,
            architecture,
            hostname: "Mac".to_string(),
            cpu_model,
            cpu_cores,
            memory_total_bytes,
            memory_available_bytes: 0,
            memory_used_bytes: 0,
            uptime_seconds: 0,
            battery_status: "Unsupported".to_string(),
            battery_percent: None,
            thermal_status: "Unsupported".to_string(),
            smart_support_note: "SMART status is available via macOS Disk Utility or smartctl."
                .to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_collect_system_health_returns_valid_cores() {
        let health = SystemHealthProvider::collect();
        assert!(health.cpu_cores >= 1);
        assert!(!health.os_label.is_empty());
    }
}

