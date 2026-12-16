/**
 * Pure, zero-dependency helpers for preparing transpiled React/JSX/TSX artifacts
 * and assembling isolated, opaque-origin sandboxed preview documents.
 *
 * `sucrase` itself is lazy-loaded inside `ArtifactPreviewFrame.tsx` so the initial
 * bundle remains lightweight and all preparation logic stays fast to unit-test.
 */

import { buildSandboxRuntimeScript, escapeClosingTag } from './artifactPreview';

const REACT_ESM_URL = 'https://esm.sh/react@19.0.1';
const REACT_DOM_CLIENT_ESM_URL = 'https://esm.sh/react-dom@19.0.1/client';
const REACT_DOM_ESM_URL = 'https://esm.sh/react-dom@19.0.1';
const LUCIDE_ESM_URL = 'https://esm.sh/lucide-react@0.546.0?deps=react@19.0.1';
const TAILWIND_CDN_URL = 'https://cdn.tailwindcss.com';

const SUPPORTED_REACT_MODULES = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'lucide-react',
]);

const PREFERRED_ROOT_NAMES = ['App', 'Component', 'Main', 'Demo', 'Page', 'Preview'];

export interface PreparedJsxResult {
  ok: true;
  preamble: string;
  body: string;
  rootExpression: string;
  usesLucide: boolean;
}

export interface PreparedJsxError {
  ok: false;
  error: string;
  unsupportedImports?: string[];
}

export type PrepareJsxOutcome = PreparedJsxResult | PreparedJsxError;

export interface JsxPreviewDocumentOptions {
  prepared: PreparedJsxResult;
  extraCss?: string[];
  instanceId?: string;
  reportHeight?: boolean;
  theme?: 'light' | 'dark';
}

export function isReactPreviewLanguage(lang: string): boolean {
  const normalized = (lang || '').trim().toLowerCase();
  return normalized === 'jsx' || normalized === 'tsx';
}

/**
 * Returns true when a JSX/TSX snippet looks like a standalone renderable React
 * component rather than a tiny 1–2 line illustrative fragment.
 */
export function isReactComponentArtifact(code: string): boolean {
  const trimmed = (code || '').trim();
  if (!trimmed) return false;

  const nonEmptyLines = trimmed.split('\n').filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length < 3) return false;

  const hasJsx = /<[A-Za-z][A-Za-z0-9.]*(?:\s|\/?>)/.test(trimmed) || /<>[\s\S]*<\/>/.test(trimmed);
  if (!hasJsx) return false;

  const hasComponentShape =
    /\bexport\s+default\b/.test(trimmed) ||
    /\bfunction\s+[A-Z][A-Za-z0-9_]*\s*\(/.test(trimmed) ||
    /\b(?:const|let|var)\s+[A-Z][A-Za-z0-9_]*\s*(?::[^=]+)?=/.test(trimmed) ||
    /\bclass\s+[A-Z][A-Za-z0-9_]*\s+extends\b/.test(trimmed) ||
    /\breturn\s*\(?[\s\n]*</.test(trimmed);

  return hasComponentShape;
}

function escapeScriptBody(code: string): string {
  return escapeClosingTag(code, 'script').replace(/<!--/g, '<\\!--');
}

function isRelativeStylesheetImport(specifier: string): boolean {
  return /^\.{1,2}\//.test(specifier) && /\.(?:css|scss|sass|less)$/i.test(specifier);
}

function moduleVarForSpecifier(specifier: string): string {
  if (specifier === 'react' || specifier === 'react/jsx-runtime') return '__React';
  if (specifier === 'react-dom/client') return '__ReactDOMClient';
  if (specifier === 'react-dom') return '__ReactDOM';
  return '__Lucide';
}

function parseNamedSpecifiers(
  rawList: string
): Array<{ imported: string; local: string }> {
  const items: Array<{ imported: string; local: string }> = [];
  for (const part of rawList.split(',')) {
    const cleaned = part
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/^\s*type\s+/, '')
      .trim();
    if (!cleaned) continue;
    const aliasMatch = cleaned.match(/^([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)$/);
    if (aliasMatch) {
      items.push({ imported: aliasMatch[1], local: aliasMatch[2] });
    } else if (/^[A-Za-z_$][\w$]*$/.test(cleaned)) {
      items.push({ imported: cleaned, local: cleaned });
    }
  }
  return items;
}

function isValidIdentifier(name: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(name);
}

/**
 * Rewrites ES module `import` and `export` statements on code already transpiled
 * by Sucrase (`transforms: ['typescript', 'jsx']`, classic JSX runtime) into
 * sandbox-local bindings supplied by the preview harness.
 */
export function prepareCompiledJsxForSandbox(compiledJs: string): PrepareJsxOutcome {
  const source = (compiledJs || '').replace(/\r\n/g, '\n');
  const preambleLines: string[] = [];
  const declared = new Set<string>(['React']);
  const unsupported = new Set<string>();
  let usesLucide = false;

  const bindIdentifier = (local: string, expr: string) => {
    if (!isValidIdentifier(local) || declared.has(local)) return;
    declared.add(local);
    preambleLines.push(`const ${local} = ${expr};`);
  };

  // 1. Strip & rewrite side-effect imports: `import './styles.css';`
  let body = source.replace(
    /^[ \t]*import\s+['"]([^'"]+)['"]\s*;?[ \t]*$/gm,
    (_match, specifier: string) => {
      if (isRelativeStylesheetImport(specifier)) return '';
      if (SUPPORTED_REACT_MODULES.has(specifier)) {
        if (specifier === 'lucide-react') usesLucide = true;
        return '';
      }
      unsupported.add(specifier);
      return '';
    }
  );

  // 2. Strip & rewrite clause imports (single- or multi-line)
  body = body.replace(
    /^[ \t]*import\s+(type\s+)?([\s\S]*?)\s+from\s+['"]([^'"]+)['"]\s*;?[ \t]*$/gm,
    (_match, isTypeOnly: string | undefined, clauseRaw: string, specifier: string) => {
      if (isTypeOnly) return '';
      if (isRelativeStylesheetImport(specifier)) return '';
      if (!SUPPORTED_REACT_MODULES.has(specifier)) {
        unsupported.add(specifier);
        return '';
      }

      if (specifier === 'lucide-react') usesLucide = true;
      const modVar = moduleVarForSpecifier(specifier);
      const clause = clauseRaw.trim();

      // Namespace import: `import * as Foo from '...'`
      const nsMatch = clause.match(/^\*\s+as\s+([A-Za-z_$][\w$]*)$/);
      if (nsMatch) {
        bindIdentifier(nsMatch[1], modVar);
        return '';
      }

      // Default + named: `import React, { useState, useEffect as eff } from '...'`
      const defaultAndNamed = clause.match(/^([A-Za-z_$][\w$]*)\s*,\s*\{([\s\S]*)\}$/);
      if (defaultAndNamed) {
        bindIdentifier(defaultAndNamed[1], modVar);
        for (const item of parseNamedSpecifiers(defaultAndNamed[2])) {
          bindIdentifier(item.local, `${modVar}.${item.imported}`);
        }
        return '';
      }

      // Default + namespace: `import React, * as R from '...'`
      const defaultAndNs = clause.match(
        /^([A-Za-z_$][\w$]*)\s*,\s*\*\s+as\s+([A-Za-z_$][\w$]*)$/
      );
      if (defaultAndNs) {
        bindIdentifier(defaultAndNs[1], modVar);
        bindIdentifier(defaultAndNs[2], modVar);
        return '';
      }

      // Named only: `import { useState, Check as CheckIcon } from '...'`
      const namedOnly = clause.match(/^\{([\s\S]*)\}$/);
      if (namedOnly) {
        for (const item of parseNamedSpecifiers(namedOnly[1])) {
          bindIdentifier(item.local, `${modVar}.${item.imported}`);
        }
        return '';
      }

      // Default only: `import React from 'react'`
      if (isValidIdentifier(clause)) {
        bindIdentifier(clause, modVar);
        return '';
      }

      return '';
    }
  );

  if (unsupported.size > 0) {
    const list = Array.from(unsupported);
    return {
      ok: false,
      unsupportedImports: list,
      error: `Unsupported import${list.length > 1 ? 's' : ''}: ${list.join(', ')}. Live React preview supports react, react-dom, lucide-react, Tailwind CSS, and relative .css blocks.`,
    };
  }

  // 3. Rewrite exports and locate the root component
  let defaultExportExpr: string | null = null;

  // `export default function Foo(...)`
  body = body.replace(
    /^[ \t]*export\s+default\s+function\s+([A-Za-z_$][\w$]*)\s*\(/m,
    (_m, name: string) => {
      defaultExportExpr = name;
      return `function ${name}(`;
    }
  );

  // `export default class Foo`
  body = body.replace(
    /^[ \t]*export\s+default\s+class\s+([A-Za-z_$][\w$]*)\b/m,
    (_m, name: string) => {
      defaultExportExpr = name;
      return `class ${name}`;
    }
  );

  // `export default function(...)` or `export default <expr>`
  if (!defaultExportExpr) {
    body = body.replace(/^[ \t]*export\s+default\s+/m, () => {
      defaultExportExpr = '__NuvraDefaultExport__';
      return 'const __NuvraDefaultExport__ = ';
    });
  }

  // `export { Foo, Bar as default }`
  body = body.replace(
    /^[ \t]*export\s*\{([\s\S]*?)\}\s*(?:from\s*['"][^'"]+['"])?\s*;?[ \t]*$/gm,
    (_m, inner: string) => {
      for (const item of parseNamedSpecifiers(inner)) {
        if (item.local === 'default' && !defaultExportExpr) {
          defaultExportExpr = item.imported;
        }
      }
      return '';
    }
  );

  // Strip `export` keyword from named declarations
  body = body.replace(
    /^[ \t]*export\s+(?=(?:async\s+)?function\b|class\b|const\b|let\b|var\b)/gm,
    ''
  );

  // 4. Fallback root detection when there is no explicit default export
  let rootExpression: string | null = defaultExportExpr;
  if (!rootExpression) {
    const candidates: string[] = [];
    const declRe =
      /^(?:export\s+)?(?:function|class|const|let|var)\s+([A-Z][A-Za-z0-9_]*)\b/gm;
    let match: RegExpExecArray | null;
    while ((match = declRe.exec(body)) !== null) {
      candidates.push(match[1]);
    }
    const preferred = PREFERRED_ROOT_NAMES.find((name) => candidates.includes(name));
    rootExpression = preferred || (candidates.length > 0 ? candidates[candidates.length - 1] : null);
  }

  if (!rootExpression) {
    return {
      ok: false,
      error:
        'No React component found to render. Define or export a component (for example: export default function App() { ... }).',
    };
  }

  return {
    ok: true,
    preamble: preambleLines.join('\n'),
    body: body.trim(),
    rootExpression,
    usesLucide,
  };
}

/**
 * Builds a complete, standalone HTML document for rendering a prepared React component
 * inside an opaque-origin sandboxed iframe (`sandbox="allow-scripts ..."` — NEVER
 * `allow-same-origin`).
 *
 * Outbound fetch/XHR/WebSocket calls are blocked via `connect-src 'none'`, while
 * React 19, ReactDOM, optional `lucide-react`, and Tailwind Play CDN load from
 * explicit pinned/allowlisted hosts with a clean offline error fallback.
 */
export function buildJsxPreviewDocument(options: JsxPreviewDocumentOptions): string {
  const {
    prepared,
    extraCss = [],
    instanceId = 'jsx-preview',
    reportHeight = false,
    theme = 'light',
  } = options;

  const isDark = theme === 'dark';
  const safeExtraCss = extraCss
    .filter((css) => css && css.trim())
    .map((css) => escapeClosingTag(css, 'style'))
    .join('\n\n');

  const safePreamble = escapeScriptBody(prepared.preamble);
  const safeBody = escapeScriptBody(prepared.body);
  const safeRootExpr = isValidIdentifier(prepared.rootExpression)
    ? prepared.rootExpression
    : 'null';

  const runtimeScript = buildSandboxRuntimeScript(instanceId, reportHeight);
  const csp = [
    "default-src 'none'",
    "script-src 'unsafe-inline' https://esm.sh https://cdn.tailwindcss.com",
    "style-src 'unsafe-inline'",
    'img-src data: blob: https:',
    'font-src data: https:',
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');

  const lucideLoader = prepared.usesLucide
    ? `const rawLucide = await import(${JSON.stringify(LUCIDE_ESM_URL)});
      __Lucide = new Proxy(rawLucide, {
        get(target, prop) {
          if (typeof prop === 'string' && prop in target) return target[prop];
          if (typeof prop === 'string' && /^[A-Z]/.test(prop)) {
            return function FallbackIcon(props) {
              const p = Object.assign({ width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, props || {});
              return __React.createElement('svg', p, __React.createElement('circle', { cx: 12, cy: 12, r: 9 }));
            };
          }
          return undefined;
        }
      });`
    : '__Lucide = Object.create(null);';

  return `<!doctype html>
<html lang="en"${isDark ? ' class="dark"' : ''}>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      min-height: 100%;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: ${isDark ? '#111315' : '#ffffff'};
      color: ${isDark ? '#f4f4f5' : '#18181b'};
      -webkit-font-smoothing: antialiased;
    }
    #__nuvra_boot__ {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 180px;
      padding: 24px;
      font-size: 12px;
      color: ${isDark ? '#a1a1aa' : '#71717a'};
    }
    .nuvra-jsx-error {
      margin: 16px;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid ${isDark ? '#7f1d1d' : '#fecaca'};
      background: ${isDark ? '#2a1215' : '#fef2f2'};
      color: ${isDark ? '#fecaca' : '#991b1b'};
      font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .nuvra-jsx-error-title {
      font-family: ui-sans-serif, system-ui, sans-serif;
      font-weight: 600;
      font-size: 13px;
      margin-bottom: 4px;
    }
${safeExtraCss}
  </style>
  <script src="${TAILWIND_CDN_URL}"></script>
  <script>if (window.tailwind) { window.tailwind.config = { darkMode: 'class' }; }</script>
  ${runtimeScript}
</head>
<body>
  <div id="root"><div id="__nuvra_boot__">Loading React preview…</div></div>
  <script type="module">
    function showFatal(title, detail) {
      const rootEl = document.getElementById('root');
      if (!rootEl) return;
      rootEl.textContent = '';
      const box = document.createElement('div');
      box.className = 'nuvra-jsx-error';
      box.setAttribute('role', 'alert');
      const heading = document.createElement('div');
      heading.className = 'nuvra-jsx-error-title';
      heading.textContent = String(title || 'React preview error');
      const msg = document.createElement('div');
      msg.textContent = String(detail || 'Unexpected error').slice(0, 600);
      box.appendChild(heading);
      box.appendChild(msg);
      rootEl.appendChild(box);
    }

    (async () => {
      let ReactNs, __React, __ReactDOMClient, __ReactDOM, __Lucide;
      try {
        const [rMod, rdcMod, rdMod] = await Promise.all([
          import(${JSON.stringify(REACT_ESM_URL)}),
          import(${JSON.stringify(REACT_DOM_CLIENT_ESM_URL)}),
          import(${JSON.stringify(REACT_DOM_ESM_URL)}),
        ]);
        ReactNs = rMod;
        __React = Object.assign({}, rMod.default || {}, rMod);
        __ReactDOMClient = Object.assign({}, rdcMod.default || {}, rdcMod);
        __ReactDOM = Object.assign({}, rdMod.default || {}, rdMod);
        ${lucideLoader}
      } catch (err) {
        showFatal(
          'Unable to load React preview runtime',
          'Check your internet connection and reload the preview. (' + (err && err.message ? err.message : String(err)) + ')'
        );
        return;
      }

      const React = __React;
      void ReactNs;

      class __NuvraErrorBoundary__ extends React.Component {
        constructor(props) {
          super(props);
          this.state = { error: null };
        }
        static getDerivedStateFromError(error) {
          return { error };
        }
        render() {
          if (this.state.error) {
            const msg = this.state.error && this.state.error.message
              ? this.state.error.message
              : String(this.state.error);
            return React.createElement(
              'div',
              { className: 'nuvra-jsx-error', role: 'alert' },
              React.createElement('div', { className: 'nuvra-jsx-error-title' }, 'Component render error'),
              React.createElement('div', null, msg.slice(0, 600))
            );
          }
          return this.props.children;
        }
      }

      let RootComponent = null;
      try {
        RootComponent = (() => {
${safePreamble}
${safeBody}
return typeof ${safeRootExpr} !== 'undefined' ? ${safeRootExpr} : null;
        })();
      } catch (err) {
        showFatal('Component evaluation error', err && err.message ? err.message : String(err));
        return;
      }

      if (!RootComponent) {
        showFatal('No component exported', 'Export a React component using "export default function App() { ... }".');
        return;
      }

      const mountNode = document.getElementById('root');
      if (!mountNode) return;
      try {
        const element = typeof RootComponent === 'function' || (typeof RootComponent === 'object' && RootComponent.$$typeof)
          ? (React.isValidElement(RootComponent) ? RootComponent : React.createElement(RootComponent))
          : null;
        if (!element) {
          showFatal('Invalid default export', 'Expected a React component function or JSX element.');
          return;
        }
        mountNode.textContent = '';
        const root = __ReactDOMClient.createRoot(mountNode);
        root.render(React.createElement(__NuvraErrorBoundary__, null, element));
      } catch (err) {
        showFatal('Failed to mount component', err && err.message ? err.message : String(err));
      }
    })();
  </script>
</body>
</html>`;
}
