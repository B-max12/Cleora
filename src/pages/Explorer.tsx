import React, { useState, useMemo } from 'react';
import { useAppStore } from '../stores/appStore';
import { formatBytes } from '../lib/format/bytes';
import { apiRevealPath } from '../lib/ipc/commands';
import { Treemap } from '../components/charts/Treemap';
import {
  Folder,
  FileText,
  ShieldCheck,
  CheckSquare,
  Square,
  ExternalLink,
  LayoutGrid,
  List,
  FolderSearch,
} from 'lucide-react';

export const ExplorerPage: React.FC = () => {
  const { scanResult, togglePlanItem, selectedPlanItems, suggestions, setActiveView } =
    useAppStore();
  const [filter, setFilter] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'treemap'>('table');
  const [kindFilter, setKindFilter] = useState<'all' | 'dirs' | 'files'>('all');
  const [visibleLimit, setVisibleLimit] = useState(100);

  const sortedAndFilteredEntries = useMemo(() => {
    if (!scanResult) return [];
    return scanResult.entries
      .filter((e) => {
        if (e.size_bytes === 0) return false;
        if (kindFilter === 'dirs' && !e.is_dir) return false;
        if (kindFilter === 'files' && e.is_dir) return false;
        if (filter && !e.path.toLowerCase().includes(filter.toLowerCase())) return false;
        return true;
      })
      .sort((a, b) => b.size_bytes - a.size_bytes);
  }, [scanResult, filter, kindFilter]);

  if (!scanResult || scanResult.entries.length === 0) {
    return (
      <div className="p-12 text-center text-text-muted space-y-3 select-none">
        <Folder className="w-12 h-12 mx-auto stroke-1 text-accent" />
        <h3 className="text-sm font-semibold text-text">No folder scan loaded yet</h3>
        <p className="text-xs max-w-md mx-auto">
          Run a folder scan on your Home or Projects directory to explore interactive folder sizes and visual treemap blocks.
        </p>
        <button
          type="button"
          onClick={() => setActiveView('analyze')}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold cursor-pointer"
        >
          <FolderSearch className="w-3.5 h-3.5" />
          <span>Scan a Folder</span>
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6 select-none">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-text">
            Storage Map and Largest Items
          </h1>
          <p className="text-sm text-text-muted mt-1">
            Sorted largest first with full recursive folder sizes. Protected Git and system paths are locked.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-surface-raised border border-border rounded-input p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Largest List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('treemap')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded font-medium transition-colors cursor-pointer ${
                viewMode === 'treemap'
                  ? 'bg-accent text-accent-contrast shadow-sm'
                  : 'text-text-muted hover:text-text'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Visual Treemap</span>
            </button>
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
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter by folder or filename..."
              className="flex-1 min-w-[220px] bg-surface border border-border rounded-input px-3 py-2 text-xs text-text placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-accent"
            />
            <div className="flex items-center gap-1 bg-surface border border-border rounded-input p-0.5 text-xs">
              {(['all', 'dirs', 'files'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`px-3 py-1.5 rounded font-medium capitalize cursor-pointer ${
                    kindFilter === k
                      ? 'bg-surface-raised text-accent font-semibold'
                      : 'text-text-muted hover:text-text'
                  }`}
                >
                  {k === 'all' ? 'All' : k === 'dirs' ? 'Folders Only' : 'Files Only'}
                </button>
              ))}
            </div>
            <span className="text-xs text-text-muted whitespace-nowrap">
              {sortedAndFilteredEntries.length.toLocaleString()} items
            </span>
          </div>

          {/* Responsive List */}
          <div className="rounded-card border border-border bg-surface divide-y divide-border/60 overflow-hidden">
            {sortedAndFilteredEntries.slice(0, visibleLimit).map((entry, idx) => {
              const isSelected = selectedPlanItems.some((i) => i.path === entry.path);

              return (
                <div
                  key={idx}
                  className="p-3.5 hover:bg-surface-raised/40 transition-colors flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {entry.is_protected ? (
                      <span
                        title="Protected by safety policy"
                        className="text-[10px] text-text-muted font-semibold px-1.5 py-0.5 rounded bg-surface-raised"
                      >
                        Locked
                      </span>
                    ) : (
                      <button
                        type="button"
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
                        className="text-text-muted hover:text-accent shrink-0 cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-accent" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    )}

                    {entry.is_dir ? (
                      <Folder className="w-4 h-4 text-accent shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-text-muted shrink-0" />
                    )}

                    <span className="font-mono text-[11px] text-text break-all">
                      {entry.path}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-text-muted whitespace-nowrap">
                      {entry.is_dir ? 'Folder' : entry.is_symlink ? 'Symlink' : 'File'}
                    </span>
                    {entry.is_protected ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-danger font-semibold bg-danger/10 px-2 py-0.5 rounded-md whitespace-nowrap">
                        <ShieldCheck className="w-3 h-3" />
                        Protected
                      </span>
                    ) : (
                      <span className="inline-flex text-[10px] text-text-muted bg-surface-raised px-2 py-0.5 rounded-md whitespace-nowrap">
                        Selectable
                      </span>
                    )}
                    <span className="font-bold text-text whitespace-nowrap min-w-[72px] text-right">
                      {formatBytes(entry.size_bytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => apiRevealPath(entry.path)}
                      title="Open in File Manager"
                      className="p-1.5 rounded bg-surface-raised border border-border text-text-muted hover:text-accent transition-colors inline-flex items-center justify-center cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {sortedAndFilteredEntries.length > visibleLimit && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 100)}
                className="px-4 py-2 rounded-input bg-surface border border-border hover:bg-surface-raised text-xs font-semibold text-text cursor-pointer"
              >
                Show 100 More ({sortedAndFilteredEntries.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
