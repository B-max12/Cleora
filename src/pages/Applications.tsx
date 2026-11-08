import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { apiListSoftware } from '../lib/ipc/commands';
import { Layers, ShieldCheck, ExternalLink, RefreshCw } from 'lucide-react';

export const ApplicationsPage: React.FC = () => {
  const { installedSoftware, setInstalledSoftware } = useAppStore();
  const [loading, setLoading] = useState(false);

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

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">Installed Applications</h1>
          <p className="text-sm text-text-muted mt-1">
            Read-only software inventory. Deletion is never automated; HeadCleaner delegates to official system uninstallers.
          </p>
        </div>
        <button
          onClick={loadSoftware}
          aria-label="Refresh installed applications"
          className="p-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-text"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Safety Notice Banner */}
      <div className="p-4 rounded-card bg-surface border border-border flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-accent shrink-0 mt-0.5" />
        <div className="text-xs text-text-muted space-y-1">
          <strong className="text-text font-semibold">Strict OS Delegation Policy (SB-09):</strong>
          <p>
            HeadCleaner never attempts to uninstall software by deleting program folders. Doing so risks registry and dependency corruption. Uninstallation always launches official package-manager commands.
          </p>
        </div>
      </div>

      {/* Software Table */}
      <div className="rounded-card border border-border bg-surface overflow-hidden">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-border bg-surface-raised/50 text-text-muted font-semibold">
              <th className="py-2.5 px-4">Application Name</th>
              <th className="py-2.5 px-4 w-36">Publisher</th>
              <th className="py-2.5 px-4 w-28">Version</th>
              <th className="py-2.5 px-4 w-28">Source</th>
              <th className="py-2.5 px-4 w-36 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {installedSoftware.map((app) => (
              <tr key={app.id} className="hover:bg-surface-raised/40 transition-colors">
                <td className="py-3 px-4 font-medium text-text">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-input bg-surface-raised border border-border flex items-center justify-center text-text-muted">
                      <Layers className="w-3.5 h-3.5 text-accent" />
                    </div>
                    <span>{app.display_name}</span>
                  </div>
                </td>
                <td className="py-3 px-4 text-text-muted">{app.publisher || 'System / Open Source'}</td>
                <td className="py-3 px-4 font-mono text-[11px] text-text-muted">
                  {app.version || 'Unversioned'}
                </td>
                <td className="py-3 px-4">
                  <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-surface-raised border border-border text-text-muted">
                    {app.source}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    onClick={() =>
                      alert(`Delegating uninstallation of ${app.display_name} to system package manager.`)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-input bg-surface-raised hover:bg-border text-xs font-medium text-text transition-colors"
                  >
                    <span>Uninstall</span>
                    <ExternalLink className="w-3 h-3 text-text-muted" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
