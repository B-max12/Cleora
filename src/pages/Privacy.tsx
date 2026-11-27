import React, { useEffect, useState } from 'react';
import { apiGetPrivacyAudit, apiRunToolAction } from '../lib/ipc/commands';
import type { PrivacyAuditReport } from '../lib/ipc/types';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { ShieldCheck, Lock, Globe, Info, RefreshCw, Sparkles, Loader2 } from 'lucide-react';

export const PrivacyPage: React.FC = () => {
  const [report, setReport] = useState<PrivacyAuditReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadAudit = async () => {
    setLoading(true);
    try {
      const data = await apiGetPrivacyAudit();
      setReport(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const handleCleanBrowserCaches = async () => {
    setCleaning(true);
    setStatusMsg(null);
    try {
      const res = await apiRunToolAction('user-cache-clean');
      setStatusMsg(
        res.succeeded
          ? `Moved browser and app caches to OS Trash (${formatBytes(res.bytes_freed)}).`
          : cleanDisplayText(res.stderr || 'Cleanup failed')
      );
      await loadAudit();
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8 select-none">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Lock className="w-6 h-6 text-accent shrink-0" />
            <h1 className="text-2xl font-bold tracking-tight text-text">Privacy Center</h1>
          </div>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Inspect browser cache footprints, verify credential folder locks, and review honest storage security guidance.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAudit}
          disabled={loading}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-card bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-accent' : ''}`} />
          <span>Refresh Audit</span>
        </button>
      </div>

      {statusMsg && (
        <div className="p-4 rounded-card bg-success/10 border border-success/30 text-xs text-text">
          {statusMsg}
        </div>
      )}

      {report && (
        <>
          <div className="p-5 rounded-card bg-surface border border-success/30 flex items-center gap-3 text-xs">
            <ShieldCheck className="w-5 h-5 text-success shrink-0" />
            <div>
              <div className="font-bold text-text">{cleanDisplayText(report.telemetry_status)}</div>
              <div className="text-text-muted mt-0.5">
                No accounts, no cloud uploads, and zero background network connections.
              </div>
            </div>
          </div>

          {/* Browser Caches */}
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-bold text-text flex items-center gap-2">
                <Globe className="w-4 h-4 text-accent" />
                <span>Browser Cache Exposure</span>
              </h2>
              {report.browser_caches.length > 0 && (
                <button
                  type="button"
                  disabled={cleaning}
                  onClick={handleCleanBrowserCaches}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-input bg-accent text-accent-contrast text-xs font-semibold hover:opacity-90 cursor-pointer"
                >
                  {cleaning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Move Browser Caches to Trash</span>
                </button>
              )}
            </div>

            {report.browser_caches.length === 0 ? (
              <div className="p-6 rounded-card bg-surface border border-border text-xs text-text-muted">
                No large browser cache directories detected.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {report.browser_caches.map((b) => (
                  <div
                    key={b.cache_path}
                    className="p-4 rounded-card bg-surface border border-border space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-text">
                        {cleanDisplayText(b.browser_name)}
                      </span>
                      <span className="text-xs font-bold text-text">
                        {formatBytes(b.size_bytes)}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-text-muted break-all">
                      {b.cache_path}
                    </div>
                    <p className="text-xs text-text-muted">{cleanDisplayText(b.note)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Protected Credential Folders */}
          <section className="space-y-4">
            <h2 className="text-base font-bold text-text flex items-center gap-2">
              <Lock className="w-4 h-4 text-success" />
              <span>Protected Credential Directories (R0 Locked)</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {report.protected_credentials.map((cred) => (
                <div
                  key={cred.path}
                  className="p-4 rounded-card bg-surface border border-border flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-text">{cred.name}</div>
                    <div className="font-mono text-[11px] text-text-muted truncate">{cred.path}</div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-md bg-success/10 border border-success/30 text-success text-[11px] font-semibold whitespace-nowrap shrink-0">
                    {cred.exists ? 'Present and Locked' : 'Protected'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Secure Deletion Limitations */}
          <div className="p-5 rounded-card bg-surface border border-border flex items-start gap-3 text-xs">
            <Info className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-bold text-text">
                SSD and Copy on Write Secure Deletion Limitations
              </div>
              <p className="text-text-muted">{cleanDisplayText(report.secure_deletion_guidance)}</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

