import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { apiListVolumes, apiListSuggestions, apiListDuplicates } from '../lib/ipc/commands';
import { formatBytes } from '../lib/format/bytes';
import { StorageRing, type StorageSegment } from '../components/charts/StorageRing';
import { HardDrive, Sparkles, ArrowRight, RefreshCw, PieChart } from 'lucide-react';

export const OverviewPage: React.FC = () => {
  const {
    volumes,
    setVolumes,
    suggestions,
    setSuggestions,
    duplicates,
    setDuplicates,
    setActiveView,
    scanResult,
  } = useAppStore();

  const [loading, setLoading] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [vols, sugs, dups] = await Promise.all([
        apiListVolumes(),
        apiListSuggestions(),
        apiListDuplicates(),
      ]);
      setVolumes(vols);
      setSuggestions(sugs);
      setDuplicates(dups);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalPossibleSavings =
    suggestions.reduce((acc, s) => acc + s.logical_bytes, 0) +
    duplicates.reduce((acc, d) => acc + d.size_bytes * Math.max(0, d.file_paths.length - 1), 0);

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8 select-none">
      {/* Hero Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Understand your storage</h1>
          <p className="text-sm text-text-muted mt-1 max-w-xl">
            Find large folders, duplicate files, and rebuildable developer caches — then decide with confidence what stays.
          </p>
        </div>
        <button
          onClick={() => setActiveView('analyze')}
          className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast font-medium text-xs shadow-sm hover:opacity-90 transition-opacity"
        >
          <span>Analyze Storage</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Scanned Volume</span>
          <div className="mt-2 text-xl font-bold text-text">
            {scanResult ? formatBytes(scanResult.total_bytes) : 'Not Scanned'}
          </div>
          <span className="text-[11px] text-text-muted mt-1 block">
            {scanResult ? `${scanResult.total_files.toLocaleString()} files cataloged` : 'Run a scan to analyze'}
          </span>
        </div>

        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Potential Reclaimable</span>
          <div className="mt-2 text-xl font-bold text-accent">
            {formatBytes(totalPossibleSavings)}
          </div>
          <span className="text-[11px] text-text-muted mt-1 block">
            Conservative estimated savings
          </span>
        </div>

        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Developer Caches</span>
          <div className="mt-2 text-xl font-bold text-text">
            {suggestions.length} Candidates
          </div>
          <span className="text-[11px] text-text-muted mt-1 block">
            Reproducible build outputs
          </span>
        </div>

        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Exact Duplicates</span>
          <div className="mt-2 text-xl font-bold text-text">
            {duplicates.length} Groups
          </div>
          <span className="text-[11px] text-text-muted mt-1 block">
            BLAKE3 cryptographically verified
          </span>
        </div>
      </div>

      {/* Storage Ring Visual Intelligence */}
      {volumes.length > 0 && (
        <div className="p-6 rounded-card bg-surface border border-border space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="w-4 h-4 text-accent" />
              <h2 className="text-sm font-semibold text-text">Storage Distribution & Reclaim Opportunities</h2>
            </div>
            <span className="text-xs text-text-muted">
              {formatBytes(volumes.reduce((a, b) => a + b.capacity_bytes, 0))} Total Monitored Capacity
            </span>
          </div>

          {(() => {
            const totalCapacity = volumes.reduce((a, b) => a + b.capacity_bytes, 0);
            const totalAvailable = volumes.reduce((a, b) => a + b.available_bytes, 0);
            const devCachesBytes = suggestions.reduce((a, b) => a + b.logical_bytes, 0);
            const duplicatesBytes = duplicates.reduce(
              (a, b) => a + b.size_bytes * Math.max(0, b.file_paths.length - 1),
              0
            );
            const usedBytes = Math.max(0, totalCapacity - totalAvailable);
            const otherUsedBytes = Math.max(0, usedBytes - devCachesBytes - duplicatesBytes);

            const segments: StorageSegment[] = [
              {
                id: 'available',
                label: 'Free Space',
                value: totalAvailable,
                color: 'oklch(0.65 0.15 150)', // Emerald green
              },
              {
                id: 'other_used',
                label: 'System & User Data',
                value: otherUsedBytes,
                color: 'oklch(0.45 0.05 240)', // Muted Slate
              },
              {
                id: 'dev_caches',
                label: 'Reclaimable Dev Caches',
                value: devCachesBytes,
                color: 'oklch(0.60 0.18 290)', // Purple / Violet
              },
              {
                id: 'duplicates',
                label: 'Exact Duplicate Copies',
                value: duplicatesBytes,
                color: 'oklch(0.70 0.16 55)', // Amber / Orange
              },
            ];

            return (
              <StorageRing
                totalBytes={totalCapacity}
                segments={segments}
                centerSubtitle="Capacity Used"
                centerTitle={`${totalCapacity > 0 ? Math.round((usedBytes / totalCapacity) * 100) : 0}%`}
              />
            );
          })()}
        </div>
      )}

      {/* Mounted Volumes */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text">Connected Volumes</h2>
          <button
            onClick={loadData}
            aria-label="Refresh volumes"
            className="text-text-muted hover:text-text p-1 rounded-input"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {volumes.map((vol) => {
            const used = vol.capacity_bytes - vol.available_bytes;
            const pct = vol.capacity_bytes > 0 ? Math.round((used / vol.capacity_bytes) * 100) : 0;

            return (
              <div
                key={vol.id}
                className="p-5 rounded-card bg-surface border border-border flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-input bg-surface-raised border border-border flex items-center justify-center text-text">
                      <HardDrive className="w-5 h-5 text-accent" />
                    </div>
                    <div>
                      <h3 className="text-sm font-medium text-text">{vol.display_name}</h3>
                      <p className="text-xs text-text-muted">
                        {vol.mount_point} • {vol.fs_type.toUpperCase()}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-text">{pct}%</span>
                </div>

                <div className="space-y-1.5">
                  <div className="w-full h-2 rounded-full bg-surface-raised overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        pct > 90 ? 'bg-danger' : pct > 75 ? 'bg-warning' : 'bg-accent'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-text-muted">
                    <span>{formatBytes(vol.available_bytes)} free</span>
                    <span>{formatBytes(vol.capacity_bytes)} total</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Opportunities Banner */}
      {suggestions.length > 0 && (
        <div className="p-5 rounded-card bg-surface border border-border flex items-center justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-input bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-text">
                {suggestions.length} Cleanup Recommendations Found
              </h4>
              <p className="text-xs text-text-muted">
                Review reproducible developer caches and build artifacts.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveView('recommendations')}
            className="px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text transition-colors"
          >
            Review Now
          </button>
        </div>
      )}
    </div>
  );
};
