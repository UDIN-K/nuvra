import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHtmlPreviewDocument,
  buildSvgPreviewDocument,
  extractSvgDimensions,
  sanitizeSvgMarkup,
} from './artifactPreview';

test('buildHtmlPreviewDocument wraps fragments and strips relative asset tags when bundling CSS/JS', () => {
  const doc = buildHtmlPreviewDocument(
    '<link rel="stylesheet" href="./style.css"><div id="x">Hi</div><script src="app.js"></script>',
    {
      extraCss: ['#x { color: red; } </style><script>alert(1)</script>'],
      extraJs: ['console.log("ok"); </script>'],
      instanceId: 'test-1',
    }
  );

  assert.ok(doc.startsWith('<!doctype html>'));
  assert.ok(!doc.includes('href="./style.css"'));
  assert.ok(!doc.includes('src="app.js"'));
  assert.ok(doc.includes('<\\/style>'));
  assert.ok(doc.includes('<\\/script>'));
  assert.ok(doc.includes('makeMemStorage'));
});

test('buildHtmlPreviewDocument preserves full HTML documents and keeps https CDN tags', () => {
  const input =
    '<!doctype html><html><head><title>App</title><script src="https://cdn.example.com/lib.js"></script></head><body><h1>OK</h1></body></html>';
  const doc = buildHtmlPreviewDocument(input, {
    extraCss: ['body { margin: 0; }'],
  });
  assert.ok(doc.includes('https://cdn.example.com/lib.js'));
  assert.ok(doc.includes('body { margin: 0; }'));
  assert.ok(doc.includes('nuvra-preview-error'));
});

test('buildHtmlPreviewDocument closes truncated style/script tags safely', () => {
  const doc = buildHtmlPreviewDocument('<style>.a { color: blue;');
  assert.ok(doc.includes('</style>'));
});

test('sanitizeSvgMarkup strips scripts, event handlers, and javascript: links while preserving viewBox', () => {
  const dirty =
    '<?xml version="1.0"?><svg width="400" height="200" onload="alert(1)"><script>alert(2)</script><a href="javascript:alert(3)"><rect onclick="evil()" width="100" height="100" fill="#059669"/></a></svg>';
  const clean = sanitizeSvgMarkup(dirty);
  assert.ok(!clean.includes('<?xml'));
  assert.ok(!clean.includes('<script'));
  assert.ok(!/on(?:load|click)/i.test(clean));
  assert.ok(!/javascript:/i.test(clean));
  assert.ok(clean.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(clean.includes('viewBox="0 0 400 200"'));
  assert.ok(clean.includes('fill="#059669"'));
});

test('sanitizeSvgMarkup closes truncated SVG tags for best-effort preview', () => {
  const clean = sanitizeSvgMarkup('<svg viewBox="0 0 120 60"><circle cx="30" cy="30" r="20"/>');
  assert.ok(clean.endsWith('</svg>'));
});

test('extractSvgDimensions prefers viewBox and falls back to numeric width/height or defaults', () => {
  assert.deepEqual(extractSvgDimensions('<svg viewBox="0 0 760 280" width="100%">'), {
    width: 760,
    height: 280,
  });
  assert.deepEqual(extractSvgDimensions('<svg width="320" height="180">'), {
    width: 320,
    height: 180,
  });
  assert.deepEqual(extractSvgDimensions('<svg width="100%" height="100%">'), {
    width: 640,
    height: 360,
  });
});

test('buildSvgPreviewDocument adds strict CSP, aspect-ratio stage, and canvas background', () => {
  const html = buildSvgPreviewDocument('<svg viewBox="0 0 200 100"><rect width="200" height="100"/></svg>', {
    bg: 'dark',
    zoom: 1.5,
  });
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(html.includes('aspect-ratio:200 / 100'));
  assert.ok(html.includes('background-color:#111315'));
  assert.ok(html.includes('width:300px'));
});
