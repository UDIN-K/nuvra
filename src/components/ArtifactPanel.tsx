import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Grid2x2,
  ImageDown,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  RotateCw,
  Smartphone,
  Sun,
  Tablet,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ArtifactItem } from '../types/chat';
import type { SvgCanvasBg } from '../utils/artifactPreview';
import { exportSvgToPng } from '../utils/documentExporter';
import type { ExportFormat } from '../utils/documentHelpers';
import { ArtifactPreviewFrame, type PreviewViewport } from './ArtifactPreviewFrame';
import { ExportMenu } from './ExportMenu';
import { HighlightedCode } from './HighlightedCode';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ArtifactPanelProps {
  artifact: ArtifactItem;
  theme?: 'light' | 'dark';
  onClose: () => void;
}

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

export const ArtifactPanel: React.FC<ArtifactPanelProps> = ({
  artifact,
  theme = 'light',
  onClose,
}) => {
  const [tab, setTab] = useState<'preview' | 'code'>(
    artifact.previewable ? 'preview' : 'code'
  );
  const [copied, setCopied] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [svgBg, setSvgBg] = useState<SvgCanvasBg | undefined>(undefined);
  const [svgZoom, setSvgZoom] = useState(1);
  const [renderedMermaidSvg, setRenderedMermaidSvg] = useState<string | null>(null);
  const [isSavingPng, setIsSavingPng] = useState(false);

  const lang = artifact.language.toLowerCase();
  const isHtml = lang === 'html' || lang === 'htm';
  const isJsx = lang === 'jsx' || lang === 'tsx';
  const isWebPreview = isHtml || isJsx;
  const isSvg = lang === 'svg';
  const isMermaid = lang === 'mermaid';
  const isDocLike =
    lang === 'markdown' ||
    lang === 'md' ||
    lang === 'document' ||
    lang === 'slides' ||
    lang === 'slide' ||
    lang === 'csv';
  const hasBundledAssets = Boolean(artifact.extraCss?.length || artifact.extraJs?.length);
  const effectiveSvgBg: SvgCanvasBg = svgBg ?? (isMermaid ? (theme === 'dark' ? 'dark' : 'light') : 'checker');
  const exportableSvg = isSvg ? artifact.content : isMermaid ? renderedMermaidSvg : null;

  useEffect(() => {
    setTab(artifact.previewable ? 'preview' : 'code');
    setSvgZoom(1);
    setSvgBg(undefined);
    setViewport('desktop');
    setRenderedMermaidSvg(null);
  }, [artifact.id, artifact.previewable]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isFullscreen) {
        setIsFullscreen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, onClose]);

  const exportFormats = useMemo<ExportFormat[]>(() => {
    if (lang === 'csv') return ['xlsx', 'csv', 'pdf', 'docx'];
    if (lang === 'flashcards') return ['csv', 'xlsx', 'pdf', 'docx', 'md'];
    if (lang === 'slides' || lang === 'slide') return ['pptx', 'pdf', 'docx', 'md'];
    if (lang === 'svg' || lang === 'mermaid') return ['pdf'];
    if (lang === 'json') return ['xlsx', 'csv', 'pdf', 'md'];
    return ['pdf', 'docx', 'pptx', 'xlsx', 'csv', 'md'];
  }, [lang]);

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
      mermaid: 'mmd',
      mmd: 'mmd',
      typescript: 'ts',
      ts: 'ts',
      tsx: 'tsx',
      javascript: 'js',
      js: 'js',
      jsx: 'jsx',
      python: 'py',
      py: 'py',
      json: 'json',
      csv: 'csv',
      css: 'css',
      markdown: 'md',
      md: 'md',
      document: 'md',
      slides: 'md',
      slide: 'md',
      flashcards: 'json',
    };
    const ext = extMap[lang] || 'txt';
    const safeName = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const mime =
      ext === 'svg'
        ? 'image/svg+xml;charset=utf-8'
        : ext === 'html'
        ? 'text/html;charset=utf-8'
        : 'text/plain;charset=utf-8';
    const blob = new Blob([artifact.content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName || 'artifact'}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleSavePng = async () => {
    if (!exportableSvg || isSavingPng) return;
    setIsSavingPng(true);
    try {
      await exportSvgToPng(exportableSvg, artifact.title);
    } catch {
      // Ignore PNG rasterization failure cleanly
    } finally {
      setIsSavingPng(false);
    }
  };

  const stepZoom = (dir: -1 | 1) => {
    setSvgZoom((current) => {
      const idx = ZOOM_STEPS.findIndex((z) => z >= current - 0.001);
      const baseIdx = idx === -1 ? ZOOM_STEPS.indexOf(1) : idx;
      const nextIdx = Math.min(Math.max(baseIdx + dir, 0), ZOOM_STEPS.length - 1);
      return ZOOM_STEPS[nextIdx];
    });
  };

  const lines = artifact.content.split('\n');
  const showPreviewToolbar = tab === 'preview' && artifact.previewable && (isWebPreview || isSvg || isMermaid);

  return (
    <aside
      aria-label="Artifact viewer"
      className={
        isFullscreen
          ? 'fixed inset-0 z-40 flex h-full w-full flex-col bg-white dark:bg-[#16181B]'
          : 'fixed inset-0 z-30 flex flex-col border-l border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#16181B] lg:static lg:inset-auto lg:h-full lg:w-[48%] lg:min-w-[400px]'
      }
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {artifact.title}
          </h2>
          <p className="truncate text-[11px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
            {lang}
            {hasBundledAssets ? (isJsx ? ' +CSS' : ' +CSS/JS') : ''} · {lines.length} lines
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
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
            title={copied ? 'Tersalin!' : 'Salin isi kode / teks'}
            className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl sm:rounded-lg text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-100 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            {copied ? (
              <Check className="nuvra-pop-in h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
          </button>

          <ExportMenu
            formats={exportFormats}
            align="right"
            variant="header"
            hideLabelOnMobile
            ariaLabel="Export artifact as PDF or Office file"
            getPayload={() => {
              if (isMermaid && renderedMermaidSvg) {
                return {
                  title: artifact.title,
                  subtitle: 'Exported from Nuvra Studio · MERMAID',
                  markdown: renderedMermaidSvg,
                  rawContent: renderedMermaidSvg,
                  rawLanguage: 'svg',
                };
              }
              return {
                title: artifact.title,
                subtitle: `Exported from Nuvra Studio · ${lang.toUpperCase()}`,
                markdown:
                  isDocLike || isHtml || isSvg
                    ? artifact.content
                    : `\`\`\`${lang}\n${artifact.content}\n\`\`\``,
                rawContent: artifact.content,
                rawLanguage: lang,
              };
            }}
          />

          <button
            type="button"
            onClick={handleDownload}
            aria-label="Download raw artifact file"
            title="Unduh file asli"
            className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl sm:rounded-lg text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-100 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <Download className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
            title={isFullscreen ? 'Keluar layar penuh (Esc)' : 'Tampilkan layar penuh'}
            className="hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-100 hover:text-zinc-900 active:scale-95 sm:inline-flex dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close artifact panel"
            title="Tutup panel pratinjau (Esc)"
            className="inline-flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4.5 w-4.5 sm:h-4 sm:w-4" />
          </button>
        </div>
      </div>

      {/* Slim Preview Controls Toolbar */}
      {showPreviewToolbar && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 bg-zinc-50 px-3.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-[#121417]">
          {isWebPreview ? (
            <>
              <div className="flex items-center gap-0.5 rounded-lg bg-zinc-200/70 p-0.5 dark:bg-zinc-800">
                {(
                  [
                    { id: 'desktop', label: 'Desktop width', icon: Monitor },
                    { id: 'tablet', label: 'Tablet width (768px)', icon: Tablet },
                    { id: 'mobile', label: 'Mobile width (390px)', icon: Smartphone },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setViewport(item.id)}
                      aria-label={item.label}
                      title={item.label}
                      className={`inline-flex h-6 w-7 items-center justify-center rounded-md transition-colors ${
                        viewport === item.id
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-white'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                {hasBundledAssets && (
                  <span className="hidden text-[11px] text-emerald-700 sm:inline dark:text-emerald-400">
                    Auto-bundled sibling CSS/JS
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                >
                  <RotateCw className="h-3 w-3" />
                  <span>Reload</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-0.5 rounded-lg bg-zinc-200/70 p-0.5 dark:bg-zinc-800">
                {(
                  [
                    { id: 'checker', label: 'Transparency grid', icon: Grid2x2 },
                    { id: 'light', label: 'Light background', icon: Sun },
                    { id: 'dark', label: 'Dark background', icon: Moon },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSvgBg(item.id)}
                      aria-label={item.label}
                      title={item.label}
                      className={`inline-flex h-6 w-7 items-center justify-center rounded-md transition-colors ${
                        effectiveSvgBg === item.id
                          ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-white'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepZoom(-1)}
                  disabled={svgZoom <= ZOOM_STEPS[0]}
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSvgZoom(1)}
                  title="Reset zoom to fit"
                  className="min-w-[44px] rounded-md px-1.5 py-0.5 text-center font-mono text-[11px] tabular-nums text-zinc-700 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {Math.round(svgZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => stepZoom(1)}
                  disabled={svgZoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-200/70 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>

                {exportableSvg && (
                  <button
                    type="button"
                    onClick={() => void handleSavePng()}
                    disabled={isSavingPng}
                    title="Download as PNG image"
                    className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-emerald-700 transition-colors hover:bg-emerald-600/10 disabled:opacity-50 dark:text-emerald-400 dark:hover:bg-emerald-500/15"
                  >
                    {isSavingPng ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ImageDown className="h-3 w-3" />
                    )}
                    <span>PNG</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Truncation notice when model ran out of tokens before closing the fence */}
      {artifact.isComplete === false && (
        <div className="flex shrink-0 items-center gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Output ended before closing — showing best-effort preview. Increase Max Tokens or retry for the complete file.
          </span>
        </div>
      )}

      {/* Body (flex-col + min-h-0 guarantees iframe fills 100% of remaining height) */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {tab === 'preview' && artifact.previewable ? (
          <ArtifactPreviewFrame
            artifact={artifact}
            mode="panel"
            theme={theme}
            reloadKey={reloadKey}
            svgBg={effectiveSvgBg}
            svgZoom={svgZoom}
            viewport={viewport}
            onRenderedSvg={isMermaid ? setRenderedMermaidSvg : undefined}
            renderMarkdown={(md) => (
              <MarkdownRenderer content={md} disableInlineArtifacts theme={theme} />
            )}
          />
        ) : (
          <div className="min-h-0 flex-1 overflow-auto bg-zinc-950 p-4 font-mono text-[13px] leading-relaxed text-zinc-100">
            <HighlightedCode code={artifact.content} language={lang} showLineNumbers />
          </div>
        )}
      </div>
    </aside>
  );
};
