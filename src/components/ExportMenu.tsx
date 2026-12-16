import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
  Table2,
} from 'lucide-react';
import type { ExportFormat } from '../utils/documentHelpers';
import { exportDocument, type ExportPayload } from '../utils/documentExporter';

interface FormatOption {
  id: ExportFormat;
  label: string;
  ext: string;
  icon: React.FC<{ className?: string }>;
}

const FORMAT_OPTIONS: Record<ExportFormat, FormatOption> = {
  pdf: { id: 'pdf', label: 'PDF Document', ext: '.pdf', icon: FileText },
  docx: { id: 'docx', label: 'Word Document', ext: '.docx', icon: FileText },
  pptx: { id: 'pptx', label: 'PowerPoint', ext: '.pptx', icon: Presentation },
  xlsx: { id: 'xlsx', label: 'Excel Workbook', ext: '.xlsx', icon: FileSpreadsheet },
  csv: { id: 'csv', label: 'CSV Spreadsheet', ext: '.csv', icon: Table2 },
  md: { id: 'md', label: 'Markdown', ext: '.md', icon: FileCode2 },
};

interface ExportMenuProps {
  getPayload: () => ExportPayload;
  formats?: ExportFormat[];
  label?: string;
  hideLabelOnMobile?: boolean;
  align?: 'left' | 'right';
  direction?: 'up' | 'down';
  variant?: 'subtle' | 'header';
  ariaLabel?: string;
}

export const ExportMenu: React.FC<ExportMenuProps> = ({
  getPayload,
  formats = ['pdf', 'docx', 'pptx', 'xlsx', 'csv', 'md'],
  label = 'Export',
  hideLabelOnMobile = false,
  align = 'left',
  direction = 'down',
  variant = 'subtle',
  ariaLabel = 'Export document',
}) => {
  const [open, setOpen] = useState(false);
  const [busyFormat, setBusyFormat] = useState<ExportFormat | null>(null);
  const [doneFormat, setDoneFormat] = useState<ExportFormat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setError(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setError(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleExport = async (format: ExportFormat) => {
    if (busyFormat) return;
    setBusyFormat(format);
    setError(null);
    try {
      await exportDocument(format, getPayload());
      setDoneFormat(format);
      window.setTimeout(() => setDoneFormat(null), 1600);
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}.`);
    } finally {
      setBusyFormat(null);
    }
  };

  const triggerClass =
    variant === 'header'
      ? 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 whitespace-nowrap'
      : 'inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 whitespace-nowrap';

  const menuPosClass = [
    align === 'right' ? 'right-0' : 'left-0',
    direction === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
  ].join(' ');

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setError(null);
        }}
        disabled={Boolean(busyFormat)}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        className={triggerClass}
      >
        {busyFormat ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
        ) : doneFormat ? (
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
        <span className={hideLabelOnMobile ? 'hidden sm:inline' : ''}>
          {busyFormat
            ? `Exporting ${busyFormat.toUpperCase()}…`
            : doneFormat
            ? `Saved .${doneFormat}`
            : label}
        </span>
        {!busyFormat && !doneFormat && <ChevronDown className="h-3 w-3 opacity-60" />}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-40 w-48 rounded-xl border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-800 dark:bg-[#1A1D21] ${menuPosClass}`}
        >
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
            Save as file
          </div>
          {formats.map((fmt) => {
            const opt = FORMAT_OPTIONS[fmt];
            const Icon = opt.icon;
            const isBusy = busyFormat === fmt;
            return (
              <button
                key={fmt}
                type="button"
                role="menuitem"
                disabled={Boolean(busyFormat)}
                onClick={() => void handleExport(fmt)}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-50 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <span className="flex items-center gap-2 min-w-0">
                  {isBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 shrink-0" />
                  ) : (
                    <Icon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                  {opt.ext}
                </span>
              </button>
            );
          })}
          {error && (
            <div className="mt-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
