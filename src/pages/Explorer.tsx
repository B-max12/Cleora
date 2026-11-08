import React, { useState } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiRevealPath } from '../lib/ipc/commands';
import { Treemap } from '../components/charts/Treemap';
import { Folder, FileText, ShieldCheck, CheckSquare, Square, ExternalLink, LayoutGrid, List } from 'lucide-react';

export const ExplorerPage: React.FC = () => {
  const { scanResult, togglePlanItem, selectedPlanItems, suggestions } = useAppStore();
  const [filter, setFilter] = useState('');
  const [viewMode, setViewMode] = useState<'treemap' | 'table'>('treemap');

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
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-surface-raised border border-border rounded-input p-0.5 text-xs">
            <button
              onClick={() => setViewMode('treemap')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'treemap'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Treemap</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
          </div>
          <div className="text-xs text-text-muted">
            {filteredEntries.length} items
          </div>
        </div>
      </div>

      {viewMode === 'treemap' ? (
        <div className="space-y-4">
          <Treemap
            entries={scanResult.entries}
            suggestions={suggestions}
            onSelectPath={(p) => setFilter(p)}
          />
        </div>
      ) : (
        <div className="space-y-4">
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
                  <th className="py-2.5 px-4 w-20 text-center">Actions</th>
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
                      <td className="py-2.5 px-4 text-center">
                        <button
                          onClick={() => apiRevealPath(entry.path)}
                          title="Reveal in File Manager"
                          className="p-1 rounded text-text-muted hover:text-accent hover:bg-surface-raised transition-colors inline-flex items-center justify-center cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
