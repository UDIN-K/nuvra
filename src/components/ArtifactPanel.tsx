import React, { useMemo, useState } from 'react';
import { Check, Code2, Copy, Download, Eye, X } from 'lucide-react';
import type { ArtifactItem } from '../types/chat';

interface ArtifactPanelProps {
  artifact: ArtifactItem;
  onClose: () => void;
}

export const ArtifactPanel: React.FC<ArtifactPanelProps> = ({ artifact, onClose }) => {
  const [tab, setTab] = useState<'preview' | 'code'>(
    artifact.previewable ? 'preview' : 'code'
  );
  const [copied, setCopied] = useState(false);

  const srcDoc = useMemo(() => {
    if (artifact.language === 'svg') {
      return `<!doctype html>
<html>
<head><meta charset="utf-8"><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fafafa;padding:24px;box-sizing:border-box}svg{max-width:100%;height:auto}</style></head>
<body>${artifact.content}</body>
</html>`;
    }
    return artifact.content;
  }, [artifact.content, artifact.language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    const extMap: Record<string, string> = {
      html: 'html',
      htm: 'html',
      svg: 'svg',
      typescript: 'ts',
      ts: 'ts',
      tsx: 'tsx',
      javascript: 'js',
      js: 'js',
      python: 'py',
      py: 'py',
      json: 'json',
      css: 'css',
      markdown: 'md',
      md: 'md',
    };
    const ext = extMap[artifact.language] || 'txt';
    const safeName = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName || 'artifact'}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const lines = artifact.content.split('\n');

  return (
    <aside
      aria-label="Artifact viewer"
      className="fixed inset-0 z-30 flex flex-col border-l border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#16181B] lg:static lg:inset-auto lg:h-full lg:w-[46%] lg:min-w-[380px]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {artifact.title}
          </h2>
          <p className="text-[11px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
            {artifact.language} · {lines.length} lines
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {artifact.previewable && (
            <div className="flex items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'preview'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('code')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'code'
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Code</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy artifact code"
            title="Copy code"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download artifact"
            title="Download artifact"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close artifact panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-auto">
        {tab === 'preview' && artifact.previewable ? (
          <iframe
            title={artifact.title}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            className="h-full w-full border-0 bg-white"
          />
        ) : (
          <div className="h-full overflow-auto bg-zinc-950 p-4 font-mono text-[13px] leading-relaxed text-zinc-100">
            <table className="w-full border-collapse">
              <tbody>
                {lines.map((line, idx) => (
                  <tr key={idx}>
                    <td className="w-10 select-none pr-4 text-right tabular-nums text-zinc-600">
                      {idx + 1}
                    </td>
                    <td className="whitespace-pre text-zinc-100">{line || ' '}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </aside>
  );
};
