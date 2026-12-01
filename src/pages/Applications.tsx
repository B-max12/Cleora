import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  apiListSoftware,
  apiUninstallSoftware,
  apiRevealPath,
} from '../lib/ipc/commands';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import type { InstalledSoftware, PlanItem } from '../lib/ipc/types';
import {
  Layers,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
  Folder,
  CheckSquare,
  Square,
} from 'lucide-react';

export const ApplicationsPage: React.FC = () => {
  const {
    installedSoftware,
    setInstalledSoftware,
    selectedPlanItems,
    togglePlanItem,
    setSelectedPlanItems,
    setActiveView,
  } = useAppStore();

  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uninstallingId, setUninstallingId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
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
    confirmLabel: 'Confirm',
    onConfirm: () => {},
  });

  const loadSoftware = async () => {
    setLoading(true);
    try {
      const apps = await apiListSoftware();
      setInstalledSoftware(apps);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSoftware();
  }, []);

  const filteredApps = installedSoftware.filter((app) => {
    if (
      sourceFilter !== 'all' &&
      app.source.toLowerCase() !== sourceFilter.toLowerCase()
    ) {
      return false;
    }
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      app.display_name.toLowerCase().includes(q) ||
      app.package_name.toLowerCase().includes(q) ||
      (app.publisher || '').toLowerCase().includes(q)
    );
  });

  const totalAppBytes = installedSoftware.reduce(
    (sum, a) => sum + (a.estimated_size_bytes || 0),
    0
  );
  const totalUserDataBytes = installedSoftware.reduce(
    (sum, a) => sum + (a.user_data_bytes || 0),
    0
  );
  const totalFootprintBytes = installedSoftware.reduce(
    (sum, a) => sum + (a.total_footprint_bytes || 0),
    0
  );

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  const handleSelectAppUserDataForTrash = (app: InstalledSoftware) => {
    const userPaths = app.associated_paths.filter(
      (p) => !p.path.startsWith('/opt/') && !p.path.startsWith('/usr/')
    );
    if (userPaths.length === 0) return;

    const existingPaths = new Set(selectedPlanItems.map((i) => i.path));
    const newItems: PlanItem[] = [...selectedPlanItems];
    for (const p of userPaths) {
      if (!existingPaths.has(p.path)) {
        newItems.push({
          candidate_id: p.path,
          path: p.path,
          size_bytes: p.size_bytes,
          is_dir: p.kind !== 'Desktop Launcher' && p.kind !== 'Application Binary',
          risk_label: 'moderate',
          action: 'trash',
        });
      }
    }
    setSelectedPlanItems(newItems);
  };

  const requestUninstallApp = (app: InstalledSoftware) => {
    const cleanName = cleanDisplayText(app.display_name);
    setConfirmModal({
      isOpen: true,
      title: `Complete Uninstall for ${cleanName}`,
      description: `Uninstall ${cleanName} (${cleanDisplayText(app.source)}) using the system package manager?`,
      details: [
        `Application: ${cleanName}`,
        `Source: ${cleanDisplayText(app.source)}`,
        `Package footprint: ${formatBytes(app.estimated_size_bytes || 0)}`,
        `User data and cache footprint: ${formatBytes(app.user_data_bytes)}`,
      ],
      confirmLabel: 'Run Package Uninstaller',
      onConfirm: async () => {
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setUninstallingId(app.id);
        setStatusBanner(null);
        try {
          const msg = await apiUninstallSoftware(app.id, app.source);
          setStatusBanner({
            type: 'success',
            title: `${cleanName} uninstalled`,
            detail: cleanDisplayText(msg),
          });
          await loadSoftware();
        } catch (err: any) {
          setStatusBanner({
            type: 'error',
            title: `Could not auto uninstall ${cleanName}`,
            detail:
              'Copy the Complete Uninstall Command from the guide below and run it in your terminal.',
          });
          setExpandedAppId(app.id);
        } finally {
          setUninstallingId(null);
        }
      },
    });
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            Desktop Installed Software Audit and Uninstaller
          </h1>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Inspect every installed desktop application, its hidden user configuration and cache folders, and the complete way to uninstall it cleanly.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {selectedPlanItems.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('review_plan')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 cursor-pointer"
            >
              <span>Review &amp; Clean ({selectedPlanItems.length})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={loadSoftware}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
            <span>Refresh Audit</span>
          </button>
        </div>
      </div>

      {/* Summary Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Installed Desktop Apps</span>
          <div className="mt-1 text-xl font-bold text-text">
            {installedSoftware.length} Apps
          </div>
        </div>
        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Application Binaries</span>
          <div className="mt-1 text-xl font-bold text-text">{formatBytes(totalAppBytes)}</div>
        </div>
        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">User Configs and Caches</span>
          <div className="mt-1 text-xl font-bold text-warning">
            {formatBytes(totalUserDataBytes)}
          </div>
        </div>
        <div className="p-4 rounded-card bg-surface border border-border">
          <span className="text-xs text-text-muted font-medium">Combined Disk Footprint</span>
          <div className="mt-1 text-xl font-bold text-accent">
            {formatBytes(totalFootprintBytes)}
          </div>
        </div>
      </div>

      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            statusBanner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-warning/10 border-warning/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-semibold">{statusBanner.title}</div>
              <div className="text-text-muted">{statusBanner.detail}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Safety Notice Banner */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs text-text-muted space-y-1">
          <strong className="text-text font-semibold">
            How Complete Software Uninstallation Works:
          </strong>
          <p>
            Uninstalling an application normally leaves behind gigabytes of user configuration, cache, and sandbox data in your Home folder. Click <strong>Complete Uninstall Guide</strong> on any app below to see its exact package removal steps, copy the complete removal command, or move its user data folders to OS Trash.
          </p>
        </div>
      </div>

      {/* Filter & Source Selector */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search installed applications by name or description..."
          className="flex-1 min-w-[240px] bg-surface border border-border rounded-input px-3.5 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
        />

        <div className="flex flex-wrap items-center gap-1 bg-surface border border-border rounded-input p-1 text-xs">
          {['all', 'System Package', 'Flatpak App', 'User App', 'Standalone App'].map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                sourceFilter === src
                  ? 'bg-accent text-accent-contrast font-semibold'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              {src === 'all' ? 'All Sources' : src}
            </button>
          ))}
        </div>
      </div>

      {/* Software Audit List */}
      <div className="space-y-3">
        {filteredApps.map((app) => {
          const isExpanded = expandedAppId === app.id;
          const isUninstalling = uninstallingId === app.id;
          const copyCompleteKey = `complete-${app.id}`;
          const copyPkgKey = `pkg-${app.id}`;
          const userTrashablePaths = app.associated_paths.filter(
            (p) => !p.path.startsWith('/opt/') && !p.path.startsWith('/usr/')
          );

          return (
            <div
              key={app.id}
              className="rounded-card border border-border bg-surface overflow-hidden transition-colors"
            >
              {/* Main Row */}
              <div className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-input bg-surface-raised border border-border flex items-center justify-center text-accent shrink-0 mt-0.5">
                    <Layers className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-text">
                        {cleanDisplayText(app.display_name)}
                      </h3>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted whitespace-nowrap">
                        {cleanDisplayText(app.source)}
                      </span>
                      {app.version && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-accent/10 text-accent border border-accent/20 whitespace-nowrap">
                          v{cleanDisplayText(app.version)}
                        </span>
                      )}
                    </div>

                    {app.publisher && (
                      <p className="text-xs text-text-muted leading-relaxed">
                        {cleanDisplayText(app.publisher)}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-text-muted pt-0.5">
                      <span>
                        App Binary:{' '}
                        <strong className="text-text">
                          {formatBytes(app.estimated_size_bytes || 0)}
                        </strong>
                      </span>
                      <span>
                        User Config and Cache:{' '}
                        <strong className="text-warning">
                          {formatBytes(app.user_data_bytes)}
                        </strong>
                      </span>
                      <span>
                        Found Locations:{' '}
                        <strong className="text-text">{app.associated_paths.length}</strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Side: Total Footprint & Buttons */}
                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 flex-wrap">
                  <div className="text-left md:text-right min-w-[90px]">
                    <div className="text-base font-bold text-accent whitespace-nowrap">
                      {formatBytes(app.total_footprint_bytes)}
                    </div>
                    <span className="text-[10px] text-text-muted block whitespace-nowrap">
                      Total Footprint
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleCopyText(copyCompleteKey, app.complete_uninstall_command)}
                      className="px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      {copiedId === copyCompleteKey ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-success" />
                          <span className="text-success">Copied Cmd</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-accent" />
                          <span>Copy Complete Uninstall</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedAppId((prev) => (prev === app.id ? null : app.id))
                      }
                      className="px-3 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>Complete Uninstall Guide</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Expanded Complete Uninstall Guide & Associated Data Inspector */}
              {isExpanded && (
                <div className="p-5 bg-surface-raised/50 border-t border-border space-y-4 text-xs">
                  {/* Step by step instructions */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-text">
                      Step by Step Complete Uninstall Instructions for{' '}
                      {cleanDisplayText(app.display_name)}
                    </h4>
                    <ol className="space-y-1.5 text-text-muted list-decimal list-inside">
                      {app.uninstall_steps.map((step, sIdx) => (
                        <li key={sIdx} className="leading-relaxed">
                          {cleanDisplayText(step)}
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* Associated Folders and Files */}
                  {app.associated_paths.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-text">
                          Discovered Application Folders, Configs, and Caches (
                          {app.associated_paths.length})
                        </span>
                        {userTrashablePaths.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleSelectAppUserDataForTrash(app)}
                            className="px-2.5 py-1 rounded bg-accent/15 border border-accent/30 text-accent font-semibold text-[11px] cursor-pointer"
                          >
                            Select All User Data and Caches for Trash
                          </button>
                        )}
                      </div>

                      <div className="rounded-input border border-border bg-surface divide-y divide-border/60 overflow-hidden">
                        {app.associated_paths.map((dp) => {
                          const isSystemPath =
                            dp.path.startsWith('/opt/') || dp.path.startsWith('/usr/');
                          const isSelected = selectedPlanItems.some(
                            (i) => i.path === dp.path
                          );

                          return (
                            <div
                              key={dp.path}
                              className="p-2.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {!isSystemPath ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      togglePlanItem({
                                        candidate_id: dp.path,
                                        path: dp.path,
                                        size_bytes: dp.size_bytes,
                                        is_dir:
                                          dp.kind !== 'Desktop Launcher' &&
                                          dp.kind !== 'Application Binary',
                                        risk_label: 'moderate',
                                        action: 'trash',
                                      })
                                    }
                                    className="text-text-muted hover:text-accent shrink-0 cursor-pointer"
                                  >
                                    {isSelected ? (
                                      <CheckSquare className="w-4 h-4 text-accent" />
                                    ) : (
                                      <Square className="w-4 h-4" />
                                    )}
                                  </button>
                                ) : (
                                  <Folder className="w-4 h-4 text-accent shrink-0" />
                                )}
                                <span className="font-mono text-[11px] text-text break-all">
                                  {dp.path}
                                </span>
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface-raised border border-border text-text-muted whitespace-nowrap">
                                  {cleanDisplayText(dp.kind)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="font-bold text-text whitespace-nowrap">
                                  {formatBytes(dp.size_bytes)}
                                </span>
                                <button
                                  type="button"
                                  title="Open in File Manager"
                                  onClick={() => apiRevealPath(dp.path)}
                                  className="p-1 rounded bg-surface-raised border border-border text-text-muted hover:text-accent cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Action Footer inside Expanded Panel */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
                    <div className="flex flex-wrap items-center gap-2">
                      {app.uninstall_command && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(copyPkgKey, app.uninstall_command!)}
                          className="px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-border text-xs font-medium text-text inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedId === copyPkgKey ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-success" />
                              <span className="text-success">Copied Package Command</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-text-muted" />
                              <span>Copy Package Remove Only</span>
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(copyCompleteKey, app.complete_uninstall_command)
                        }
                        className="px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-border text-xs font-semibold text-accent inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === copyCompleteKey ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-success" />
                            <span className="text-success">Copied Complete Command</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Complete Uninstall Command</span>
                          </>
                        )}
                      </button>
                    </div>

                    {(app.source === 'Flatpak App' || app.source === 'System Package') && (
                      <button
                        type="button"
                        disabled={isUninstalling}
                        onClick={() => requestUninstallApp(app)}
                        className="px-3.5 py-1.5 rounded-input bg-danger text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isUninstalling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {isUninstalling ? 'Uninstalling...' : 'Run Package Uninstaller'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ConfirmActionModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        description={confirmModal.description}
        details={confirmModal.details}
        confirmLabel={confirmModal.confirmLabel}
        onClose={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmModal.onConfirm}
      />
    </div>
  );
};
