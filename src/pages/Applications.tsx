import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { apiListSoftware } from '../lib/ipc/commands';
import { formatBytes } from '../lib/format/bytes';
import { Layers, ShieldCheck, RefreshCw, Copy, Check } from 'lucide-react';

export const ApplicationsPage: React.FC = () => {
  const { installedSoftware, setInstalledSoftware } = useAppStore();
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
    if (installedSoftware.length === 0) {
      loadSoftware();
    }
  }, []);

  const filteredApps = installedSoftware.filter(
    (app) =>
      app.display_name.toLowerCase().includes(filter.toLowerCase()) ||
      app.id.toLowerCase().includes(filter.toLowerCase())
  );

  const handleCopyUninstall = async (appId: string, source: string) => {
    const cmd =
      source.startsWith('flatpak')
        ? `flatpak uninstall ${appId.replace('flatpak:', '')}`
        : `# Uninstall via your system package manager (pacman -R / apt remove)`;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedId(appId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Installed Applications</h1>
          <p className="text-sm text-text-muted mt-1">
            Flatpak and desktop applications discovered on your computer. Cleora never deletes program folders directly; use official package managers to uninstall.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSoftware}
          aria-label="Refresh installed applications"
          className="p-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-text cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Safety Notice Banner */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs text-text-muted space-y-1">
          <strong className="text-text font-semibold">Safe Package Uninstallation:</strong>
          <p>
            Cleora delegates software removal to official package managers (`flatpak`, `pacman`, `apt`) so shared libraries and system dependencies are never corrupted.
          </p>
        </div>
      </div>

      <input
        type="text"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filter applications by name..."
        className="w-full bg-surface border border-border rounded-input px-3 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
      />

      {/* Software Table */}
      <div className="rounded-card border border-border bg-surface overflow-hidden">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-border bg-surface-raised/50 text-text-muted font-semibold">
              <th className="py-2.5 px-4">Application Name</th>
              <th className="py-2.5 px-4 w-28">Version</th>
              <th className="py-2.5 px-4 w-28 text-right">Size</th>
              <th className="py-2.5 px-4 w-32">Source</th>
              <th className="py-2.5 px-4 w-40 text-right">Uninstall Cmd</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {filteredApps.map((app) => (
              <tr key={app.id} className="hover:bg-surface-raised/40 transition-colors">
                <td className="py-3 px-4 font-medium text-text">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-input bg-surface-raised border border-border flex items-center justify-center text-text-muted shrink-0">
                      <Layers className="w-3.5 h-3.5 text-accent" />
                    </div>
                    <div>
                      <div>{app.display_name}</div>
                      <div className="text-[10px] font-mono text-text-muted">{app.id}</div>
                    </div>
                  </div>
                </td>
                <td className="py-3 px-4 font-mono text-[11px] text-text-muted">
                  {app.version || '—'}
                </td>
                <td className="py-3 px-4 text-right font-semibold text-text whitespace-nowrap">
                  {app.estimated_size_bytes ? formatBytes(app.estimated_size_bytes) : '—'}
                </td>
                <td className="py-3 px-4">
                  <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                    {app.source}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  {app.source.startsWith('flatpak') ? (
                    <button
                      type="button"
                      onClick={() => handleCopyUninstall(app.id, app.source)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text transition-colors cursor-pointer"
                    >
                      {copiedId === app.id ? (
                        <>
                          <Check className="w-3 h-3 text-success" />
                          <span className="text-success">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-accent" />
                          <span>Copy Uninstall</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="text-[11px] text-text-muted">System Package</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
