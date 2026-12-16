import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  extractTablesFromMarkdown,
  htmlToPlainMarkdown,
  isSupportedDocumentFile,
  matrixToMarkdownTable,
  normalizePdfText,
  parseCsvText,
  parseInlineRuns,
  rowsToCsv,
  sanitizeFilename,
  splitMarkdownIntoSlides,
  stripInlineMarkdown,
  truncateExtractedText,
  unwrapDocumentMarkdown,
} from './documentHelpers';

test('isSupportedDocumentFile detects PDF, DOCX, XLSX, and PPTX by extension or MIME', () => {
  assert.equal(isSupportedDocumentFile('report.PDF'), 'pdf');
  assert.equal(isSupportedDocumentFile('blob', 'application/pdf'), 'pdf');
  assert.equal(isSupportedDocumentFile('proposal.docx'), 'docx');
  assert.equal(isSupportedDocumentFile('budget.xlsx'), 'xlsx');
  assert.equal(isSupportedDocumentFile('deck.pptx'), 'pptx');
  assert.equal(isSupportedDocumentFile('notes.md', 'text/markdown'), null);
  assert.equal(isSupportedDocumentFile('photo.png', 'image/png'), null);
});

test('escapeCsvCell and parseCsvText handle quoting, formulas, and negative numbers', () => {
  assert.equal(escapeCsvCell('plain'), 'plain');
  assert.equal(escapeCsvCell('a, "b"\nc'), '"a, ""b""\nc"');
  assert.equal(escapeCsvCell('-42.5'), '-42.5');
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+1234'), "'+1234");
  assert.equal(escapeCsvCell('-cmd'), "'-cmd");

  const csv = rowsToCsv([
    ['Name', 'Amount', 'Note'],
    ['Alpha', '-100', 'Line 1, "ok"'],
  ]);
  assert.deepEqual(parseCsvText(csv), [
    ['Name', 'Amount', 'Note'],
    ['Alpha', '-100', 'Line 1, "ok"'],
  ]);
});

test('normalizePdfText maps common Unicode typography to WinAnsi-safe ASCII', () => {
  assert.equal(
    normalizePdfText('A → B × C — “quote” … ≤ 10 · test'),
    'A -> B x C -- "quote" ... <= 10 - test'
  );
  assert.equal(normalizePdfText('Halo 🚀 dunia'), 'Halo  dunia');
});

test('parseInlineRuns and stripInlineMarkdown parse bold, italic, code, and links', () => {
  const runs = parseInlineRuns('Use **bold**, *italic*, `code`, and [docs](https://example.com).');
  assert.ok(runs.some((r) => r.bold && r.text === 'bold'));
  assert.ok(runs.some((r) => r.italic && r.text === 'italic'));
  assert.ok(runs.some((r) => r.code && r.text === 'code'));
  assert.equal(
    stripInlineMarkdown('**Hi** `world`'),
    'Hi world'
  );
});

test('extractTablesFromMarkdown collects Markdown tables, CSV fences, and JSON arrays', () => {
  const md = [
    '## Revenue',
    '| Q | USD |',
    '| --- | --- |',
    '| Q1 | 100 |',
    '',
    '## Costs',
    '```csv',
    'Item,Cost',
    'Server,20',
    '```',
    '',
    '## Team',
    '```json',
    '[{"name":"Udin","role":"Dev"}]',
    '```',
  ].join('\n');

  const tables = extractTablesFromMarkdown(md);
  assert.equal(tables.length, 3);
  assert.equal(tables[0].name, 'Revenue');
  assert.deepEqual(tables[0].rows, [['Q1', '100']]);
  assert.equal(tables[1].name, 'Costs');
  assert.deepEqual(tables[1].headers, ['Item', 'Cost']);
  assert.equal(tables[2].name, 'Team');
  assert.deepEqual(tables[2].rows, [['Udin', 'Dev']]);
});

test('splitMarkdownIntoSlides creates cover and content slides cleanly', () => {
  const md = [
    '# Launch Deck',
    'Q4 Overview',
    '',
    '---',
    '',
    '## Highlights',
    '- Fast static build',
    '- Client-side exports',
  ].join('\n');

  const slides = splitMarkdownIntoSlides(md);
  assert.equal(slides.length, 2);
  assert.equal(slides[0].isCover, true);
  assert.equal(slides[0].title, 'Launch Deck');
  assert.equal(slides[0].subtitle, 'Q4 Overview');
  assert.equal(slides[1].title, 'Highlights');
  assert.deepEqual(slides[1].bullets, ['Fast static build', 'Client-side exports']);
});

test('unwrapDocumentMarkdown, sanitizeFilename, truncateExtractedText, and matrixToMarkdownTable work cleanly', () => {
  const unwrapped = unwrapDocumentMarkdown('```document\n# Hello\nBody\n```');
  assert.equal(unwrapped.detectedType, 'document');
  assert.equal(unwrapped.markdown, '# Hello\nBody');

  assert.equal(sanitizeFilename('Q1 Proposal: 2026!'), 'q1-proposal-2026');
  assert.equal(sanitizeFilename('   ', 'fallback'), 'fallback');

  const trimmed = truncateExtractedText('abcdefghij', 5);
  assert.equal(trimmed.truncated, true);
  assert.ok(trimmed.text.startsWith('abcde'));

  const tableMd = matrixToMarkdownTable([
    ['Col A', 'Col | B'],
    ['1', '2'],
  ]);
  assert.ok(tableMd.includes('| Col A | Col / B |'));
  assert.ok(htmlToPlainMarkdown('<h1>Hi</h1><script>alert(1)</script><p>Ok</p>').includes('Hi'));
  assert.ok(!htmlToPlainMarkdown('<script>alert(1)</script><p>Ok</p>').includes('alert'));
});
