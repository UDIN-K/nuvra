import React, { useEffect, useMemo, useState } from 'react';

interface HastNode {
  type: string;
  value?: string;
  properties?: {
    className?: unknown;
  };
  children?: HastNode[];
}

interface LowlightLike {
  registered: (language: string) => boolean;
  highlight: (language: string, value: string) => HastNode;
}

interface FlatSpan {
  text: string;
  className: string;
}

const MAX_HIGHLIGHT_CHARS = 60_000;

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  javascript: 'javascript',
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'typescript',
  typescript: 'typescript',
  py: 'python',
  python: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  bash: 'bash',
  html: 'xml',
  htm: 'xml',
  xhtml: 'xml',
  svg: 'xml',
  xml: 'xml',
  css: 'css',
  scss: 'scss',
  less: 'less',
  json: 'json',
  jsonc: 'json',
  yml: 'yaml',
  yaml: 'yaml',
  md: 'markdown',
  markdown: 'markdown',
  document: 'markdown',
  slides: 'markdown',
  slide: 'markdown',
  sql: 'sql',
  mysql: 'sql',
  postgresql: 'sql',
  postgres: 'sql',
  php: 'php',
  go: 'go',
  golang: 'go',
  rs: 'rust',
  rust: 'rust',
  rb: 'ruby',
  ruby: 'ruby',
  java: 'java',
  kt: 'kotlin',
  kotlin: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  csharp: 'csharp',
  diff: 'diff',
  patch: 'diff',
  graphql: 'graphql',
  gql: 'graphql',
  ini: 'ini',
  toml: 'ini',
  makefile: 'makefile',
  mk: 'makefile',
  dockerfile: 'dockerfile',
  docker: 'dockerfile',
  r: 'r',
  lua: 'lua',
  perl: 'perl',
  wasm: 'wasm',
};

const HLJS_TOKEN_CLASSES: Record<string, string> = {
  'hljs-comment': 'text-zinc-500 italic',
  'hljs-quote': 'text-zinc-500 italic',
  'hljs-doctag': 'text-violet-300',
  'hljs-keyword': 'text-violet-300',
  'hljs-formula': 'text-violet-300',
  'hljs-selector-tag': 'text-rose-300',
  'hljs-name': 'text-sky-300',
  'hljs-deletion': 'text-rose-300',
  'hljs-section': 'text-sky-300 font-medium',
  'hljs-subst': 'text-zinc-200',
  'hljs-literal': 'text-amber-300',
  'hljs-number': 'text-amber-300',
  'hljs-symbol': 'text-amber-300',
  'hljs-bullet': 'text-amber-300',
  'hljs-string': 'text-emerald-300',
  'hljs-regexp': 'text-emerald-300',
  'hljs-addition': 'text-emerald-300',
  'hljs-attribute': 'text-emerald-300',
  'hljs-template-tag': 'text-emerald-300',
  'hljs-meta': 'text-amber-200',
  'hljs-attr': 'text-teal-200',
  'hljs-property': 'text-teal-200',
  'hljs-variable': 'text-rose-200',
  'hljs-template-variable': 'text-rose-200',
  'hljs-type': 'text-cyan-300',
  'hljs-built_in': 'text-cyan-300',
  'hljs-class': 'text-cyan-300',
  'hljs-selector-class': 'text-amber-200',
  'hljs-selector-attr': 'text-amber-200',
  'hljs-selector-pseudo': 'text-violet-300',
  'hljs-selector-id': 'text-sky-300',
  'hljs-title': 'text-sky-300',
  'hljs-params': 'text-zinc-200',
  'hljs-link': 'text-emerald-300 underline',
  'hljs-operator': 'text-zinc-400',
  'hljs-punctuation': 'text-zinc-400',
  'hljs-emphasis': 'italic',
  'hljs-strong': 'font-semibold',
};

let cachedLowlight: LowlightLike | null = null;
let lowlightPromise: Promise<LowlightLike> | null = null;

function loadLowlight(): Promise<LowlightLike> {
  if (cachedLowlight) return Promise.resolve(cachedLowlight);
  if (!lowlightPromise) {
    lowlightPromise = import('lowlight').then(({ common, createLowlight }) => {
      const instance = createLowlight(common) as unknown as LowlightLike;
      cachedLowlight = instance;
      return instance;
    });
  }
  return lowlightPromise;
}

function resolveHighlightLanguage(raw?: string): string | null {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/^language-/, '')
    .split(/[\s:]/)[0];
  if (
    !cleaned ||
    cleaned === 'text' ||
    cleaned === 'txt' ||
    cleaned === 'plaintext' ||
    cleaned === 'csv' ||
    cleaned === 'mermaid' ||
    cleaned === 'mmd'
  ) {
    return null;
  }
  return LANGUAGE_ALIASES[cleaned] || cleaned;
}

function mapClassNames(raw: unknown): string {
  if (!Array.isArray(raw)) return '';
  const mapped: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const hit = HLJS_TOKEN_CLASSES[item];
    if (hit) mapped.push(hit);
  }
  return mapped.join(' ');
}

function flattenHast(node: HastNode, inheritedClass: string, out: FlatSpan[]): void {
  if (node.type === 'text') {
    if (node.value) {
      out.push({ text: node.value, className: inheritedClass });
    }
    return;
  }
  const ownClass = mapClassNames(node.properties?.className);
  const nextClass = ownClass || inheritedClass;
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      flattenHast(child, nextClass, out);
    }
  }
}

function splitSpansByLine(spans: FlatSpan[]): FlatSpan[][] {
  const lines: FlatSpan[][] = [[]];
  for (const span of spans) {
    if (!span.text.includes('\n')) {
      if (span.text) lines[lines.length - 1].push(span);
      continue;
    }
    const parts = span.text.split('\n');
    for (let i = 0; i < parts.length; i += 1) {
      if (i > 0) lines.push([]);
      if (parts[i]) {
        lines[lines.length - 1].push({ text: parts[i], className: span.className });
      }
    }
  }
  return lines;
}

interface HighlightedCodeProps {
  code: string;
  language?: string;
  isStreaming?: boolean;
  showLineNumbers?: boolean;
}

export const HighlightedCode: React.FC<HighlightedCodeProps> = ({
  code,
  language,
  isStreaming = false,
  showLineNumbers = false,
}) => {
  const resolvedLang = resolveHighlightLanguage(language);
  const shouldHighlight =
    Boolean(resolvedLang) && !isStreaming && code.length > 0 && code.length <= MAX_HIGHLIGHT_CHARS;

  const [engine, setEngine] = useState<LowlightLike | null>(() => cachedLowlight);

  useEffect(() => {
    if (!shouldHighlight || engine) return;
    let active = true;
    loadLowlight()
      .then((instance) => {
        if (active) setEngine(instance);
      })
      .catch(() => {
        // Keep plain monospace fallback on chunk load error
      });
    return () => {
      active = false;
    };
  }, [shouldHighlight, engine]);

  const flatSpans = useMemo<FlatSpan[] | null>(() => {
    if (!shouldHighlight || !engine || !resolvedLang) return null;
    if (!engine.registered(resolvedLang)) return null;
    try {
      const tree = engine.highlight(resolvedLang, code);
      const out: FlatSpan[] = [];
      flattenHast(tree, '', out);
      return out;
    } catch {
      return null;
    }
  }, [shouldHighlight, engine, resolvedLang, code]);

  if (showLineNumbers) {
    if (!flatSpans) {
      const plainLines = code.split('\n');
      return (
        <table className="w-full border-collapse">
          <tbody>
            {plainLines.map((line, idx) => (
              <tr key={idx}>
                <td className="w-10 select-none pr-4 text-right align-top tabular-nums text-zinc-600">
                  {idx + 1}
                </td>
                <td className="whitespace-pre text-zinc-100">{line || ' '}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    const tokenLines = splitSpansByLine(flatSpans);
    return (
      <table className="w-full border-collapse">
        <tbody>
          {tokenLines.map((lineSpans, idx) => (
            <tr key={idx}>
              <td className="w-10 select-none pr-4 text-right align-top tabular-nums text-zinc-600">
                {idx + 1}
              </td>
              <td className="whitespace-pre text-zinc-100">
                {lineSpans.length === 0
                  ? ' '
                  : lineSpans.map((span, sIdx) =>
                      span.className ? (
                        <span key={sIdx} className={span.className}>
                          {span.text}
                        </span>
                      ) : (
                        <React.Fragment key={sIdx}>{span.text}</React.Fragment>
                      )
                    )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (!flatSpans) {
    return <code>{code}</code>;
  }

  return (
    <code>
      {flatSpans.map((span, idx) =>
        span.className ? (
          <span key={idx} className={span.className}>
            {span.text}
          </span>
        ) : (
          <React.Fragment key={idx}>{span.text}</React.Fragment>
        )
      )}
    </code>
  );
};
