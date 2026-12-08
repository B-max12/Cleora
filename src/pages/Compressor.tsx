import React, { useEffect, useState } from 'react';
import { useAppStore } from '../stores/appStore';
import {
  apiCompressFileLossless,
  apiDecompressFileLossless,
  apiListOperationJournal,
  apiPickDirectory,
  apiRevealPath,
  apiScanCompressibleFiles,
} from '../lib/ipc/commands';
import type {
  CompressibleCandidate,
  CompressionScanReport,
  JournalEntry,
} from '../lib/ipc/types';
import { formatBytes, cleanDisplayText } from '../lib/format/bytes';
import { ConfirmActionModal } from '../components/common/ConfirmActionModal';
import { InfoTip } from '../components/common/InfoTip';
import { SafetyBadge } from '../components/common/SafetyBadge';
import {
  Archive,
  CheckCircle2,
  AlertCircle,
  FolderOpen,
  HardDrive,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  ExternalLink,
  Layers,
} from 'lucide-react';

export const CompressorPage: React.FC = () => {
  const { selectedScanPath, homeDir } = useAppStore();
  const [targetPath, setTargetPath] = useState(selectedScanPath || homeDir || '');
  const [minSizeMb, setMinSizeMb] = useState<number>(5);
  const [scanning, setScanning] = useState(false);
  const [workingPath, setWorkingPath] = useState<string | null>(null);
  const [report, setReport] = useState<CompressionScanReport | null>(null);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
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
    confirmLabel: 'Compress Losslessly',
    onConfirm: () => {},
  });

  const loadJournal = async () => {
    try {
      const entries = await apiListOperationJournal();
      setJournal(entries.filter((e) => e.operation_type.startsWith('compress_')));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!targetPath && (selectedScanPath || homeDir)) {
      setTargetPath(selectedScanPath || homeDir);
    }
    loadJournal();
  }, [selectedScanPath, homeDir]);

  const handleScan = async () => {
    const dir = targetPath.trim() || homeDir;
    if (!dir) return;
    setScanning(true);
    setBanner(null);
    try {
      const res = await apiScanCompressibleFiles(dir, minSizeMb);
      setReport(res);
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: 'Compressibility scan failed',
        detail: cleanDisplayText(err?.toString() || 'Unknown error'),
      });
    } finally {
      setScanning(false);
    }
  };

  const handleBrowse = async () => {
    const picked = await apiPickDirectory();
    if (picked) setTargetPath(picked);
  };

  const requestCompress = (cand: CompressibleCandidate) => {
    const methodLabel =
      cand.recommended_method === 'sparse_punch'
        ? 'Punch Empty Zero Blocks (In-Place)'
        : cand.recommended_method === 'lossless_png'
        ? 'Lossless PNG Pixel Re-Encode'
        : 'BLAKE3-Verified Zstandard (.zst)';

    setConfirmModal({
      isOpen: true,
      title: `Losslessly Compress ${cand.name}`,
      description:
        cand.recommended_method === 'zst_archive'
          ? 'Cleora compresses this file with Zstandard, stream-decompresses to verify a 100% BLAKE3 hash match, and moves the original safely to Trash. You can decompress it back anytime in 1 click.'
          : cand.explanation,
      details: [
        `File: ${cand.path}`,
        `Current size: ${formatBytes(cand.size_bytes)}`,
        `Estimated savings: ~${formatBytes(cand.estimated_savings_bytes)} (${cand.estimated_savings_pct}%)`,
        `Method: ${methodLabel}`,
      ],
      confirmLabel: 'Compress with 0% Data Loss',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, isOpen: false }));
        setWorkingPath(cand.path);
        setBanner(null);
        try {
          const res = await apiCompressFileLossless(cand.path, cand.recommended_method, 6);
          setBanner({
            type: 'success',
            title: `Saved ${formatBytes(res.bytes_saved)} losslessly (${cand.name})`,
            detail: `${res.note} Verified BLAKE3: ${res.verified_blake3.slice(0, 16)}...`,
          });
          await Promise.all([handleScan(), loadJournal()]);
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: `Could not compress ${cand.name}`,
            detail: cleanDisplayText(err?.toString() || 'Compression error'),
          });
        } finally {
          setWorkingPath(null);
        }
      },
    });
  };

  const requestOsTransparent = () => {
    const dir = targetPath.trim();
    if (!dir) return;
    setConfirmModal({
      isOpen: true,
      title: 'Apply Transparent OS Compression In-Place',
      description:
        'Applies native filesystem compression directly to this folder. Filenames stay identical and every app continues opening files normally with zero data loss.',
      details: [`Folder: ${dir}`, `Engine: ${report?.os_transparent_label || 'Native OS'}`],
      confirmLabel: 'Apply Transparent Compression',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, isOpen: false }));
        setWorkingPath(dir);
        setBanner(null);
        try {
          const res = await apiCompressFileLossless(dir, 'os_transparent', 6);
          setBanner({
            type: 'success',
            title: `Transparent OS compression finished (${formatBytes(res.bytes_saved)} reclaimed)`,
            detail: res.note,
          });
          await loadJournal();
        } catch (err: any) {
          setBanner({
            type: 'error',
            title: 'Transparent OS compression notice',
            detail: cleanDisplayText(err?.toString() || 'Unsupported filesystem'),
          });
        } finally {
          setWorkingPath(null);
        }
      },
    });
  };

  const handleDecompress = async (zstPath: string) => {
    setWorkingPath(zstPath);
    setBanner(null);
    try {
      const res = await apiDecompressFileLossless(zstPath);
      setBanner({
        type: 'success',
        title: `Restored original file (${formatBytes(res.compressed_bytes)})`,
        detail: `Unpacked bit-for-bit to ${res.output_path}`,
      });
      await loadJournal();
    } catch (err: any) {
      setBanner({
        type: 'error',
        title: 'Restore failed',
        detail: cleanDisplayText(err?.toString() || 'Decompression error'),
      });
    } finally {
      setWorkingPath(null);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-text">
              Lossless Space Compressor
            </h1>
            <SafetyBadge level="safe" label="0% Data Loss" />
            <InfoTip
              title="How does Lossless Compression work?"
              text="Cleora samples file entropy first to skip already-compressed media (MP4/JPG/ZIP), then shrinks compressible files using BLAKE3-verified Zstandard, sparse hole-punching, lossless PNG re-encoding, or native OS transparent compression."
            />
          </div>
          <p className="text-sm text-text-muted mt-1 max-w-2xl">
            Reclaim gigabytes from logs, SQL dumps, VM disks, PNGs, and cold archives without losing a single byte. Every compressed file is verified bit-for-bit before touching the original.
          </p>
        </div>
      </div>

      {/* Outcome Banner */}
      {banner && (
        <div
          className={`p-4 rounded-card border flex items-start justify-between gap-4 text-xs ${
            banner.type === 'success'
              ? 'bg-success/10 border-success/30 text-text'
              : 'bg-warning/10 border-warning/30 text-text'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
            )}
            <div className="space-y-1 min-w-0">
              <div className="font-semibold">{banner.title}</div>
              <div className="text-text-muted break-words">{banner.detail}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-text-muted hover:text-text text-xs px-2 py-0.5 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Scan Controls */}
      <div className="p-5 rounded-card bg-surface border border-border space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={targetPath}
            onChange={(e) => setTargetPath(e.target.value)}
            placeholder="Folder to scan for compressible files..."
            aria-label="Target folder for lossless compression scan"
            className="flex-1 min-w-[240px] px-3 py-2 rounded-input bg-surface-raised border border-border text-xs font-mono text-text focus:outline-none focus:border-accent"
          />
          <button
            type="button"
            onClick={handleBrowse}
            className="flex items-center gap-1.5 px-3 py-2 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-medium text-text cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-accent" />
            <span>Browse</span>
          </button>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-text-muted">Min size:</span>
            {[1, 5, 25, 100].map((mb) => (
              <button
                key={mb}
                type="button"
                onClick={() => setMinSizeMb(mb)}
                className={`px-2 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                  minSizeMb === mb
                    ? 'bg-accent/15 border-accent text-accent'
                    : 'bg-surface-raised border-border text-text-muted'
                }`}
              >
                {mb} MB
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={scanning || !targetPath.trim()}
            onClick={handleScan}
            className="flex items-center gap-1.5 px-4 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
            <span>{scanning ? 'Sampling Entropy...' : 'Scan Compressibility'}</span>
          </button>
        </div>

        {/* OS Transparent Compression Strip */}
        <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-text-muted">
            <HardDrive className="w-4 h-4 text-accent shrink-0" />
            <span>
              <strong className="text-text">In-Place Transparent OS Compression:</strong>{' '}
              {report
                ? report.os_transparent_label
                : 'Supports Windows NTFS Compact (LZX) and Linux Btrfs Zstd without renaming files.'}
            </span>
          </div>
          <button
            type="button"
            disabled={!targetPath.trim() || workingPath !== null || (report !== null && !report.os_transparent_supported)}
            onClick={requestOsTransparent}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text disabled:opacity-50 cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-accent" />
            <span>Compress Folder In-Place</span>
          </button>
        </div>
      </div>

      {/* Scan Summary & Candidates */}
      {report && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-card bg-surface border border-border">
              <div className="text-[11px] text-text-muted uppercase font-bold">
                Estimated Lossless Savings
              </div>
              <div className="text-xl font-bold text-success mt-1">
                {formatBytes(report.total_estimated_savings_bytes)}
              </div>
              <div className="text-[11px] text-text-muted mt-0.5">
                From {report.candidates.length} compressible files ({formatBytes(report.total_candidate_bytes)})
              </div>
            </div>
            <div className="p-4 rounded-card bg-surface border border-border">
              <div className="text-[11px] text-text-muted uppercase font-bold">
                Already-Compressed Skipped
              </div>
              <div className="text-xl font-bold text-text mt-1">
                {report.skipped_incompressible_count} files
              </div>
              <div className="text-[11px] text-text-muted mt-0.5">
                Auto-skipped MP4, JPG, ZIP, high-entropy binaries
              </div>
            </div>
            <div className="p-4 rounded-card bg-surface border border-border">
              <div className="text-[11px] text-text-muted uppercase font-bold">
                Integrity Guarantee
              </div>
              <div className="text-sm font-bold text-accent mt-1">
                BLAKE3 Roundtrip Verified
              </div>
              <div className="text-[11px] text-text-muted mt-0.5">
                Originals always move to OS Trash first
              </div>
            </div>
          </div>

          {report.candidates.length === 0 ? (
            <div className="p-10 rounded-card bg-surface border border-border text-center text-xs text-text-muted space-y-2">
              <Archive className="w-8 h-8 mx-auto text-text-muted" />
              <div className="font-semibold text-text">
                No compressible large files found above {minSizeMb} MB
              </div>
              <p>
                Everything in this folder is either already compressed or smaller than {minSizeMb} MB.
              </p>
            </div>
          ) : (
            <div className="rounded-card bg-surface border border-border divide-y divide-border/60 overflow-hidden">
              {report.candidates.map((cand) => {
                const isWorking = workingPath === cand.path;
                return (
                  <div
                    key={cand.path}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-surface-raised/30 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-text break-all">
                          {cand.name}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-accent/15 text-accent">
                          {cand.recommended_method === 'sparse_punch'
                            ? 'Sparse Hole-Punch'
                            : cand.recommended_method === 'lossless_png'
                            ? 'Lossless PNG'
                            : 'Zstd (.zst)'}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-surface-raised border border-border text-text-muted">
                          Entropy {cand.entropy_bits_per_byte}/8.0
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-text-muted break-all">
                        {cand.path}
                      </div>
                      <p className="text-[11px] text-text-muted">{cand.explanation}</p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-xs font-bold text-text">
                          {formatBytes(cand.size_bytes)}
                        </div>
                        <div className="text-[11px] font-semibold text-success">
                          Save ~{formatBytes(cand.estimated_savings_bytes)} ({cand.estimated_savings_pct}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => apiRevealPath(cand.path)}
                        aria-label={`Reveal ${cand.name} in file manager`}
                        title="Open in File Manager"
                        className="p-2 rounded-input bg-surface-raised border border-border text-text-muted hover:text-text cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={workingPath !== null}
                        onClick={() => requestCompress(cand)}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-input bg-accent text-accent-contrast text-xs font-semibold shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isWorking ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>{isWorking ? 'Verifying...' : 'Compress'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Compression Journal & 1-Click Restore */}
      {journal.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-text">
            Compression Journal ({journal.length})
          </h2>
          <div className="rounded-card bg-surface border border-border divide-y divide-border/60">
            {journal.map((entry) => {
              const canDecompress =
                entry.operation_type === 'compress_zst_archive' &&
                entry.destination_path?.endsWith('.zst');
              return (
                <div
                  key={entry.id}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-text break-all">
                      {entry.destination_path || entry.source_path}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      Saved {formatBytes(entry.bytes_verified)} • {entry.recovery_note}
                    </div>
                  </div>
                  {canDecompress && entry.destination_path && (
                    <button
                      type="button"
                      disabled={workingPath !== null}
                      onClick={() => handleDecompress(entry.destination_path!)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-input bg-surface-raised border border-border hover:bg-border text-xs font-semibold text-text cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-accent" />
                      <span>Restore Original</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        description={confirmModal.description}
        details={confirmModal.details}
        confirmLabel={confirmModal.confirmLabel}
        onClose={() => setConfirmModal((p) => ({ ...p, isOpen: false }))}
        onConfirm={confirmModal.onConfirm}
      />
    </div>
  );
};
