import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractArtifacts,
  parseMarkdownBlocks,
  parseThinkTags,
  tokenizeInlineMarkdown,
} from './messageParser';

test('parseThinkTags extracts complete reasoning block and answer', () => {
  const input = '<think>Step 1: analyze\nStep 2: verify</think>\n\nFinal concise answer.';
  const res = parseThinkTags(input);
  assert.equal(res.isThinking, false);
  assert.equal(res.reasoning, 'Step 1: analyze\nStep 2: verify');
  assert.equal(res.answer, 'Final concise answer.');
});

test('parseThinkTags handles open streaming <think> tag gracefully', () => {
  const input = '<think>Thinking about Appwrite CORS';
  const res = parseThinkTags(input);
  assert.equal(res.isThinking, true);
  assert.equal(res.reasoning, 'Thinking about Appwrite CORS');
  assert.equal(res.answer, '');
});

test('extractArtifacts identifies previewable HTML and SVG snippets', () => {
  const md = [
    'Here is a widget:',
    '```html',
    '<!doctype html><html><head><title>Timer</title></head><body>Hi</body></html>',
    '```',
    'And a short bash snippet:',
    '```bash',
    'npm run build',
    '```',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_1');
  assert.equal(artifacts.length, 1);
  assert.equal(artifacts[0].title, 'Timer');
  assert.equal(artifacts[0].previewable, true);
  assert.equal(artifacts[0].language, 'html');
  assert.equal(artifacts[0].isComplete, true);
});

test('extractArtifacts detects mislabeled xml/untagged SVG, Mermaid, and spaced/tilde fences', () => {
  const md = [
    '``` xml',
    '<?xml version="1.0"?>',
    '<svg viewBox="0 0 100 100"><title>Logo</title><circle cx="50" cy="50" r="40"/></svg>',
    '```',
    '',
    '~~~mmd',
    'flowchart LR',
    '  A --> B',
    '~~~',
    '',
    '```',
    '<div class="card"><h1>Hello Card</h1></div>',
    '```',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_2');
  assert.equal(artifacts.length, 3);
  assert.equal(artifacts[0].language, 'svg');
  assert.equal(artifacts[0].title, 'Logo');
  assert.equal(artifacts[0].previewable, true);
  assert.equal(artifacts[1].language, 'mermaid');
  assert.equal(artifacts[1].previewable, true);
  assert.equal(artifacts[2].language, 'html');
  assert.equal(artifacts[2].title, 'Hello Card');
  assert.equal(artifacts[2].previewable, true);
});

test('extractArtifacts captures unclosed/truncated fences and standalone unfenced SVG', () => {
  const md = [
    'Here is an inline icon:',
    '<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>',
    '',
    'And a truncated HTML block:',
    '```html',
    '<!doctype html><html><body><div>Streaming',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_3');
  assert.equal(artifacts.length, 2);
  assert.equal(artifacts[0].language, 'svg');
  assert.equal(artifacts[0].isComplete, true);
  assert.equal(artifacts[1].language, 'html');
  assert.equal(artifacts[1].isComplete, false);
  assert.equal(artifacts[1].previewable, true);
});

test('extractArtifacts auto-bundles sibling CSS and DOM JS into HTML without grabbing Node scripts', () => {
  const md = [
    '```html index.html',
    '<link rel="stylesheet" href="style.css">',
    '<div id="app">0</div>',
    '<script src="app.js"></script>',
    '```',
    '```css style.css',
    '#app { color: emerald; }',
    '```',
    '```js app.js',
    'document.getElementById("app").textContent = "1";',
    '```',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_4');
  assert.equal(artifacts.length, 1);
  assert.equal(artifacts[0].title, 'index.html');
  assert.equal(artifacts[0].extraCss?.length, 1);
  assert.equal(artifacts[0].extraJs?.length, 1);
});

test('extractArtifacts supports nested triple backticks inside four-backtick markdown fences and JSON preview', () => {
  const md = [
    '````markdown',
    '# Guide',
    '```bash',
    'echo hi',
    '```',
    '````',
    '',
    '```json',
    '[',
    '  { "name": "Nuvra", "stars": 100 }',
    ']',
    '```',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_5');
  assert.equal(artifacts.length, 2);
  assert.equal(artifacts[0].language, 'markdown');
  assert.ok(artifacts[0].content.includes('echo hi'));
  assert.equal(artifacts[1].language, 'json');
  assert.equal(artifacts[1].previewable, true);
});

test('parseMarkdownBlocks parses headings, tables, lists, and code blocks', () => {
  const md = [
    '## Overview',
    '',
    'First paragraph.',
    '',
    '- Item one',
    '- Item two',
    '',
    '| Col A | Col B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '```ts',
    'const x = 42;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'ul');
  assert.equal(blocks[3].type, 'table');
  assert.equal(blocks[4].type, 'code');
});

test('parseMarkdownBlocks parses $$ and \\[ display math blocks', () => {
  const md = [
    'Before paragraph.',
    '$$',
    '\\int_0^1 x^2 \\, dx = \\frac{1}{3}',
    '$$',
    'Single line:',
    '\\[E = mc^2\\]',
    'After.',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 5);
  assert.equal(blocks[1].type, 'math');
  if (blocks[1].type === 'math') {
    assert.equal(blocks[1].content, '\\int_0^1 x^2 \\, dx = \\frac{1}{3}');
    assert.equal(blocks[1].isComplete, true);
  }
  assert.equal(blocks[3].type, 'math');
  if (blocks[3].type === 'math') {
    assert.equal(blocks[3].content, 'E = mc^2');
  }
});

test('tokenizeInlineMarkdown parses inline math while ignoring currency and inline code', () => {
  const tokens = tokenizeInlineMarkdown(
    'Formula $E = mc^2$, alt \\(a + b\\), code `$not_math$`, escaped \\$50, **bold**, ~~strike~~, *italic*, [link](https://example.com).'
  );

  assert.ok(tokens.some((t) => t.type === 'math' && t.text === 'E = mc^2' && !t.display));
  assert.ok(tokens.some((t) => t.type === 'math' && t.text === 'a + b' && !t.display));
  assert.ok(tokens.some((t) => t.type === 'code' && t.text === '$not_math$'));
  assert.ok(tokens.some((t) => t.type === 'text' && t.text.includes('escaped $50')));
  assert.ok(tokens.some((t) => t.type === 'bold' && t.text === 'bold'));
  assert.ok(tokens.some((t) => t.type === 'strike' && t.text === 'strike'));
  assert.ok(tokens.some((t) => t.type === 'italic' && t.text === 'italic'));
  assert.ok(
    tokens.some((t) => t.type === 'link' && t.label === 'link' && t.href === 'https://example.com')
  );
  assert.equal(tokens.filter((t) => t.type === 'math').length, 2);

  const currencyTokens = tokenizeInlineMarkdown(
    'Costs $10 and $20, range $10-$20, sum ($5+$10), or $100.'
  );
  assert.equal(currencyTokens.some((t) => t.type === 'math'), false);

  const midDisplay = tokenizeInlineMarkdown('Inline $$x^2 + y^2$$ display.');
  assert.ok(midDisplay.some((t) => t.type === 'math' && t.text === 'x^2 + y^2' && t.display));
});

test('extractArtifacts detects previewable React/JSX/TSX components, bundles sibling CSS, and skips tiny fragments', () => {
  const md = [
    '```jsx',
    '<button>Tiny</button>',
    '```',
    '',
    '```css',
    '.pill { color: #10b981; }',
    '```',
    '',
    '```react-ts',
    "import { useState } from 'react';",
    "import './styles.css';",
    'export default function CounterCard() {',
    '  const [count, setCount] = useState(0);',
    '  return <button className="pill" onClick={() => setCount(count + 1)}>{count}</button>;',
    '}',
    '```',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_jsx');
  assert.equal(artifacts.length, 1);
  assert.equal(artifacts[0].language, 'tsx');
  assert.equal(artifacts[0].previewable, true);
  assert.equal(artifacts[0].title, 'CounterCard (TSX)');
  assert.equal(artifacts[0].extraCss?.length, 1);
  assert.ok(artifacts[0].extraCss?.[0].includes('.pill'));
});

test('extractArtifacts detects flashcard decks from flashcards fence or JSON card schema', () => {
  const md = [
    '```flashcards',
    '{"title":"OSI Layers","cards":[{"front":"Layer 7?","back":"Application Layer","hint":"HTTP/DNS"}]}',
    '```',
    '',
    '```json',
    '{"title":"HTTP Status","cards":[{"front":"404","back":"Not Found"},{"front":"200","back":"OK"}]}',
    '```',
  ].join('\n');

  const artifacts = extractArtifacts(md, 'msg_fc');
  assert.equal(artifacts.length, 2);
  assert.equal(artifacts[0].language, 'flashcards');
  assert.equal(artifacts[0].title, 'OSI Layers');
  assert.equal(artifacts[0].previewable, true);
  assert.equal(artifacts[1].language, 'flashcards');
  assert.equal(artifacts[1].title, 'HTTP Status');
  assert.equal(artifacts[1].previewable, true);
});

test('extractArtifacts excludes inline interactive questions blocks so they stay inside chat', () => {
  const md = [
    'Sebelum lanjut, pilih dulu:',
    '```questions',
    '{"title":"Detail","questions":[{"id":"q1","question":"Level?","type":"single","options":["Pemula","Mahir"]}]}',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[1].type, 'code');
  const artifacts = extractArtifacts(md, 'msg_q');
  assert.equal(artifacts.length, 0);
});


