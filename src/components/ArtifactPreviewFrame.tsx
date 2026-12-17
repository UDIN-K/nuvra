import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Code2,
  Loader2,
  Table2,
} from 'lucide-react';
import type { ArtifactItem } from '../types/chat';
import {
  buildHtmlPreviewDocument,
  buildSvgPreviewDocument,
  extractSvgDimensions,
  type SvgCanvasBg,
} from '../utils/artifactPreview';
import {
  extractTablesFromMarkdown,
  matrixToMarkdownTable,
  parseCsvText,
  splitMarkdownIntoSlides,
} from '../utils/documentHelpers';
import {
  buildJsxPreviewDocument,
  isReactPreviewLanguage,
  prepareCompiledJsxForSandbox,
} from '../utils/jsxPreview';
import { FlashcardDeckPreview } from './FlashcardDeckPreview';

export type PreviewViewport = 'desktop' | 'tablet' | 'mobile';

interface ArtifactPreviewFrameProps {
  artifact: ArtifactItem;
  mode: 'inline' | 'panel';
  theme?: 'light' | 'dark';
  reloadKey?: number;
  svgBg?: SvgCanvasBg;
  svgZoom?: number;
  viewport?: PreviewViewport;
  onRenderedSvg?: (svg: string | null) => void;
  renderMarkdown: (md: string) => React.ReactNode;
}

function pickInlineHtmlHeightClass(heightPx: number): string {
  if (heightPx <= 250) return 'h-[240px]';
  if (heightPx <= 310) return 'h-[300px]';
  if (heightPx <= 370) return 'h-[360px]';
  if (heightPx <= 430) return 'h-[420px]';
  return 'h-[480px]';
}

function pickInlineSvgHeightClass(svgSource: string): string {
  const { width, height } = extractSvgDimensions(svgSource);
  const ratio = width / Math.max(height, 1);
  if (ratio >= 2.2) return 'h-[240px]';
  if (ratio >= 1.35) return 'h-[300px]';
  return 'h-[340px]';
}

export const ArtifactPreviewFrame: React.FC<ArtifactPreviewFrameProps> = ({
  artifact,
  mode,
  theme = 'light',
  reloadKey = 0,
  svgBg,
  svgZoom = 1,
  viewport = 'desktop',
  onRenderedSvg,
  renderMarkdown,
}) => {
  const lang = artifact.language.toLowerCase();
  const isHtml = lang === 'html' || lang === 'htm';
  const isJsx = isReactPreviewLanguage(lang);
  const isSvg = lang === 'svg';
  const isMermaid = lang === 'mermaid';
  const isSlides = lang === 'slides' || lang === 'slide';
  const isFlashcards = lang === 'flashcards';
  const isCsv = lang === 'csv';
  const isJson = lang === 'json';

  if (isHtml) {
    return (
      <HtmlPreview
        artifact={artifact}
        mode={mode}
        reloadKey={reloadKey}
        viewport={viewport}
      />
    );
  }

  if (isJsx) {
    return (
      <JsxPreview
        artifact={artifact}
        mode={mode}
        theme={theme}
        reloadKey={reloadKey}
        viewport={viewport}
      />
    );
  }

  if (isSvg) {
    return (
      <SvgPreview
        title={artifact.title}
        svgSource={artifact.content}
        mode={mode}
        bg={svgBg ?? 'checker'}
        zoom={svgZoom}
        reloadKey={reloadKey}
      />
    );
  }

  if (isMermaid) {
    return (
      <MermaidPreview
        title={artifact.title}
        source={artifact.content}
        mode={mode}
        theme={theme}
        bg={svgBg}
        zoom={svgZoom}
        reloadKey={reloadKey}
        onRenderedSvg={onRenderedSvg}
      />
    );
  }

  if (isSlides) {
    return <SlidesPreview artifact={artifact} mode={mode} />;
  }

  if (isFlashcards) {
    return (
      <FlashcardDeckPreview
        artifact={artifact}
        mode={mode}
        renderMarkdown={renderMarkdown}
      />
    );
  }

  if (isCsv) {
    return (
      <CsvPreview
        content={artifact.content}
        mode={mode}
        renderMarkdown={renderMarkdown}
      />
    );
  }

  if (isJson) {
    return (
      <JsonPreview
        content={artifact.content}
        mode={mode}
        renderMarkdown={renderMarkdown}
      />
    );
  }

  // Document / Markdown editorial sheet
  return (
    <div
      className={
        mode === 'inline'
          ? 'max-h-[380px] overflow-auto bg-[#F9FAFB] p-4 dark:bg-[#111315]'
          : 'min-h-0 flex-1 overflow-auto bg-[#F9FAFB] p-6 dark:bg-[#111315]'
      }
    >
      <div className="mx-auto max-w-2xl rounded-xl border border-zinc-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-[#16181B]">
        {renderMarkdown(artifact.content)}
      </div>
    </div>
  );
};

interface HtmlPreviewProps {
  artifact: ArtifactItem;
  mode: 'inline' | 'panel';
  reloadKey: number;
  viewport: PreviewViewport;
}

const HtmlPreview: React.FC<HtmlPreviewProps> = ({
  artifact,
  mode,
  reloadKey,
  viewport,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const rawId = useId();
  const instanceId = `nuvra-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [inlineHeight, setInlineHeight] = useState(340);

  const srcDoc = useMemo(
    () =>
      buildHtmlPreviewDocument(artifact.content, {
        extraCss: artifact.extraCss,
        extraJs: artifact.extraJs,
        instanceId,
        reportHeight: mode === 'inline',
      }),
    [artifact.content, artifact.extraCss, artifact.extraJs, instanceId, mode]
  );

  useEffect(() => {
    if (mode !== 'inline') return;
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const payload = data as { type?: unknown; id?: unknown; height?: unknown };
      if (payload.id !== instanceId) return;
      if (
        payload.type === 'nuvra-preview-height' &&
        typeof payload.height === 'number' &&
        Number.isFinite(payload.height)
      ) {
        const clamped = Math.min(Math.max(Math.round(payload.height) + 4, 220), 480);
        setInlineHeight(clamped);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [instanceId, mode]);

  // Isolated opaque origin: allow scripts/forms/modals/downloads/pointer-lock, NEVER allow-same-origin
  const sandboxFlags =
    'allow-scripts allow-forms allow-modals allow-downloads allow-pointer-lock';

  if (mode === 'inline') {
    return (
      <div
        className={`w-full overflow-hidden bg-white transition-[height] duration-150 ${pickInlineHtmlHeightClass(
          inlineHeight
        )}`}
      >
        <iframe
          ref={iframeRef}
          key={`${artifact.id}-${reloadKey}`}
          title={artifact.title}
          srcDoc={srcDoc}
          sandbox={sandboxFlags}
          referrerPolicy="no-referrer"
          className="block h-full w-full border-0 bg-white"
        />
      </div>
    );
  }

  if (viewport === 'tablet' || viewport === 'mobile') {
    const widthClass = viewport === 'mobile' ? 'w-[390px]' : 'w-[768px]';
    return (
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-zinc-100 p-4 dark:bg-zinc-900/90">
        <div
          className={`flex h-full min-h-[480px] max-w-full flex-col overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm dark:border-zinc-700 ${widthClass}`}
        >
          <iframe
            ref={iframeRef}
            key={`${artifact.id}-${reloadKey}-${viewport}`}
            title={`${artifact.title} (${viewport})`}
            srcDoc={srcDoc}
            sandbox={sandboxFlags}
            referrerPolicy="no-referrer"
            className="block h-full w-full flex-1 border-0 bg-white"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white">
      <iframe
        ref={iframeRef}
        key={`${artifact.id}-${reloadKey}-desktop`}
        title={artifact.title}
        srcDoc={srcDoc}
        sandbox={sandboxFlags}
        referrerPolicy="no-referrer"
        className="block h-full w-full flex-1 border-0 bg-white"
      />
    </div>
  );
};

interface JsxPreviewProps {
  artifact: ArtifactItem;
  mode: 'inline' | 'panel';
  theme: 'light' | 'dark';
  reloadKey: number;
  viewport: PreviewViewport;
}

const JsxPreview: React.FC<JsxPreviewProps> = ({
  artifact,
  mode,
  theme,
  reloadKey,
  viewport,
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const rawId = useId();
  const instanceId = `nuvra-jsx-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [inlineHeight, setInlineHeight] = useState(340);
  const [srcDoc, setSrcDoc] = useState<string | null>(null);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);

  const isIncomplete = artifact.isComplete === false;

  useEffect(() => {
    if (isIncomplete) {
      setSrcDoc(null);
      setCompileError(null);
      setIsCompiling(false);
      return;
    }

    let cancelled = false;
    setIsCompiling(true);
    setCompileError(null);

    const compile = async () => {
      try {
        const { transform } = await import('sucrase');
        if (cancelled) return;

        const result = transform(artifact.content, {
          transforms: ['typescript', 'jsx'],
          production: true,
          jsxRuntime: 'classic',
          jsxPragma: 'React.createElement',
          jsxFragmentPragma: 'React.Fragment',
          disableESTransforms: true,
          filePath: artifact.language.toLowerCase() === 'tsx' ? 'Component.tsx' : 'Component.jsx',
        });

        const prepared = prepareCompiledJsxForSandbox(result.code);
        if (!prepared.ok) {
          setSrcDoc(null);
          setCompileError(prepared.error);
          return;
        }

        const doc = buildJsxPreviewDocument({
          prepared,
          extraCss: artifact.extraCss,
          instanceId,
          reportHeight: mode === 'inline',
          theme,
        });
        setSrcDoc(doc);
      } catch (err) {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Failed to compile JSX/TSX.';
        setSrcDoc(null);
        setCompileError(message);
      } finally {
        if (!cancelled) setIsCompiling(false);
      }
    };

    const timer = window.setTimeout(() => {
      void compile();
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [artifact.content, artifact.extraCss, artifact.language, instanceId, isIncomplete, mode, theme, reloadKey]);

  useEffect(() => {
    if (mode !== 'inline') return;
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const payload = data as { type?: unknown; id?: unknown; height?: unknown };
      if (payload.id !== instanceId) return;
      if (
        payload.type === 'nuvra-preview-height' &&
        typeof payload.height === 'number' &&
        Number.isFinite(payload.height)
      ) {
        const clamped = Math.min(Math.max(Math.round(payload.height) + 4, 220), 480);
        setInlineHeight(clamped);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [instanceId, mode]);

  // Isolated opaque origin: NEVER include allow-same-origin
  const sandboxFlags =
    'allow-scripts allow-forms allow-modals allow-downloads allow-pointer-lock';

  if (isIncomplete) {
    return (
      <div
        className={`flex items-center justify-center gap-2 bg-zinc-50 px-4 text-xs text-zinc-500 dark:bg-[#111315] dark:text-zinc-400 ${
          mode === 'inline' ? 'h-[180px]' : 'min-h-0 flex-1'
        }`}
      >
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
        <span>Generating React component…</span>
      </div>
    );
  }

  if (compileError) {
    return (
      <div
        role="alert"
        className={`flex items-start gap-2.5 bg-red-50/70 p-4 text-xs text-red-900 dark:bg-red-950/30 dark:text-red-200 ${
          mode === 'inline' ? 'min-h-[140px]' : 'min-h-0 flex-1 overflow-auto'
        }`}
      >
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold">Unable to compile React preview</p>
          <p className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed opacity-90">
            {compileError}
          </p>
          <p className="pt-1 text-[11px] text-red-700/85 dark:text-red-300/80">
            Switch to the Code tab to inspect or copy the component source.
          </p>
        </div>
      </div>
    );
  }

  if (isCompiling || !srcDoc) {
    return (
      <div
        className={`flex items-center justify-center gap-2 bg-white px-4 text-xs text-zinc-500 dark:bg-[#111315] dark:text-zinc-400 ${
          mode === 'inline' ? 'h-[220px]' : 'min-h-0 flex-1'
        }`}
      >
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
        <span>Compiling React component…</span>
      </div>
    );
  }

  if (mode === 'inline') {
    return (
      <div
        className={`w-full overflow-hidden bg-white transition-[height] duration-150 dark:bg-[#111315] ${pickInlineHtmlHeightClass(
          inlineHeight
        )}`}
      >
        <iframe
          ref={iframeRef}
          key={`${artifact.id}-${reloadKey}-${theme}`}
          title={artifact.title}
          srcDoc={srcDoc}
          sandbox={sandboxFlags}
          referrerPolicy="no-referrer"
          className="block h-full w-full border-0 bg-white dark:bg-[#111315]"
        />
      </div>
    );
  }

  if (viewport === 'tablet' || viewport === 'mobile') {
    const widthClass = viewport === 'mobile' ? 'w-[390px]' : 'w-[768px]';
    return (
      <div className="flex min-h-0 flex-1 justify-center overflow-auto bg-zinc-100 p-4 dark:bg-zinc-900/90">
        <div
          className={`flex h-full min-h-[480px] max-w-full flex-col overflow-hidden rounded-xl border border-zinc-300 bg-white shadow-sm dark:border-zinc-700 dark:bg-[#111315] ${widthClass}`}
        >
          <iframe
            ref={iframeRef}
            key={`${artifact.id}-${reloadKey}-${viewport}-${theme}`}
            title={`${artifact.title} (${viewport})`}
            srcDoc={srcDoc}
            sandbox={sandboxFlags}
            referrerPolicy="no-referrer"
            className="block h-full w-full flex-1 border-0 bg-white dark:bg-[#111315]"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-white dark:bg-[#111315]">
      <iframe
        ref={iframeRef}
        key={`${artifact.id}-${reloadKey}-desktop-${theme}`}
        title={artifact.title}
        srcDoc={srcDoc}
        sandbox={sandboxFlags}
        referrerPolicy="no-referrer"
        className="block h-full w-full flex-1 border-0 bg-white dark:bg-[#111315]"
      />
    </div>
  );
};

interface SvgPreviewProps {
  title: string;
  svgSource: string;
  mode: 'inline' | 'panel';
  bg: SvgCanvasBg;
  zoom: number;
  reloadKey: number;
}

const SvgPreview: React.FC<SvgPreviewProps> = ({
  title,
  svgSource,
  mode,
  bg,
  zoom,
  reloadKey,
}) => {
  const srcDoc = useMemo(
    () =>
      buildSvgPreviewDocument(svgSource, {
        bg,
        zoom: mode === 'panel' ? zoom : 1,
        padding: mode === 'inline' ? 16 : 24,
      }),
    [svgSource, bg, zoom, mode]
  );

  // Strict empty sandbox: zero scripts, zero same-origin, zero navigation
  if (mode === 'inline') {
    return (
      <div className={`w-full overflow-hidden ${pickInlineSvgHeightClass(svgSource)}`}>
        <iframe
          key={`svg-${reloadKey}`}
          title={title}
          srcDoc={srcDoc}
          sandbox=""
          referrerPolicy="no-referrer"
          className="block h-full w-full border-0 bg-[#fafafa]"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <iframe
        key={`svg-panel-${reloadKey}`}
        title={title}
        srcDoc={srcDoc}
        sandbox=""
        referrerPolicy="no-referrer"
        className="block h-full w-full flex-1 border-0 bg-[#fafafa]"
      />
    </div>
  );
};

interface MermaidPreviewProps {
  title: string;
  source: string;
  mode: 'inline' | 'panel';
  theme: 'light' | 'dark';
  bg?: SvgCanvasBg;
  zoom: number;
  reloadKey: number;
  onRenderedSvg?: (svg: string | null) => void;
}

let mermaidCounter = 0;

const MermaidPreview: React.FC<MermaidPreviewProps> = ({
  title,
  source,
  mode,
  theme,
  bg,
  zoom,
  reloadKey,
  onRenderedSvg,
}) => {
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const trimmed = source.trim();
    if (!trimmed) {
      setSvg(null);
      setError('Empty Mermaid diagram.');
      setLoading(false);
      onRenderedSvg?.(null);
      return;
    }

    setLoading(true);
    setError(null);

    const renderId = `nuvra_mmd_${++mermaidCounter}_${Date.now()}`;

    import('mermaid')
      .then(async (mod) => {
        if (cancelled) return;
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: theme === 'dark' ? 'dark' : 'default',
          fontFamily: 'Plus Jakarta Sans, system-ui, -apple-system, sans-serif',
        });
        const result = await mermaid.render(renderId, trimmed);
        if (cancelled) return;
        setSvg(result.svg);
        setError(null);
        setLoading(false);
        onRenderedSvg?.(result.svg);
      })
      .catch((err) => {
        if (cancelled) return;
        // Mermaid sometimes leaves a temporary error container inside document.body on parse failure
        document.getElementById(`d${renderId}`)?.remove();
        document.getElementById(renderId)?.remove();
        const message =
          err instanceof Error ? err.message : 'Invalid Mermaid diagram syntax.';
        setSvg(null);
        setError(message);
        setLoading(false);
        onRenderedSvg?.(null);
      });

    return () => {
      cancelled = true;
      document.getElementById(`d${renderId}`)?.remove();
      document.getElementById(renderId)?.remove();
    };
  }, [source, theme, reloadKey, onRenderedSvg]);

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center gap-2 bg-[#F9FAFB] text-xs text-zinc-500 dark:bg-[#111315] dark:text-zinc-400 ${
          mode === 'inline' ? 'h-[220px]' : 'min-h-0 flex-1'
        }`}
      >
        <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
        <span>Rendering diagram…</span>
      </div>
    );
  }

  if (error || !svg) {
    return (
      <div
        className={`flex items-center justify-center bg-[#F9FAFB] p-5 dark:bg-[#111315] ${
          mode === 'inline' ? 'min-h-[160px]' : 'min-h-0 flex-1'
        }`}
      >
        <div className="max-w-md rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>Could not render Mermaid diagram</span>
          </div>
          <p className="mt-1 break-words font-mono text-[11px] opacity-90">{error}</p>
          <p className="mt-1.5 text-[11px] opacity-80">
            Switch to the <strong>Code</strong> tab to inspect or edit the source.
          </p>
        </div>
      </div>
    );
  }

  return (
    <SvgPreview
      title={title}
      svgSource={svg}
      mode={mode}
      bg={bg ?? (theme === 'dark' ? 'dark' : 'light')}
      zoom={zoom}
      reloadKey={reloadKey}
    />
  );
};

interface SlidesPreviewProps {
  artifact: ArtifactItem;
  mode: 'inline' | 'panel';
}

const SlidesPreview: React.FC<SlidesPreviewProps> = ({ artifact, mode }) => {
  const slides = useMemo(
    () =>
      splitMarkdownIntoSlides(
        artifact.content,
        artifact.title || 'Presentation',
        'Generated with Nuvra Studio'
      ),
    [artifact.content, artifact.title]
  );
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [artifact.id]);

  const safeIndex = Math.min(index, Math.max(slides.length - 1, 0));
  const slide = slides[safeIndex];

  useEffect(() => {
    if (mode !== 'panel' || slides.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        setIndex((i) => Math.min(i + 1, slides.length - 1));
      } else if (e.key === 'ArrowLeft') {
        setIndex((i) => Math.max(i - 1, 0));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, slides.length]);

  if (!slide) {
    return (
      <div className="p-6 text-center text-xs text-zinc-500">No slides found.</div>
    );
  }

  return (
    <div
      className={
        mode === 'inline'
          ? 'bg-zinc-100/90 p-4 dark:bg-[#111315]'
          : 'flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-auto bg-zinc-100/90 p-6 dark:bg-[#111315]'
      }
    >
      <div
        className={`mx-auto flex w-full flex-col overflow-hidden rounded-xl border shadow-sm aspect-[16/9] ${
          mode === 'inline' ? 'max-w-xl' : 'max-w-3xl'
        } ${
          slide.isCover
            ? 'border-zinc-800 bg-[#111315] text-zinc-50 justify-center px-8 py-8 sm:px-12'
            : 'border-zinc-200 bg-white text-zinc-900'
        }`}
      >
        {slide.isCover ? (
          <div className="space-y-3">
            <div className="h-1 w-12 rounded-full bg-emerald-500" />
            <h3 className="font-serif text-xl font-semibold leading-tight text-white sm:text-3xl">
              {slide.title}
            </h3>
            {slide.subtitle && (
              <p className="max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                {slide.subtitle}
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="h-1 w-full bg-emerald-600 shrink-0" />
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-auto px-6 py-5 sm:px-8 sm:py-6">
              <div>
                <h3 className="text-base font-semibold tracking-tight text-zinc-900 sm:text-xl">
                  {slide.title}
                </h3>
                {slide.subtitle && (
                  <p className="mt-0.5 text-xs font-medium text-emerald-700">
                    {slide.subtitle}
                  </p>
                )}
              </div>

              {slide.paragraphs.length > 0 && (
                <div className="space-y-1.5 text-xs leading-relaxed text-zinc-700 sm:text-sm">
                  {slide.paragraphs.slice(0, 3).map((p, i) => (
                    <p key={i}>{p}</p>
                  ))}
                </div>
              )}

              {slide.bullets.length > 0 && (
                <ul className="space-y-1.5 text-xs leading-relaxed text-zinc-800 sm:text-sm">
                  {slide.bullets.slice(0, 8).map((b, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600"
                        aria-hidden="true"
                      />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}

              {slide.table && slide.table.headers.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-zinc-200">
                  <table className="w-full border-collapse text-left text-[11px] sm:text-xs">
                    <thead className="bg-emerald-600 text-white">
                      <tr>
                        {slide.table.headers.map((h, i) => (
                          <th key={i} className="px-2.5 py-1.5 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {slide.table.rows.slice(0, 8).map((r, rIdx) => (
                        <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                          {slide.table!.headers.map((_, cIdx) => (
                            <td key={cIdx} className="px-2.5 py-1.5 text-zinc-700">
                              {r[cIdx] ?? ''}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {slide.code && !slide.table && (
                <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-3 font-mono text-[11px] leading-relaxed text-zinc-100">
                  <code>{slide.code.content}</code>
                </pre>
              )}
            </div>
            <div className="flex items-center justify-between px-6 pb-2.5 text-[10px] text-zinc-400 sm:px-8">
              <span>Nuvra Studio</span>
              <span className="font-mono tabular-nums">
                {safeIndex + 1} / {slides.length}
              </span>
            </div>
          </>
        )}
      </div>

      {slides.length > 1 && (
        <div className="mt-3 flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => setIndex((i) => Math.max(i - 1, 0))}
            aria-label="Previous slide"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[68px] text-center font-mono text-xs tabular-nums text-zinc-600 dark:text-zinc-300">
            Slide {safeIndex + 1} / {slides.length}
          </span>
          <button
            type="button"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => setIndex((i) => Math.min(i + 1, slides.length - 1))}
            aria-label="Next slide"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

interface CsvPreviewProps {
  content: string;
  mode: 'inline' | 'panel';
  renderMarkdown: (md: string) => React.ReactNode;
}

const CsvPreview: React.FC<CsvPreviewProps> = ({ content, mode, renderMarkdown }) => {
  const { md, rowCount, colCount } = useMemo(() => {
    const parsed = parseCsvText(content);
    const cols = parsed[0]?.length || 0;
    const rows = Math.max(parsed.length - 1, 0);
    return {
      md: matrixToMarkdownTable(parsed, 200),
      rowCount: rows,
      colCount: cols,
    };
  }, [content]);

  return (
    <div
      className={
        mode === 'inline'
          ? 'max-h-[340px] overflow-auto bg-white p-3.5 dark:bg-[#16181B]'
          : 'min-h-0 flex-1 overflow-auto bg-[#F9FAFB] p-6 dark:bg-[#111315]'
      }
    >
      <div className={mode === 'panel' ? 'mx-auto max-w-4xl space-y-2.5' : 'space-y-2'}>
        <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
          {rowCount} rows · {colCount} columns
          {rowCount > 200 ? ' (showing first 200)' : ''}
        </div>
        <div className={mode === 'panel' ? 'rounded-xl bg-white dark:bg-[#16181B]' : ''}>
          {renderMarkdown(md || content)}
        </div>
      </div>
    </div>
  );
};

interface JsonPreviewProps {
  content: string;
  mode: 'inline' | 'panel';
  renderMarkdown: (md: string) => React.ReactNode;
}

const JsonPreview: React.FC<JsonPreviewProps> = ({ content, mode, renderMarkdown }) => {
  const { pretty, tableMd } = useMemo(() => {
    let formatted = content;
    try {
      formatted = JSON.stringify(JSON.parse(content), null, 2);
    } catch {
      // Keep original text
    }
    const tables = extractTablesFromMarkdown(content, 'json');
    const first = tables[0];
    const md =
      first && first.headers.length > 0 && first.headers.length <= 12
        ? matrixToMarkdownTable([first.headers, ...first.rows], 200)
        : '';
    return { pretty: formatted, tableMd: md };
  }, [content]);

  const [view, setView] = useState<'table' | 'json'>(tableMd ? 'table' : 'json');

  useEffect(() => {
    setView(tableMd ? 'table' : 'json');
  }, [tableMd]);

  return (
    <div
      className={
        mode === 'inline'
          ? 'max-h-[340px] overflow-auto bg-white p-3.5 dark:bg-[#16181B]'
          : 'min-h-0 flex-1 overflow-auto bg-[#F9FAFB] p-6 dark:bg-[#111315]'
      }
    >
      <div className={mode === 'panel' ? 'mx-auto max-w-4xl space-y-2.5' : 'space-y-2'}>
        {tableMd && (
          <div className="inline-flex items-center rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                view === 'table'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Table2 className="h-3 w-3" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setView('json')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
                view === 'json'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>Formatted</span>
            </button>
          </div>
        )}
        {view === 'table' && tableMd ? (
          <div className={mode === 'panel' ? 'rounded-xl bg-white dark:bg-[#16181B]' : ''}>
            {renderMarkdown(tableMd)}
          </div>
        ) : (
          <pre className="overflow-x-auto rounded-xl border border-zinc-200 bg-zinc-950 p-3.5 font-mono text-xs leading-relaxed text-zinc-100 dark:border-zinc-800">
            <code>{pretty}</code>
          </pre>
        )}
      </div>
    </div>
  );
};
