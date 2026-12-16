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
