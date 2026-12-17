import test from 'node:test';
import assert from 'node:assert/strict';
import {
  escapeCsvCell,
  extractTablesFromMarkdown,
  formatFileSize,
  getFileExtension,
  htmlToPlainMarkdown,
  isCpanelUploadableFile,
  isKnownBinaryFilename,
  isSupportedDocumentFile,
  looksLikeBinarySample,
  matrixToMarkdownTable,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_TEXT_FILE_BYTES,
  MAX_UPLOAD_FILE_BYTES,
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

test('upload limits are raised to 100 MB and upload helpers classify files safely', () => {
  const expected = 100 * 1024 * 1024;
  assert.equal(MAX_UPLOAD_FILE_BYTES, expected);
  assert.equal(MAX_TEXT_FILE_BYTES, expected);
  assert.equal(MAX_DOCUMENT_FILE_BYTES, expected);

  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(600 * 1024), '600 KB');
  assert.equal(formatFileSize(1.5 * 1024 * 1024), '1.5 MB');
  assert.equal(formatFileSize(expected), '100 MB');

  assert.equal(getFileExtension('archive.tar.gz'), 'gz');
  assert.equal(getFileExtension('REPORT.PDF'), 'pdf');
  assert.equal(getFileExtension('.htaccess'), '');
  assert.equal(getFileExtension('Makefile'), '');
  assert.equal(getFileExtension('folder/sub/app.tsx'), 'tsx');

  for (const okName of ['doc.pdf', 'spec.docx', 'bundle.zip', 'App.tsx', 'notes.txt', 'data.log']) {
    assert.equal(isCpanelUploadableFile(okName), true, `expected ${okName} to be allowed`);
  }
  for (const badName of ['shell.php', 'evil.phtml', 'phar.phar', 'run.exe', 'install.sh', '.htaccess', 'README']) {
    assert.equal(isCpanelUploadableFile(badName), false, `expected ${badName} to be blocked`);
  }

  assert.equal(isKnownBinaryFilename('bundle.zip'), true);
  assert.equal(isKnownBinaryFilename('clip.mp4', 'video/mp4'), true);
  assert.equal(isKnownBinaryFilename('blob', 'application/octet-stream'), true);
  assert.equal(isKnownBinaryFilename('server.log', 'text/plain'), false);

  const textBuf = new TextEncoder().encode('hello world\nline 2').buffer;
  const binBuf = new Uint8Array([0x50, 0x4b, 0x03, 0x00, 0x14]).buffer;
  assert.equal(looksLikeBinarySample(textBuf), false);
  assert.equal(looksLikeBinarySample(binBuf), true);
});
