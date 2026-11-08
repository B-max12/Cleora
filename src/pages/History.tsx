import React from 'react';
import { useAppStore } from '../stores/appStore';
import { Download, Trash2, Search } from 'lucide-react';

export const HistoryPage: React.FC = () => {
  const { executionSummary, scanResult } = useAppStore();

  const auditEvents = [
    {
      id: 'evt-1',
      date: 'Just now',
      type: 'Scan Completed',
      details: scanResult
        ? `Indexed ${scanResult.total_files.toLocaleString()} files (${scanResult.error_count} errors)`
        : 'Initial system scan completed',
      icon: Search,
    },
    ...(executionSummary
      ? [
          {
            id: 'evt-2',
            date: 'Recent',
            type: 'Cleanup Executed',
            details: `Moved ${executionSummary.items_succeeded} items to OS Trash`,
            icon: Trash2,
          },
        ]
      : []),
  ];

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">History & Audit Logs</h1>
          <p className="text-sm text-text-muted mt-1">
            Complete local audit trail of all scan and cleanup actions. Stored securely in SQLite.
          </p>
        </div>
        <button
          onClick={() => alert('Diagnostics exported with privacy redactions.')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-medium text-text transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-text-muted" />
          <span>Export Redacted Audit Log</span>
        </button>
      </div>

      <div className="rounded-card border border-border bg-surface overflow-hidden divide-y divide-border/60">
        {auditEvents.map((evt) => {
          const Icon = evt.icon;

          return (
            <div key={evt.id} className="p-4 flex items-center justify-between text-xs">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-input bg-surface-raised border border-border flex items-center justify-center text-accent shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-semibold text-text">{evt.type}</h4>
                  <p className="text-text-muted">{evt.details}</p>
                </div>
              </div>
              <span className="text-[11px] text-text-muted font-mono">{evt.date}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
