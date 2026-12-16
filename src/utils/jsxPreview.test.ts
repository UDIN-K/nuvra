import assert from 'node:assert/strict';
import test from 'node:test';
import { transform } from 'sucrase';
import {
  buildJsxPreviewDocument,
  isReactComponentArtifact,
  prepareCompiledJsxForSandbox,
} from './jsxPreview';

test('isReactComponentArtifact accepts renderable components and rejects tiny fragments', () => {
  assert.equal(isReactComponentArtifact('<button>Click</button>'), false);
  assert.equal(isReactComponentArtifact('const x = 1;\nconst y = 2;\nconst z = 3;'), false);
  assert.equal(
    isReactComponentArtifact(`export default function Counter() {\n  return <button>Hi</button>;\n}`),
    true
  );
  assert.equal(
    isReactComponentArtifact(`const Card = () => (\n  <div className="p-4">\n    Hello\n  </div>\n);`),
    true
  );
});

test('prepareCompiledJsxForSandbox rewrites supported imports and skips relative CSS', () => {
  const tsx = `
import React, { useState, type FC } from 'react';
import { Check as CheckIcon, Plus } from 'lucide-react';
import './styles.css';

interface Props {
  label?: string;
}

export const Badge: FC<Props> = ({ label = 'OK' }) => <span>{label}</span>;

export default function App() {
  const [n, setN] = useState<number>(0);
  return <button onClick={() => setN(n + 1)}><Plus /><CheckIcon />{n}</button>;
}
`;
  const compiled = transform(tsx, {
    transforms: ['typescript', 'jsx'],
    production: true,
    jsxRuntime: 'classic',
    jsxPragma: 'React.createElement',
    jsxFragmentPragma: 'React.Fragment',
    disableESTransforms: true,
    filePath: 'App.tsx',
  }).code;

  const prepared = prepareCompiledJsxForSandbox(compiled);
  assert.equal(prepared.ok, true);
  if (!prepared.ok) return;

  assert.equal(prepared.usesLucide, true);
  assert.equal(prepared.rootExpression, 'App');
  assert.ok(prepared.preamble.includes('const useState = __React.useState;'));
  assert.ok(prepared.preamble.includes('const CheckIcon = __Lucide.Check;'));
  assert.ok(prepared.preamble.includes('const Plus = __Lucide.Plus;'));
  // React is bound in the enclosing harness scope and must not be re-declared
  assert.equal(prepared.preamble.includes('const React ='), false);
  assert.equal(prepared.body.includes('./styles.css'), false);
  assert.equal(prepared.body.includes('export default'), false);
});

test('prepareCompiledJsxForSandbox supports anonymous default export and fallback root', () => {
  const anon = prepareCompiledJsxForSandbox(
    `export default () => React.createElement('div', null, 'hi');`
  );
  assert.equal(anon.ok, true);
  if (anon.ok) {
    assert.equal(anon.rootExpression, '__NuvraDefaultExport__');
    assert.equal(anon.usesLucide, false);
  }

  const namedOnly = prepareCompiledJsxForSandbox(
    `function Helper() { return null; }\nfunction App() { return React.createElement('div'); }`
  );
  assert.equal(namedOnly.ok, true);
  if (namedOnly.ok) {
    assert.equal(namedOnly.rootExpression, 'App');
  }

  const noComp = prepareCompiledJsxForSandbox(`const value = 123;`);
  assert.equal(noComp.ok, false);
});

test('prepareCompiledJsxForSandbox rejects unsupported third-party imports clearly', () => {
  const res = prepareCompiledJsxForSandbox(
    `import axios from 'axios';\nexport default function App() { return null; }`
  );
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.deepEqual(res.unsupportedImports, ['axios']);
    assert.match(res.error, /axios/);
  }
});

test('buildJsxPreviewDocument enforces strict CSP and escapes closing script/style tags', () => {
  const prepared = prepareCompiledJsxForSandbox(
    `export default function App() { return React.createElement('div', null, '</script><script>alert(1)</script><!--'); }`
  );
  assert.equal(prepared.ok, true);
  if (!prepared.ok) return;

  const doc = buildJsxPreviewDocument({
    prepared,
    extraCss: ['.box { color: red; }</style><script>alert(2)</script>'],
    instanceId: 'test-jsx-1',
    reportHeight: true,
    theme: 'dark',
  });

  assert.ok(doc.includes("connect-src 'none'"));
  assert.ok(doc.includes("default-src 'none'"));
  assert.ok(doc.includes('class="dark"'));
  assert.equal(doc.includes('</script><script>alert(1)'), false);
  assert.equal(doc.includes('</style><script>alert(2)'), false);
  assert.ok(doc.includes('<\\/script'));
  assert.ok(doc.includes('<\\/style'));
  assert.ok(doc.includes('__NuvraErrorBoundary__'));
  assert.equal(doc.includes('lucide-react@'), false);
});
