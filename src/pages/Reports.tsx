import React, { useState } from 'react';
import { apiExportLocalReport } from '../lib/ipc/commands';
import { FileSpreadsheet, FileCode, Printer, Download, Shield, Loader2 } from 'lucide-react';

export const ReportsPage: React.FC = () => {
  const [redactPaths, setRedactPaths] = useState(true);
  const [loadingFmt, setLoadingFmt] = useState<'html' | 'csv' | 'pdf' | null>(null);
  const [preview, setPreview] = useState<{ format: 'html' | 'csv'; content: string } | null>(null);

  const handlePrintPdf = async () => {
    setLoadingFmt('pdf');
    try {
      const html = await apiExportLocalReport('html', redactPaths);
      setPreview({ format: 'html', content: html });
      // Use hidden iframe so Tauri WebView never blocks window.open popups
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc && iframe.contentWindow) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.contentWindow.focus();
        setTimeout(() => {
          iframe.contentWindow?.print();
          setTimeout(() => iframe.remove(), 1000);
        }, 250);
      } else {
        iframe.remove();
      }
    } finally {
      setLoadingFmt(null);
    }
  };

  const handleGenerate = async (format: 'html' | 'csv') => {
    setLoadingFmt(format);
    try {
      const content = await apiExportLocalReport(format, redactPaths);
      setPreview({ format, content });

      const mime = format === 'csv' ? 'text/csv;charset=utf-8;' : 'text/html;charset=utf-8;';
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cleora_report_${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setLoadingFmt(null);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-8 select-none">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-text">Reports Center</h1>
        <p className="text-sm text-text-muted mt-1">
          Generate local storage, drive suitability, and installed software reports in HTML or CSV with optional home path redaction.
        </p>
      </div>

      <div className="p-5 rounded-card bg-surface border border-border flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2.5 text-xs font-medium text-text cursor-pointer">
          <input
            type="checkbox"
            checked={redactPaths}
            onChange={(e) => setRedactPaths(e.target.checked)}
            className="w-4 h-4 accent-accent"
          />
          <Shield className="w-4 h-4 text-success shrink-0" />
          <span>Redact personal home directory paths ([HOME]) in exported reports</span>
        </label>

        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={loadingFmt !== null}
            onClick={() => handleGenerate('html')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-accent text-accent-contrast text-xs font-semibold hover:opacity-90 cursor-pointer"
          >
            {loadingFmt === 'html' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileCode className="w-4 h-4" />
            )}
            <span>Export HTML Report</span>
          </button>

          <button
            type="button"
            disabled={loadingFmt !== null}
            onClick={() => handleGenerate('csv')}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-surface-raised border border-border hover:border-accent text-text text-xs font-semibold cursor-pointer"
          >
            {loadingFmt === 'csv' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-accent" />
            )}
            <span>Export CSV Report</span>
          </button>

          <button
            type="button"
            disabled={loadingFmt !== null}
            onClick={handlePrintPdf}
            className="flex items-center gap-2 px-4 py-2 rounded-card bg-surface-raised border border-border hover:border-accent text-text text-xs font-semibold cursor-pointer"
          >
            {loadingFmt === 'pdf' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4 text-accent" />
            )}
            <span>Print or Save PDF</span>
          </button>
        </div>
      </div>

      {preview && (
        <div className="p-5 rounded-card bg-surface border border-border space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-text flex items-center gap-2">
              <Download className="w-4 h-4 text-success" />
              <span>Generated {preview.format.toUpperCase()} Report Preview</span>
            </span>
            <span className="text-text-muted">{preview.content.length} characters</span>
          </div>
          <pre className="p-4 rounded-input bg-surface-raised border border-border text-[11px] font-mono text-text-muted max-h-96 overflow-auto whitespace-pre-wrap">
            {preview.content.slice(0, 6000)}
          </pre>
        </div>
      )}
    </div>
  );
};

