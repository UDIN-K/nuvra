/**
 * Pure helpers for building isolated, sandboxed HTML and SVG preview documents.
 * Zero heavy dependencies so the initial bundle stays lean and all logic is unit-testable.
 */

export type SvgCanvasBg = 'checker' | 'light' | 'dark';

export interface HtmlPreviewOptions {
  extraCss?: string[];
  extraJs?: string[];
  instanceId?: string;
  reportHeight?: boolean;
}

export interface SvgPreviewOptions {
  bg?: SvgCanvasBg;
  zoom?: number;
  padding?: number;
}

export interface SvgDimensions {
  width: number;
  height: number;
}

export function escapeClosingTag(code: string, tag: 'script' | 'style'): string {
  const re = new RegExp(`</${tag}`, 'gi');
  return code.replace(re, `<\\/${tag}`);
}

function hasUnclosedTag(html: string, tag: 'script' | 'style'): boolean {
  const opens = html.match(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))?.length || 0;
  const closes = html.match(new RegExp(`</${tag}\\s*>`, 'gi'))?.length || 0;
  return opens > closes;
}

/**
 * Removes relative (non-http/https/data/blob) stylesheet `<link>` and `<script src>` tags
 * when sibling CSS/JS blocks are being auto-inlined, preventing broken 404 requests.
 */
function stripRelativeExternalAssetTags(
  html: string,
  stripCss: boolean,
  stripJs: boolean
): string {
  let next = html;
  if (stripCss) {
    next = next.replace(
      /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](?!https?:\/\/|\/\/|data:|blob:)[^"']+["'][^>]*\/?>/gi,
      ''
    );
    next = next.replace(
      /<link\b[^>]*href=["'](?!https?:\/\/|\/\/|data:|blob:)[^"']+["'][^>]*rel=["']stylesheet["'][^>]*\/?>/gi,
      ''
    );
  }
  if (stripJs) {
    next = next.replace(
      /<script\b[^>]*src=["'](?!https?:\/\/|\/\/|data:|blob:)[^"']+["'][^>]*>\s*<\/script>/gi,
      ''
    );
  }
  return next;
}

/**
 * Tiny runtime helper injected inside the opaque-origin sandboxed HTML iframe:
 * 1. Provides an in-memory storage fallback when opaque origin blocks localStorage/sessionStorage.
 * 2. Captures runtime errors and displays a safe text-only banner + notifies the parent frame.
 * 3. Prevents link clicks from wiping the preview frame (still allows #anchor scrolling).
 * 4. Optionally reports content height via ResizeObserver for compact inline chat previews.
 */
export function buildSandboxRuntimeScript(instanceId: string, reportHeight: boolean): string {
  const safeId = JSON.stringify(instanceId || 'preview');
  const shouldReport = reportHeight ? 'true' : 'false';
  return `<script>
(function(){
  var ID = ${safeId};
  var REPORT_HEIGHT = ${shouldReport};
  function makeMemStorage(){
    var m = Object.create(null);
    return {
      getItem: function(k){ return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function(k, v){ m[String(k)] = String(v); },
      removeItem: function(k){ delete m[String(k)]; },
      clear: function(){ m = Object.create(null); },
      key: function(i){ return Object.keys(m)[i] || null; },
      get length(){ return Object.keys(m).length; }
    };
  }
  ['localStorage','sessionStorage'].forEach(function(name){
    try { void window[name].length; } catch (_) {
      try { Object.defineProperty(window, name, { value: makeMemStorage(), configurable: true }); } catch (__) {}
    }
  });
  function showError(msg){
    var text = String(msg || 'Runtime error in preview').slice(0, 400);
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'nuvra-preview-error', id: ID, message: text }, '*');
      }
    } catch (_) {}
    var render = function(){
      if (!document.body) return;
      var bar = document.getElementById('__nuvra_err__');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = '__nuvra_err__';
        bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;background:#18181b;color:#fecaca;border:1px solid #dc2626;border-radius:10px;padding:10px 14px;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;box-shadow:0 10px 24px rgba(0,0,0,.28);word-break:break-word;';
        document.body.appendChild(bar);
      }
      bar.textContent = 'Preview error: ' + text;
    };
    if (document.body) render(); else document.addEventListener('DOMContentLoaded', render, { once: true });
  }
  window.addEventListener('error', function(e){
    if (e && e.message) showError(e.message);
  });
  window.addEventListener('unhandledrejection', function(e){
    var r = e && e.reason;
    showError(r && r.message ? r.message : r);
  });
  document.addEventListener('click', function(e){
    var el = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!el) return;
    var href = (el.getAttribute('href') || '').trim();
    if (!href || href === '#') { e.preventDefault(); return; }
    if (href.charAt(0) === '#') {
      var target = document.getElementById(href.slice(1));
      if (target) { e.preventDefault(); target.scrollIntoView({ behavior: 'smooth' }); }
      return;
    }
    e.preventDefault();
  }, true);
  if (REPORT_HEIGHT) {
    var raf = 0;
    var lastH = 0;
    var postH = function(){
      raf = 0;
      if (!document.body || !document.documentElement) return;
      var h = Math.max(
        document.body.scrollHeight || 0,
        document.documentElement.scrollHeight || 0,
        document.body.offsetHeight || 0
      );
      if (h > 0 && Math.abs(h - lastH) >= 4) {
        lastH = h;
        try {
          if (window.parent && window.parent !== window) {
            window.parent.postMessage({ type: 'nuvra-preview-height', id: ID, height: Math.min(h, 1200) }, '*');
          }
        } catch (_) {}
      }
    };
    var schedule = function(){ if (!raf) raf = requestAnimationFrame(postH); };
    window.addEventListener('load', schedule);
    document.addEventListener('DOMContentLoaded', function(){
      schedule();
      if (typeof ResizeObserver !== 'undefined') {
        try {
          var ro = new ResizeObserver(schedule);
          ro.observe(document.documentElement);
          if (document.body) ro.observe(document.body);
        } catch (_) {}
      }
    });
  }
})();
</script>`;
}

/**
 * Builds a complete HTML5 `srcDoc` for an HTML artifact (full document or partial fragment),
 * optionally inlining sibling CSS/JS blocks and attaching the opaque-sandbox runtime shim.
 */
export function buildHtmlPreviewDocument(
  rawHtml: string,
  options: HtmlPreviewOptions = {}
): string {
  const extraCss = (options.extraCss || []).map((c) => c.trim()).filter(Boolean);
  const extraJs = (options.extraJs || []).map((j) => j.trim()).filter(Boolean);

  let html = (rawHtml || '').replace(/\r\n/g, '\n');

  // If output was truncated mid-<style> or mid-<script>, close the tag so injected markup isn't swallowed
  if (hasUnclosedTag(html, 'style')) {
    html += '\n</style>';
  }
  if (hasUnclosedTag(html, 'script')) {
    html += '\n</script>';
  }

  html = stripRelativeExternalAssetTags(html, extraCss.length > 0, extraJs.length > 0);

  const runtimeScript = buildSandboxRuntimeScript(
    options.instanceId || 'html-preview',
    Boolean(options.reportHeight)
  );
  const injectedCss = extraCss
    .map((css) => `<style data-nuvra-bundled="css">\n${escapeClosingTag(css, 'style')}\n</style>`)
    .join('\n');
  const injectedJs = extraJs
    .map((js) => `<script data-nuvra-bundled="js">\n${escapeClosingTag(js, 'script')}\n</script>`)
    .join('\n');

  const isFullDoc = /^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(html);
  const zeroSpecBaseStyle =
    '<style>:where(html,body){background:#ffffff;color:#18181b;margin:0;}</style>';

  if (!isFullDoc) {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
${runtimeScript}
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #18181b; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.5; -webkit-font-smoothing: antialiased; }
  body { padding: 20px; min-height: 100vh; }
  img, svg { max-width: 100%; }
</style>
${injectedCss}
</head>
<body>
${html}
${injectedJs}
</body>
</html>`;
  }

  let doc = html;
  const hasCharset = /<meta[^>]+charset=/i.test(doc);
  const hasViewport = /<meta[^>]+name=["']viewport["']/i.test(doc);
  const headPrefix = [
    hasCharset ? '' : '<meta charset="utf-8" />',
    hasViewport
      ? ''
      : '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    zeroSpecBaseStyle,
    runtimeScript,
  ]
    .filter(Boolean)
    .join('\n');

  if (/<head[\s>]/i.test(doc)) {
    doc = doc.replace(/<head([^>]*)>/i, `<head$1>\n${headPrefix}`);
  } else if (/<html[\s>]/i.test(doc)) {
    doc = doc.replace(/<html([^>]*)>/i, `<html$1>\n<head>\n${headPrefix}\n</head>`);
  } else {
    doc = `<!doctype html>\n<html><head>\n${headPrefix}\n</head><body>\n${doc}\n</body></html>`;
  }

  if (injectedCss) {
    if (/<\/head>/i.test(doc)) {
      doc = doc.replace(/<\/head>/i, `${injectedCss}\n</head>`);
    } else if (/<body[\s>]/i.test(doc)) {
      doc = doc.replace(/<body([^>]*)>/i, `${injectedCss}\n<body$1>`);
    } else {
      doc += `\n${injectedCss}`;
    }
  }

  if (injectedJs) {
    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${injectedJs}\n</body>`);
    } else {
      doc += `\n${injectedJs}`;
    }
  }

  return doc;
}

/**
 * Strips potentially active scripting constructs from untrusted SVG markup
 * while keeping vector paths, gradients, filters, styles, and animations intact.
 * Always still render inside a `sandbox=""` iframe for defense-in-depth.
 */
function stripSvgDangerousPatterns(svg: string): string {
  return svg
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/<(?:iframe|object|embed|meta|link|base)\b[\s\S]*?(?:<\/(?:iframe|object|embed|meta|link|base)\s*>|\/?>)/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /\s+((?:xlink:)?href|src|action|formaction)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi,
      ''
    );
}

/**
 * Normalizes and sanitizes SVG markup: strips XML/DOCTYPE prologs, removes active scripts,
 * ensures `xmlns` and `viewBox` (when only numeric width/height exist), and closes truncated `<svg>`.
 */
export function sanitizeSvgMarkup(rawSvg: string): string {
  let cleaned = (rawSvg || '')
    .replace(/\r\n/g, '\n')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!doctype[\s\S]*?>/gi, '')
    .trim();

  const startIdx = cleaned.search(/<svg[\s>]/i);
  if (startIdx > 0) {
    cleaned = cleaned.slice(startIdx);
  }
  if (!/^<svg[\s>]/i.test(cleaned)) {
    return '';
  }

  const endMatch = cleaned.match(/<\/svg\s*>/i);
  if (endMatch && typeof endMatch.index === 'number') {
    cleaned = cleaned.slice(0, endMatch.index + endMatch[0].length);
  } else {
    cleaned = `${cleaned}\n</svg>`;
  }

  // Regex sanitization pass works in both Node (tests) and malformed/truncated browser SVGs
  cleaned = stripSvgDangerousPatterns(cleaned);

  // Use DOMParser in browser when available for stricter attribute & tag stripping
  if (typeof DOMParser !== 'undefined' && typeof XMLSerializer !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(cleaned, 'image/svg+xml');
      const hasError = doc.getElementsByTagName('parsererror').length > 0;
      const svgEl = doc.documentElement;
      if (!hasError && svgEl && svgEl.localName?.toLowerCase() === 'svg') {
        const forbidden = new Set([
          'script',
          'iframe',
          'object',
          'embed',
          'meta',
          'link',
          'base',
        ]);
        const all = Array.from(svgEl.querySelectorAll('*'));
        for (const el of all) {
          if (forbidden.has(el.localName.toLowerCase())) {
            el.remove();
            continue;
          }
          for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase();
            const val = attr.value.trim().toLowerCase();
            if (name.startsWith('on')) {
              el.removeAttribute(attr.name);
            } else if (
              (name === 'href' || name === 'xlink:href' || name === 'src') &&
              (val.startsWith('javascript:') ||
                val.startsWith('vbscript:') ||
                val.startsWith('data:text/html'))
            ) {
              el.removeAttribute(attr.name);
            }
          }
        }
        for (const attr of Array.from(svgEl.attributes)) {
          if (attr.name.toLowerCase().startsWith('on')) {
            svgEl.removeAttribute(attr.name);
          }
        }
        if (!svgEl.getAttribute('xmlns')) {
          svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        }
        if (!svgEl.getAttribute('viewBox')) {
          const w = parseFloat(svgEl.getAttribute('width') || '');
          const h = parseFloat(svgEl.getAttribute('height') || '');
          if (
            Number.isFinite(w) &&
            Number.isFinite(h) &&
            w > 0 &&
            h > 0 &&
            !(svgEl.getAttribute('width') || '').includes('%') &&
            !(svgEl.getAttribute('height') || '').includes('%')
          ) {
            svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);
          }
        }
        cleaned = new XMLSerializer().serializeToString(svgEl);
      }
    } catch {
      // Fall back to regex-sanitized markup (still rendered inside sandbox="")
    }
  }

  // Ensure xmlns and viewBox even when regex fallback ran
  if (!/\bxmlns\s*=/i.test(cleaned.slice(0, cleaned.indexOf('>') + 1))) {
    cleaned = cleaned.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  const openTagEnd = cleaned.indexOf('>');
  if (openTagEnd !== -1) {
    const openTag = cleaned.slice(0, openTagEnd + 1);
    if (!/\bviewBox\s*=/i.test(openTag)) {
      const wMatch = openTag.match(/\bwidth\s*=\s*["']\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*["']/i);
      const hMatch = openTag.match(/\bheight\s*=\s*["']\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*["']/i);
      if (wMatch && hMatch) {
        const w = Number(wMatch[1]);
        const h = Number(hMatch[1]);
        if (w > 0 && h > 0) {
          cleaned = cleaned.replace(/<svg\b/i, `<svg viewBox="0 0 ${w} ${h}"`);
        }
      }
    }
  }

  return cleaned;
}

export function extractSvgDimensions(svg: string): SvgDimensions {
  const openTagEnd = svg.indexOf('>');
  const openTag = openTagEnd !== -1 ? svg.slice(0, openTagEnd + 1) : svg;

  const vbMatch = openTag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch?.[1]) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] };
    }
  }

  const wMatch = openTag.match(/\bwidth\s*=\s*["']\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*["']/i);
  const hMatch = openTag.match(/\bheight\s*=\s*["']\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*["']/i);
  if (wMatch && hMatch) {
    const w = Number(wMatch[1]);
    const h = Number(hMatch[1]);
    if (w > 0 && h > 0) {
      return { width: w, height: h };
    }
  }

  return { width: 640, height: 360 };
}

/**
 * Builds a script-free HTML `srcDoc` for displaying an SVG safely inside a `sandbox=""` iframe.
 * Uses CSS Grid + an explicit aspect-ratio wrapper so viewBox-only SVGs never collapse to 0x0.
 */
export function buildSvgPreviewDocument(
  rawSvg: string,
  options: SvgPreviewOptions = {}
): string {
  const bg = options.bg || 'checker';
  const zoom = Math.min(Math.max(options.zoom ?? 1, 0.25), 4);
  const padding = options.padding ?? 20;
  const safeSvg = sanitizeSvgMarkup(rawSvg);

  const bgCss =
    bg === 'dark'
      ? 'background-color:#111315;'
      : bg === 'light'
      ? 'background-color:#fafafa;'
      : 'background-color:#fafafa;background-image:linear-gradient(45deg,#ededf0 25%,transparent 25%),linear-gradient(-45deg,#ededf0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#ededf0 75%),linear-gradient(-45deg,transparent 75%,#ededf0 75%);background-size:16px 16px;background-position:0 0,0 8px,8px -8px,-8px 0;';

  if (!safeSvg) {
    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';" />
<style>html,body{margin:0;height:100%;display:grid;place-items:center;font:13px/1.5 system-ui,sans-serif;color:#71717a;${bgCss}}</style>
</head>
<body><div>Unable to preview SVG markup.</div></body>
</html>`;
  }

  const dims = extractSvgDimensions(safeSvg);
  // Give tiny icon SVGs (e.g. 24x24) a legible default display size while keeping diagrams crisp
  const baseWidth = dims.width <= 96 ? Math.max(dims.width * 3, 128) : dims.width;
  const zoomedWidth = Math.round(baseWidth * zoom);
  const aspectRatio = `${dims.width} / ${dims.height}`;
  const isZoomed = Math.abs(zoom - 1) > 0.01;

  const stageCss = isZoomed
    ? `width:${zoomedWidth}px;max-width:none;aspect-ratio:${aspectRatio};`
    : `width:min(100%, ${baseWidth}px);max-width:100%;aspect-ratio:${aspectRatio};max-height:calc(100vh - ${padding * 2}px);`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body { margin: 0; width: 100%; height: 100%; ${bgCss} }
  body { display: grid; place-items: center; padding: ${padding}px; overflow: auto; }
  .stage { ${stageCss} display: flex; align-items: center; justify-content: center; margin: auto; }
  .stage > svg { display: block; width: 100% !important; height: 100% !important; max-width: 100%; max-height: 100%; }
</style>
</head>
<body>
  <div class="stage">${safeSvg}</div>
</body>
</html>`;
}
