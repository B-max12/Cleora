import React, { useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { Folder, FileText, ShieldCheck, CheckSquare, Square } from 'lucide-react';

export const ExplorerPage: React.FC = () => {
  const { scanResult, togglePlanItem, selectedPlanItems } = useAppStore();
  const [filter, setFilter] = useState('');

  if (!scanResult || scanResult.entries.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3">
        <Folder className="w-12 h-12 mx-auto stroke-1" />
        <h3 className="text-sm font-semibold text-text">No scan results to display</h3>
        <p className="text-xs">Run a scan first to explore files and folders.</p>
      </div>
    );
  }

  const filteredEntries = scanResult.entries.filter((e) =>
    e.path.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6 select-none">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">File Explorer</h1>
          <p className="text-sm text-text-muted mt-1">
            Browse scanned hierarchy. Categorize files and select safe items for review.
          </p>
        </div>
        <div className="text-xs text-text-muted">
          Showing {filteredEntries.length} of {scanResult.entries.length} items
        </div>
      </div>

      {/* Filter Omnibar */}
      <div className="flex gap-4">
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by filename or path substring..."
          className="flex-1 bg-surface border border-border rounded-input px-3 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
        />
      </div>

      {/* Table */}
      <div className="rounded-card border border-border bg-surface overflow-hidden">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-border bg-surface-raised/50 text-text-muted font-semibold">
              <th className="py-2.5 px-4 w-10">Select</th>
              <th className="py-2.5 px-4">Name / Path</th>
              <th className="py-2.5 px-4 w-28">Type</th>
              <th className="py-2.5 px-4 w-32 text-right">Size</th>
              <th className="py-2.5 px-4 w-36">Policy Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {filteredEntries.slice(0, 100).map((entry, idx) => {
              const isSelected = selectedPlanItems.some((i) => i.path === entry.path);

              return (
                <tr key={idx} className="hover:bg-surface-raised/40 transition-colors">
                  <td className="py-2.5 px-4">
                    {entry.is_protected ? (
                      <span title="Protected by policy" className="text-text-muted">
                        -
                      </span>
                    ) : (
                      <button
                        onClick={() =>
                          togglePlanItem({
                            candidate_id: entry.path,
                            path: entry.path,
                            size_bytes: entry.size_bytes,
                            is_dir: entry.is_dir,
                            risk_label: 'moderate',
                            action: 'trash',
                          })
                        }
                        className="text-text-muted hover:text-accent"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-accent" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[11px] truncate max-w-md">
                    <div className="flex items-center gap-2">
                      {entry.is_dir ? (
                        <Folder className="w-4 h-4 text-accent shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 text-text-muted shrink-0" />
                      )}
                      <span className="truncate">{entry.path}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-text-muted">
                    {entry.is_dir ? 'Directory' : entry.is_symlink ? 'Symlink' : 'File'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-medium text-text">
                    {entry.size_bytes > 0 ? formatBytes(entry.size_bytes) : '-'}
                  </td>
                  <td className="py-2.5 px-4">
                    {entry.is_protected ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-danger font-medium bg-danger/10 px-2 py-0.5 rounded-full">
                        <ShieldCheck className="w-3 h-3" />
                        Protected (R0)
                      </span>
                    ) : (
                      <span className="inline-flex text-[11px] text-text-muted bg-surface-raised px-2 py-0.5 rounded-full">
                        Eligible
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
