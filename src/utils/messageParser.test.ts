import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractArtifacts,
  parseMarkdownBlocks,
  parseThinkTags,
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
