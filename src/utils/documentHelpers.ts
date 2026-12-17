import { parseMarkdownBlocks, type MarkdownBlock } from './messageParser';
import {
  looksLikeFlashcardDeckJson,
  parseFlashcardsContent,
} from './flashcards';

export type ExportFormat = 'pdf' | 'docx' | 'xlsx' | 'csv' | 'pptx' | 'md';
export type DocumentFormat = 'pdf' | 'docx' | 'xlsx' | 'pptx';

export const MAX_UPLOAD_FILE_BYTES = 100 * 1024 * 1024; // 100 MB (matches cPanel upload_max_bytes)
export const MAX_UPLOAD_LABEL = '100 MB';
export const MAX_DOCUMENT_FILE_BYTES = MAX_UPLOAD_FILE_BYTES;
export const MAX_TEXT_FILE_BYTES = MAX_UPLOAD_FILE_BYTES;
export const MAX_TEXT_PREVIEW_READ_BYTES = 256 * 1024; // Read only leading slice for prompt context
export const MAX_EXTRACTED_TEXT_CHARS = 60_000;

export const CPANEL_ALLOWED_UPLOAD_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'zip',
  'txt',
  'md',
  'json',
  'csv',
  'xml',
  'yaml',
  'yml',
  'log',
  'sql',
  'ts',
  'tsx',
  'js',
  'jsx',
  'py',
  'css',
  'html',
  'htm',
  'svg',
]);

const KNOWN_BINARY_EXTENSIONS = new Set([
  'zip',
  'tar',
  'gz',
  'tgz',
  'bz2',
  'xz',
  'rar',
  '7z',
  'mp3',
  'wav',
  'ogg',
  'flac',
  'm4a',
  'mp4',
  'webm',
  'mov',
  'avi',
  'mkv',
  'bin',
  'dat',
  'exe',
  'dll',
  'so',
  'dylib',
  'wasm',
  'sqlite',
  'db',
]);

export function getFileExtension(filename: string): string {
  const base = (filename || '').trim().split(/[/\\]/).pop() || '';
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === base.length - 1) return '';
  return base.slice(dotIdx + 1).toLowerCase();
}

export function isCpanelUploadableFile(filename: string): boolean {
  const ext = getFileExtension(filename);
  return ext.length > 0 && CPANEL_ALLOWED_UPLOAD_EXTENSIONS.has(ext);
}

export function isKnownBinaryFilename(filename: string, mimeType = ''): boolean {
  const ext = getFileExtension(filename);
  if (KNOWN_BINARY_EXTENSIONS.has(ext)) return true;
  const mime = (mimeType || '').toLowerCase();
  return (
    mime.startsWith('audio/') ||
    mime.startsWith('video/') ||
    mime === 'application/zip' ||
    mime === 'application/x-zip-compressed' ||
    mime === 'application/gzip' ||
    mime === 'application/x-7z-compressed' ||
    mime === 'application/vnd.rar' ||
    mime === 'application/octet-stream'
  );
}

export function looksLikeBinarySample(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  const limit = Math.min(bytes.length, 8192);
  for (let i = 0; i < limit; i += 1) {
    if (bytes[i] === 0) return true;
  }
  return false;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export interface InlineRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

export interface ExtractedTable {
  name: string;
  headers: string[];
  rows: string[][];
}

export interface SlideData {
  title: string;
  subtitle?: string;
  isCover?: boolean;
  bullets: string[];
  paragraphs: string[];
  table?: { headers: string[]; rows: string[][] };
  code?: { language: string; content: string };
}

export function sanitizeFilename(raw: string, fallback = 'nuvra-document'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function isSupportedDocumentFile(
  filename: string,
  mimeType = ''
): DocumentFormat | null {
  const lower = filename.toLowerCase();
  const mime = mimeType.toLowerCase();

  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (
    lower.endsWith('.xlsx') ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    return 'xlsx';
  }
  if (
    lower.endsWith('.pptx') ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    return 'pptx';
  }
  return null;
}

export function truncateExtractedText(
  text: string,
  maxChars = MAX_EXTRACTED_TEXT_CHARS
): { text: string; truncated: boolean } {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  if (normalized.length <= maxChars) {
    return { text: normalized, truncated: false };
  }
  const suffix = `\n\n[... truncated to ${maxChars.toLocaleString('en-US')} characters for prompt size limit ...]`;
  return {
    text: normalized.slice(0, maxChars).trimEnd() + suffix,
    truncated: true,
  };
}

/**
 * Replaces common Unicode punctuation/symbols with WinAnsi-safe equivalents
 * so standard built-in PDF fonts never emit garbled glyph boxes.
 */
export function normalizePdfText(text: string): string {
  const replacements: Array<[RegExp, string]> = [
    [/[\u2018\u2019\u201A]/g, "'"],
    [/[\u201C\u201D\u201E]/g, '"'],
    [/\u2013/g, '-'],
    [/\u2014/g, '--'],
    [/\u2026/g, '...'],
    [/\u2022/g, '*'],
    [/\u00B7/g, '-'],
    [/\u2192/g, '->'],
    [/\u2190/g, '<-'],
    [/\u2194/g, '<->'],
    [/\u2264/g, '<='],
    [/\u2265/g, '>='],
    [/\u2260/g, '!='],
    [/\u00D7/g, 'x'],
    [/\u00F7/g, '/'],
    [/\u0394/g, 'Delta '],
    [/\u00A0/g, ' '],
    [/\u200B/g, ''],
  ];

  let out = text.replace(/\r\n/g, '\n');
  for (const [pattern, replacement] of replacements) {
    out = out.replace(pattern, replacement);
  }
  // Keep printable ASCII + common Latin-1 supplement; drop unrenderable astral symbols (e.g. emojis)
  return out.replace(/[^\x09\x0A\x20-\x7E\xA1-\xFF]/g, '');
}

/**
 * Parses lightweight inline markdown (**bold**, *italic*, `code`, [label](url)) into runs.
 */
export function parseInlineRuns(text: string): InlineRun[] {
  const runs: InlineRun[] = [];
  const tokenRegex =
    /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_|\[([^\]]+)\]\(([^)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      runs.push({ text: token.slice(2, -2), bold: true });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push({ text: token.slice(1, -1), code: true });
    } else if (
      (token.startsWith('*') && token.endsWith('*')) ||
      (token.startsWith('_') && token.endsWith('_'))
    ) {
      runs.push({ text: token.slice(1, -1), italic: true });
    } else if (match[2] !== undefined && match[3] !== undefined) {
      runs.push({ text: `${match[2]} (${match[3]})` });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex) });
  }

  return runs.length > 0 ? runs : [{ text }];
}

export function stripInlineMarkdown(text: string): string {
  return parseInlineRuns(text)
    .map((r) => r.text)
    .join('');
}

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection
 * while keeping standard negative numbers (e.g. -42.5) intact.
 */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  const startsWithFormula =
    /^[=+\t\r@]/.test(str) || (/^-/.test(str) && !/^-\d+(\.\d+)?$/.test(str.trim()));
  if (startsWithFormula) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function rowsToCsv(rows: string[][]): string {
  return rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(',')).join('\r\n');
}

export function parseCsvText(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const input = csv.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function sanitizeSheetName(raw: string, used: Set<string>, index: number): string {
  const base =
    raw
      .replace(/[\\/*?:[\]]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 28) || `Sheet ${index}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 24)} ${suffix}`;
    suffix += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Extracts structured tables from Markdown tables, fenced ```csv blocks,
 * and fenced ```json arrays of flat objects.
 */
export function extractTablesFromMarkdown(
  markdown: string,
  rawLanguage?: string
): ExtractedTable[] {
  const tables: ExtractedTable[] = [];
  const usedNames = new Set<string>();

  if (rawLanguage === 'csv') {
    const parsed = parseCsvText(markdown);
    if (parsed.length > 0) {
      const [headers, ...rows] = parsed;
      tables.push({
        name: sanitizeSheetName('Data', usedNames, 1),
        headers,
        rows,
      });
      return tables;
    }
  }

  if (rawLanguage === 'json') {
    const fromJson = tryJsonToTable(markdown);
    if (fromJson) {
      tables.push({
        name: sanitizeSheetName('Data', usedNames, 1),
        ...fromJson,
      });
      return tables;
    }
  }

  if (
    rawLanguage === 'flashcards' ||
    rawLanguage === 'flashcard' ||
    rawLanguage === 'anki'
  ) {
    const deck = parseFlashcardsContent(markdown);
    if (deck.cards.length > 0) {
      tables.push({
        name: sanitizeSheetName(deck.title || 'Flashcards', usedNames, 1),
        headers: ['Card #', 'Topic / Tag', 'Front (Question)', 'Back (Answer)', 'Hint'],
        rows: deck.cards.map((card, idx) => [
          String(idx + 1),
          card.tag || deck.topic || '',
          card.front,
          card.back,
          card.hint || '',
        ]),
      });
      return tables;
    }
  }

  const blocks = parseMarkdownBlocks(markdown);
  let lastHeading = '';

  for (const block of blocks) {
    if (block.type === 'heading') {
      lastHeading = stripInlineMarkdown(block.text);
      continue;
    }
    if (block.type === 'table' && block.headers.length > 0) {
      tables.push({
        name: sanitizeSheetName(lastHeading || `Table ${tables.length + 1}`, usedNames, tables.length + 1),
        headers: block.headers.map(stripInlineMarkdown),
        rows: block.rows.map((r) => r.map(stripInlineMarkdown)),
      });
      continue;
    }
    if (block.type === 'code' && block.language === 'csv') {
      const parsed = parseCsvText(block.code);
      if (parsed.length > 0) {
        const [headers, ...rows] = parsed;
        tables.push({
          name: sanitizeSheetName(lastHeading || `CSV ${tables.length + 1}`, usedNames, tables.length + 1),
          headers,
          rows,
        });
      }
      continue;
    }
    if (
      block.type === 'code' &&
      (block.language === 'flashcards' ||
        block.language === 'flashcard' ||
        block.language === 'anki' ||
        (block.language === 'json' && looksLikeFlashcardDeckJson(block.code)))
    ) {
      const deck = parseFlashcardsContent(block.code);
      if (deck.cards.length > 0) {
        tables.push({
          name: sanitizeSheetName(deck.title || lastHeading || `Flashcards ${tables.length + 1}`, usedNames, tables.length + 1),
          headers: ['Card #', 'Topic / Tag', 'Front (Question)', 'Back (Answer)', 'Hint'],
          rows: deck.cards.map((card, idx) => [
            String(idx + 1),
            card.tag || deck.topic || '',
            card.front,
            card.back,
            card.hint || '',
          ]),
        });
      }
      continue;
    }
    if (block.type === 'code' && block.language === 'json') {
      const fromJson = tryJsonToTable(block.code);
      if (fromJson) {
        tables.push({
          name: sanitizeSheetName(lastHeading || `JSON ${tables.length + 1}`, usedNames, tables.length + 1),
          ...fromJson,
        });
      }
    }
  }

  return tables;
}

function tryJsonToTable(raw: string): { headers: string[]; rows: string[][] } | null {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    if (!parsed.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
      return null;
    }
    const headerSet = new Set<string>();
    for (const item of parsed as Array<Record<string, unknown>>) {
      for (const key of Object.keys(item)) headerSet.add(key);
    }
    const headers = Array.from(headerSet);
    if (headers.length === 0) return null;
    const rows = (parsed as Array<Record<string, unknown>>).map((item) =>
      headers.map((h) => {
        const v = item[h];
        if (v === null || v === undefined) return '';
        return typeof v === 'object' ? JSON.stringify(v) : String(v);
      })
    );
    return { headers, rows };
  } catch {
    return null;
  }
}

/**
 * Unwraps a top-level ```markdown / ```document / ```slides / ```csv fence if the
 * caller passes an assistant reply that wraps a document inside a single code fence.
 */
export function unwrapDocumentMarkdown(input: string): {
  markdown: string;
  detectedType?: 'csv' | 'slides' | 'document' | 'html' | 'svg' | 'flashcards';
} {
  const trimmed = input.trim();
  const singleFence = trimmed.match(/^```([a-zA-Z0-9_-]+)\n([\s\S]*?)\n```$/);
  if (singleFence) {
    const lang = singleFence[1].toLowerCase();
    const inner = singleFence[2];
    if (lang === 'markdown' || lang === 'md' || lang === 'document') {
      return { markdown: inner, detectedType: 'document' };
    }
    if (lang === 'slides' || lang === 'slide' || lang === 'pptx') {
      return { markdown: inner, detectedType: 'slides' };
    }
    if (lang === 'csv') {
      return { markdown: inner, detectedType: 'csv' };
    }
    if (lang === 'flashcards' || lang === 'flashcard' || lang === 'anki') {
      return { markdown: inner, detectedType: 'flashcards' };
    }
    if (lang === 'html' || lang === 'htm') {
      return { markdown: inner, detectedType: 'html' };
    }
    if (lang === 'svg') {
      return { markdown: inner, detectedType: 'svg' };
    }
  }
  return { markdown: input };
}

/**
 * Splits Markdown into presentation slides using `---` dividers and `#`/`##` headings.
 */
export function splitMarkdownIntoSlides(
  markdown: string,
  fallbackTitle = 'Presentation',
  subtitle = 'Generated with Nuvra Studio'
): SlideData[] {
  const blocks = parseMarkdownBlocks(markdown);
  const slides: SlideData[] = [];

  const createEmpty = (title: string): SlideData => ({
    title,
    bullets: [],
    paragraphs: [],
  });

  let current: SlideData | null = null;
  const hasContent = (s: SlideData) =>
    s.bullets.length > 0 || s.paragraphs.length > 0 || Boolean(s.table) || Boolean(s.code);

  const flush = () => {
    if (current && (current.title || hasContent(current))) {
      slides.push(current);
    }
    current = null;
  };

  for (const block of blocks) {
    if (block.type === 'hr') {
      flush();
      continue;
    }

    if (block.type === 'heading' && (block.level === 1 || block.level === 2)) {
      if (current && hasContent(current)) {
        flush();
      } else if (current && !hasContent(current) && block.level === 1) {
        flush();
      }
      const cleanTitle = stripInlineMarkdown(block.text).replace(/^slide\s+\d+\s*[:.-]\s*/i, '');
      if (!current) {
        current = createEmpty(cleanTitle || fallbackTitle);
      } else {
        current.subtitle = cleanTitle;
      }
      continue;
    }

    if (!current) {
      current = createEmpty(slides.length === 0 ? fallbackTitle : `Slide ${slides.length + 1}`);
    }

    if (block.type === 'heading') {
      current.bullets.push(stripInlineMarkdown(block.text));
    } else if (block.type === 'ul' || block.type === 'ol') {
      for (const item of block.items) {
        current.bullets.push(stripInlineMarkdown(item));
      }
    } else if (block.type === 'paragraph') {
      const clean = stripInlineMarkdown(block.text).replace(/\s+/g, ' ').trim();
      if (clean) current.paragraphs.push(clean);
    } else if (block.type === 'blockquote') {
      const clean = stripInlineMarkdown(block.text).replace(/\s+/g, ' ').trim();
      if (clean) current.paragraphs.push(`"${clean}"`);
    } else if (block.type === 'table' && !current.table) {
      current.table = {
        headers: block.headers.map(stripInlineMarkdown),
        rows: block.rows.map((r) => r.map(stripInlineMarkdown)),
      };
    } else if (block.type === 'code' && !current.code) {
      current.code = {
        language: block.language,
        content: block.code,
      };
    }
  }

  flush();

  if (slides.length === 0) {
    return [
      {
        title: fallbackTitle,
        subtitle,
        isCover: true,
        bullets: [],
        paragraphs: [],
      },
    ];
  }

  // Promote first slide to cover if it only has a title/short subtitle, otherwise prepend a cover slide
  const first = slides[0];
  if (!first.table && !first.code && first.bullets.length === 0 && first.paragraphs.length <= 1) {
    first.isCover = true;
    first.subtitle = first.subtitle || first.paragraphs[0] || subtitle;
    first.paragraphs = [];
    return slides;
  }

  return [
    {
      title: fallbackTitle,
      subtitle,
      isCover: true,
      bullets: [],
      paragraphs: [],
    },
    ...slides,
  ];
}

/**
 * Safely converts an HTML string into lightweight Markdown using DOMParser
 * (never executes embedded scripts). Falls back to tag stripping outside the browser.
 */
export function htmlToPlainMarkdown(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
      .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style, noscript, template').forEach((el) => el.remove());

  const lines: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) lines.push(txt);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    if (/^h[1-4]$/.test(tag)) {
      const level = Number(tag[1]);
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) lines.push(`${'#'.repeat(level)} ${txt}`);
      return;
    }
    if (tag === 'p' || tag === 'blockquote') {
      const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) lines.push(tag === 'blockquote' ? `> ${txt}` : txt);
      return;
    }
    if (tag === 'pre') {
      const code = (el.textContent || '').trimEnd();
      if (code) lines.push(`\`\`\`\n${code}\n\`\`\``);
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
      const block = items
        .map((li, i) => {
          const txt = (li.textContent || '').replace(/\s+/g, ' ').trim();
          return txt ? (tag === 'ol' ? `${i + 1}. ${txt}` : `- ${txt}`) : '';
        })
        .filter(Boolean)
        .join('\n');
      if (block) lines.push(block);
      return;
    }
    if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      const matrix = trs
        .map((tr) =>
          Array.from(tr.querySelectorAll('th, td')).map((c) =>
            (c.textContent || '').replace(/\s+/g, ' ').replace(/\|/g, '/').trim()
          )
        )
        .filter((r) => r.length > 0);
      if (matrix.length > 0) {
        const [head, ...body] = matrix;
        const sep = head.map(() => '---');
        const mdRows = [head, sep, ...body].map((r) => `| ${r.join(' | ')} |`).join('\n');
        lines.push(mdRows);
      }
      return;
    }
    if (tag === 'hr') {
      lines.push('---');
      return;
    }

    for (const child of Array.from(el.childNodes)) {
      walk(child);
    }
  };

  if (doc.body) {
    walk(doc.body);
  }
  return lines.join('\n\n');
}

export function buildMarkdownPreviewBlocks(markdown: string): MarkdownBlock[] {
  return parseMarkdownBlocks(markdown);
}

export function matrixToMarkdownTable(matrix: string[][], maxRows = 500): string {
  if (matrix.length === 0) return '';
  const sliced = matrix.slice(0, maxRows + 1);
  const colCount = Math.max(...sliced.map((r) => r.length), 1);
  const pad = (row: string[]) =>
    Array.from({ length: colCount }, (_, i) =>
      String(row[i] ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\|/g, '/')
        .trim()
    );
  const header = pad(sliced[0]);
  const sep = header.map(() => '---');
  const body = sliced.slice(1).map(pad);
  const lines = [header, sep, ...body].map((r) => `| ${r.join(' | ')} |`);
  if (matrix.length > maxRows + 1) {
    lines.push('', `*(${matrix.length - (maxRows + 1)} additional rows omitted)*`);
  }
  return lines.join('\n');
}
