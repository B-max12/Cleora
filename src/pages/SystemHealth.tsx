import React, { useEffect, useState } from 'react';
import { apiGetSystemHealth, apiListStartupItems } from '../lib/ipc/commands';
import type { SystemHealthReport, StartupEntry } from '../lib/ipc/types';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import {
  Activity,
  Cpu,
  MemoryStick,
  BatteryCharging,
  Thermometer,
  HardDrive,
  RefreshCw,
  Clock,
  Info,
  Power,
} from 'lucide-react';

export const SystemHealthPage: React.FC = () => {
  const [health, setHealth] = useState<SystemHealthReport | null>(null);
  const [startupItems, setStartupItems] = useState<StartupEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const loadHealth = async () => {
    setLoading(true);
    try {
      const [data, startup] = await Promise.all([apiGetSystemHealth(), apiListStartupItems()]);
      setHealth(data);
      setStartupItems(startup);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  const formatUptime = (secs: number) => {
    if (!secs) return 'Unavailable';
    const hrs = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    return `${hrs}h ${mins}m`;
  };

  const memPct =
    health && health.memory_total_bytes > 0
      ? Math.round((health.memory_used_bytes / health.memory_total_bytes) * 100)
      : 0;

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 select-none">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-accent shrink-0" />
            <h1 className="text-2xl font-bold tracking-tight text-text">System Health</h1>
          </div>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Read-only hardware, memory, battery, and sensor telemetry collected directly from your operating system without fabricating missing readings.
          </p>
        </div>
        <button
          type="button"
          onClick={loadHealth}
          disabled={loading}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
          <span>Refresh Sensors</span>
        </button>
      </div>

      {health && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* CPU Card */}
            <div className="p-5 rounded-card bg-surface border border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <Cpu className="w-4 h-4 text-accent" />
                <span>Processor</span>
              </div>
              <div className="text-sm font-bold text-text">
                {cleanDisplayText(health.cpu_model)}
              </div>
              <div className="text-xs text-text-muted">
                {health.cpu_cores} logical cores · {health.architecture}
              </div>
            </div>

            {/* RAM Card */}
            <div className="p-5 rounded-card bg-surface border border-border space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-text-muted">
                <span className="flex items-center gap-2">
                  <MemoryStick className="w-4 h-4 text-accent" />
                  <span>Memory (RAM)</span>
                </span>
                <span className="text-text">{memPct}% used</span>
              </div>
              <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
                <div className="h-full bg-accent rounded-full" style={{ width: `${memPct}%` }} />
              </div>
              <div className="text-xs text-text-muted">
                {formatBytes(health.memory_used_bytes)} used of{' '}
                {formatBytes(health.memory_total_bytes)} ({formatBytes(health.memory_available_bytes)}{' '}
                available)
              </div>
            </div>

            {/* OS & Uptime Card */}
            <div className="p-5 rounded-card bg-surface border border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <Clock className="w-4 h-4 text-accent" />
                <span>Operating System and Uptime</span>
              </div>
              <div className="text-sm font-bold text-text">
                {cleanDisplayText(health.os_label)}
              </div>
              <div className="text-xs text-text-muted">
                Host: {cleanDisplayText(health.hostname)} · Uptime: {formatUptime(health.uptime_seconds)}
              </div>
            </div>

            {/* Battery Card */}
            <div className="p-5 rounded-card bg-surface border border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <BatteryCharging className="w-4 h-4 text-accent" />
                <span>Battery Status</span>
              </div>
              <div className="text-sm font-bold text-text">
                {cleanDisplayText(health.battery_status)}
                {health.battery_percent !== undefined && health.battery_percent !== null
                  ? ` (${health.battery_percent}%)`
                  : ''}
              </div>
              <div className="text-xs text-text-muted">
                Reported directly by OS power supply interface.
              </div>
            </div>

            {/* Thermal Card */}
            <div className="p-5 rounded-card bg-surface border border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <Thermometer className="w-4 h-4 text-accent" />
                <span>Thermal Sensors</span>
              </div>
              <div className="text-sm font-bold text-text">
                {cleanDisplayText(health.thermal_status)}
              </div>
              <div className="text-xs text-text-muted">
                Displays Unsupported when hardware sensors are unavailable to standard users.
              </div>
            </div>

            {/* SMART Note Card */}
            <div className="p-5 rounded-card bg-surface border border-border space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <HardDrive className="w-4 h-4 text-accent" />
                <span>Disk SMART Diagnostics</span>
              </div>
              <div className="text-xs text-text-muted flex items-start gap-2">
                <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <span>{cleanDisplayText(health.smart_support_note)}</span>
              </div>
            </div>
          </div>

          {/* Startup Monitor */}
          <section className="space-y-4">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <Power className="w-4 h-4 text-accent" />
              <span>Startup Applications Monitor ({startupItems.length})</span>
            </h2>
            {startupItems.length === 0 ? (
              <div className="p-6 rounded-card bg-surface border border-border text-xs text-text-muted">
                No user or system autostart entries detected.
              </div>
            ) : (
              <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
                {startupItems.map((item, idx) => (
                  <div key={`${item.location}-${idx}`} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold text-text">{cleanDisplayText(item.name)}</div>
                      <div className="font-mono text-[11px] text-text-muted truncate max-w-2xl">
                        {item.command || item.location}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted text-[11px] whitespace-nowrap">
                        {cleanDisplayText(item.source)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
                          item.enabled
                            ? 'bg-success/10 border-success/30 text-success'
                            : 'bg-surface-raised border-border text-text-muted'
                        }`}
                      >
                        {item.enabled ? 'Enabled' : 'Disabled'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};

