import React, { useEffect, useState } from 'react';
import {
  apiCatalogExternalDrive,
  apiGetSmartDriveReport,
  apiMoveFolderToDrive,
  apiSearchExternalDriveCatalog,
} from '../lib/ipc/commands';
import type {
  ExternalDriveCatalogRecord,
  SmartDriveReport,
  SmartPlacementRecommendation,
} from '../lib/ipc/types';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import {
  HardDrive,
  Compass,
  FolderSymlink,
  AlertTriangle,
  CheckCircle2,
  Shield,
  Sliders,
  Loader2,
  ArrowRight,
  Info,
  Search,
  Database,
} from 'lucide-react';

export const DriveAdvisorPage: React.FC = () => {
  const [report, setReport] = useState<SmartDriveReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [minFreePercent, setMinFreePercent] = useState(15);
  const [minFreeGb, setMinFreeGb] = useState(10);
  const [allowRemovable, setAllowRemovable] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [catalogItems, setCatalogItems] = useState<ExternalDriveCatalogRecord[]>([]);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogingMount, setCatalogingMount] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    title: string;
    detail: string;
  } | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    details: string[];
    confirmLabel: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    description: '',
    details: [],
    confirmLabel: 'Relocate Safely',
    onConfirm: () => {},
  });

  const runAnalysis = async () => {
    setLoading(true);
    try {
      const data = await apiGetSmartDriveReport(minFreePercent, minFreeGb, allowRemovable);
      setReport(data);
      const cat = await apiSearchExternalDriveCatalog(catalogQuery || undefined);
      setCatalogItems(cat);
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: 'Storage analysis failed',
        detail: cleanDisplayText(err?.toString() || 'Unknown error'),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runAnalysis();
  }, []);

  const requestRelocate = (rec: SmartPlacementRecommendation) => {
    setConfirmModal({
      isOpen: true,
      title: `Safely Relocate ${cleanDisplayText(rec.folder_name)}`,
      description: `Copy ${rec.current_location} to ${rec.proposed_destination}, verify every file and byte, and replace the original with a symbolic link?`,
      details: [
        `Current Location: ${rec.current_location}`,
        `Destination: ${rec.proposed_destination}`,
        `Data Size: ${formatBytes(rec.data_size_bytes)}`,
        `Expected Destination Free Space After: ${formatBytes(rec.expected_dest_free_after_bytes)} (${rec.expected_dest_free_percent}%)`,
      ],
      confirmLabel: 'Copy, Verify, and Relocate',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setMovingId(rec.id);
        setBanner(null);
        try {
          const res = await apiMoveFolderToDrive(rec.current_location, rec.proposed_destination);
          setBanner({
            type: 'success',
            title: `Relocated ${cleanDisplayText(rec.folder_name)} (${formatBytes(res.bytes_moved)})`,
            detail: `${res.source_path} is now linked to ${res.target_path}`,
          });
          await runAnalysis();
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: `Failed to relocate ${cleanDisplayText(rec.folder_name)}`,
            detail: cleanDisplayText(err?.toString() || 'Relocation error'),
          });
        } finally {
          setMovingId(null);
        }
      },
    });
  };

  const classificationBadge = (cls: string) => {
    switch (cls) {
      case 'safe_to_relocate':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-success/10 border border-success/30 text-success text-[11px] font-semibold whitespace-nowrap shrink-0">
            Safe to Relocate
          </span>
        );
      case 'relocate_with_awareness':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-warning/10 border border-warning/30 text-warning text-[11px] font-semibold whitespace-nowrap shrink-0">
            Relocate with Awareness
          </span>
        );
      case 'protected':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-danger/10 border border-danger/30 text-danger text-[11px] font-semibold whitespace-nowrap shrink-0">
            Protected
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted text-[11px] font-semibold whitespace-nowrap shrink-0">
            Keep in Place
          </span>
        );
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Compass className="w-6 h-6 text-accent shrink-0" />
            <h1 className="text-2xl font-bold tracking-tight text-text">
              Smart Drive Advisor
            </h1>
          </div>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Evaluates drive hardware type, free space reserve policy, and user folder profiles to recommend safe storage placement without moving any files automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={runAnalysis}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2.5 rounded-card bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Compass className="w-4 h-4" />
          )}
          <span>Analyze My Storage and Optimize Drive Placement</span>
        </button>
      </div>

      {/* Outcome Banner */}
      {banner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            banner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-danger/10 border-danger/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="font-semibold">{banner.title}</div>
              <div className="text-text-muted font-mono text-[11px] break-words">
                {banner.detail}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Configurable Free Space Reserve Policy */}
      <div className="p-5 rounded-card bg-surface border border-border space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-text">
          <Sliders className="w-4 h-4 text-accent" />
          <span>Destination Free Space Reserve Policy</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <label className="flex flex-col gap-1.5">
            <span className="text-text-muted font-medium">
              Minimum Free Space Percentage ({minFreePercent}%)
            </span>
            <input
              type="range"
              min={5}
              max={40}
              value={minFreePercent}
              onChange={(e) => setMinFreePercent(Number(e.target.value))}
              className="accent-accent cursor-pointer"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-text-muted font-medium">
              Minimum Free Reserve ({minFreeGb} GB)
            </span>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={minFreeGb}
              onChange={(e) => setMinFreeGb(Number(e.target.value))}
              className="accent-accent cursor-pointer"
            />
          </label>
          <label className="flex items-center gap-2.5 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={allowRemovable}
              onChange={(e) => setAllowRemovable(e.target.checked)}
              className="w-4 h-4 accent-accent"
            />
            <span className="text-text font-medium">
              Allow removable USB drives as destinations
            </span>
          </label>
        </div>
      </div>

      {/* Detected Drives & Suitability */}
      {report && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-accent" />
              <span>Detected Drives and Placement Suitability</span>
            </h2>
            <span className="text-xs text-text-muted">
              System Drive: {report.system_drive_mount} ({report.system_drive_free_percent}% free)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.drives.map((d) => {
              const usedPct =
                d.volume.capacity_bytes > 0
                  ? Math.round((d.used_bytes / d.volume.capacity_bytes) * 100)
                  : 0;
              return (
                <div
                  key={d.volume.id}
                  className="p-5 rounded-card bg-surface border border-border space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-text truncate">
                        {cleanDisplayText(d.volume.display_name)}
                      </div>
                      <div className="text-xs text-text-muted mt-0.5">
                        {cleanDisplayText(d.volume.storage_type)} · {d.volume.fs_type.toUpperCase()}
                        {d.volume.device_model ? ` · ${cleanDisplayText(d.volume.device_model)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {d.is_system_drive && (
                        <span className="px-2 py-0.5 rounded-md bg-accent/10 border border-accent/25 text-accent text-[11px] font-semibold whitespace-nowrap shrink-0">
                          System
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                          d.suitability_tier === 'Ideal'
                            ? 'bg-success/10 border-success/30 text-success'
                            : d.suitability_tier === 'Suitable'
                            ? 'bg-accent/10 border-accent/30 text-accent'
                            : 'bg-warning/10 border-warning/30 text-warning'
                        }`}
                      >
                        {d.suitability_tier} (Score {d.suitability_score}/100)
                      </span>
                    </div>
                  </div>

                  {/* Capacity Bar */}
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-surface-raised overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          d.free_percent <= 15 ? 'bg-danger' : 'bg-accent'
                        }`}
                        style={{ width: `${usedPct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-text-muted">
                      <span>{formatBytes(d.used_bytes)} used</span>
                      <span>
                        {formatBytes(d.volume.available_bytes)} free ({d.free_percent}%)
                      </span>
                    </div>
                  </div>

                  {d.recommended_for.length > 0 && (
                    <div className="text-xs text-text-muted">
                      <span className="font-semibold text-text">Best for: </span>
                      {d.recommended_for.map((r) => cleanDisplayText(r)).join(', ')}
                    </div>
                  )}

                  {d.warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-1.5 text-[11px] text-warning bg-warning/10 border border-warning/20 rounded-md px-2.5 py-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{cleanDisplayText(w)}</span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Smart Placement Recommendations */}
      {report && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <FolderSymlink className="w-4 h-4 text-accent" />
              <span>Smart Relocation Recommendations</span>
            </h2>
            {report.total_relocatable_bytes > 0 && (
              <span className="text-xs font-semibold text-success">
                Potential system drive relief: {formatBytes(report.total_relocatable_bytes)}
              </span>
            )}
          </div>

          {report.recommendations.length === 0 ? (
            <div className="p-6 rounded-card bg-surface border border-border text-xs text-text-muted flex items-center gap-3">
              <Info className="w-4 h-4 text-accent shrink-0" />
              <span>
                No user folders on your system drive currently qualify for relocation under the active reserve policy.
              </span>
            </div>
          ) : (
            <div className="space-y-3">
              {report.recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="p-5 rounded-card bg-surface border border-border flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-text">
                        Move {cleanDisplayText(rec.folder_name)} ({formatBytes(rec.data_size_bytes)})
                      </span>
                      {classificationBadge(rec.classification)}
                      <span className="px-2 py-0.5 rounded-md bg-surface-raised border border-border text-[11px] text-text-muted whitespace-nowrap shrink-0">
                        Target: {cleanDisplayText(rec.target_storage_type)}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted">{cleanDisplayText(rec.reason)}</p>
                    <div className="text-[11px] font-mono text-text-muted flex flex-wrap items-center gap-1.5">
                      <span>{rec.current_location}</span>
                      <ArrowRight className="w-3 h-3 text-accent shrink-0" />
                      <span>{rec.proposed_destination}</span>
                    </div>
                    {rec.risks.map((risk, idx) => (
                      <div key={idx} className="text-[11px] text-warning flex items-center gap-1.5">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{cleanDisplayText(risk)}</span>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={movingId === rec.id}
                    onClick={() => requestRelocate(rec)}
                    className="px-4 py-2 rounded-card bg-accent text-accent-contrast text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
                  >
                    {movingId === rec.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FolderSymlink className="w-3.5 h-3.5" />
                    )}
                    <span>Relocate Safely</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Known User Folders & Classification Table */}
      {report && (
        <section className="space-y-4">
          <h2 className="text-base font-bold text-text flex items-center gap-2">
            <Shield className="w-4 h-4 text-accent" />
            <span>Known User Folders and Classification</span>
          </h2>

          <div className="rounded-card bg-surface border border-border overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-text-muted">
                  <th className="py-3 px-4 font-semibold">Folder</th>
                  <th className="py-3 px-4 font-semibold">Location and Mount</th>
                  <th className="py-3 px-4 font-semibold">Size</th>
                  <th className="py-3 px-4 font-semibold">Classification</th>
                  <th className="py-3 px-4 font-semibold">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.user_folders.map((f) => (
                  <tr key={f.id} className="hover:bg-surface-raised/40">
                    <td className="py-3 px-4 font-semibold text-text whitespace-nowrap">
                      {cleanDisplayText(f.name)}
                      {f.is_symlink && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-success/15 border border-success/25 text-success text-[10px] font-semibold">
                          {f.is_on_system_drive ? 'Linked' : 'Offloaded · Linked'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-text-muted">
                      <div>{f.path}</div>
                      <div>Mount: {f.enclosing_mount}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-text whitespace-nowrap">
                      {f.exists ? formatBytes(f.size_bytes) : 'Not present'}
                    </td>
                    <td className="py-3 px-4">{classificationBadge(f.classification)}</td>
                    <td className="py-3 px-4 text-text-muted max-w-md">
                      {cleanDisplayText(f.classification_reason)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Offline External Drive Catalog (Searchable Even When Drives Are Unplugged) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <Database className="w-4 h-4 text-accent" />
              <span>Offline External &amp; Secondary Drive Catalog</span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Snapshot top-level folders on any connected drive so you can still search where your archives live even after unplugging USB drives.
            </p>
          </div>
          {report && (
            <div className="flex flex-wrap items-center gap-2">
              {report.drives
                .filter((d) => !d.is_system_drive)
                .map((d) => (
                  <button
                    key={d.volume.id}
                    type="button"
                    disabled={catalogingMount !== null}
                    onClick={async () => {
                      setCatalogingMount(d.volume.mount_point);
                      try {
                        const updated = await apiCatalogExternalDrive(
                          d.volume.mount_point,
                          d.volume.display_name
                        );
                        setCatalogItems(updated);
                        setBanner({
                          type: 'success',
                          title: `Cataloged "${d.volume.display_name}"`,
                          detail: `Saved top-level folder index for ${d.volume.mount_point} to offline SQLite catalog.`,
                        });
                      } catch (err: any) {
                        setBanner({
                          type: 'error',
                          title: `Could not catalog "${d.volume.display_name}"`,
                          detail: cleanDisplayText(err?.toString() || 'Catalog error'),
                        });
                      } finally {
                        setCatalogingMount(null);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:border-accent/50 text-xs font-semibold text-text cursor-pointer disabled:opacity-50"
                  >
                    {catalogingMount === d.volume.mount_point ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    ) : (
                      <HardDrive className="w-3.5 h-3.5 text-accent" />
                    )}
                    <span>Catalog {cleanDisplayText(d.volume.display_name)}</span>
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={catalogQuery}
              onChange={async (e) => {
                const q = e.target.value;
                setCatalogQuery(q);
                const res = await apiSearchExternalDriveCatalog(q || undefined).catch(() => []);
                setCatalogItems(res);
              }}
              placeholder="Search across all cataloged external & secondary drives..."
              aria-label="Search offline external drive catalog"
              className="w-full pl-8 pr-3 py-2 rounded-input bg-surface border border-border text-xs text-text focus:outline-none focus:border-accent"
            />
          </div>
        </div>

        {catalogItems.length === 0 ? (
          <div className="p-6 rounded-card bg-surface border border-border text-xs text-text-muted text-center">
            No cataloged drive folders yet. Click <strong>Catalog &lt;Drive&gt;</strong> above to index any connected secondary or USB drive.
          </div>
        ) : (
          <div className="rounded-card bg-surface border border-border divide-y divide-border/60 max-h-72 overflow-y-auto">
            {catalogItems.map((item) => (
              <div key={item.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-accent/15 text-accent">
                      {item.volume_label}
                    </span>
                    <span className="font-mono text-text truncate">{item.folder_path}</span>
                  </div>
                  <div className="text-[10px] text-text-muted mt-0.5">
                    {item.file_count.toLocaleString()} files • Indexed{' '}
                    {new Date(item.cataloged_at).toLocaleDateString()}
                  </div>
                </div>
                <span className="font-bold text-text shrink-0">{formatBytes(item.size_bytes)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmActionModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        description={confirmModal.description}
        details={confirmModal.details}
        confirmLabel={confirmModal.confirmLabel}
        onConfirm={confirmModal.onConfirm}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
