import type { ArtifactItem } from '../types/chat';
import {
  extractFlashcardDeckTitle,
  looksLikeFlashcardDeckJson,
} from './flashcards';
import { isReactComponentArtifact, isReactPreviewLanguage } from './jsxPreview';
import { looksLikeQuestionPromptJson } from './questionPrompt';

export interface ParsedThinkResult {
  reasoning: string;
  answer: string;
  isThinking: boolean;
}

/**
 * Extracts <think>...</think> blocks emitted by reasoning models like DeepSeek R1.
 * Handles incomplete streaming <think> blocks gracefully.
 */
export function parseThinkTags(rawText: string): ParsedThinkResult {
  const openTag = '<think>';
  const closeTag = '</think>';
  const openIdx = rawText.indexOf(openTag);

  if (openIdx === -1) {
    return { reasoning: '', answer: rawText, isThinking: false };
  }

  const closeIdx = rawText.indexOf(closeTag, openIdx + openTag.length);
  if (closeIdx === -1) {
    const reasoning = rawText.slice(openIdx + openTag.length).trimStart();
    const before = rawText.slice(0, openIdx).trim();
    return {
      reasoning,
      answer: before,
      isThinking: true,
    };
  }

  const reasoning = rawText.slice(openIdx + openTag.length, closeIdx).trim();
  const before = rawText.slice(0, openIdx).trim();
  const after = rawText.slice(closeIdx + closeTag.length).trimStart();
  const answer = [before, after].filter(Boolean).join('\n\n');

  return {
    reasoning,
    answer,
    isThinking: false,
  };
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | {
      type: 'code';
      language: string;
      code: string;
      meta?: string;
      isComplete?: boolean;
      artifactIndex?: number;
    }
  | { type: 'math'; content: string; isComplete?: boolean }
  | { type: 'blockquote'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

export const VISUAL_PREVIEW_LANGUAGES = new Set(['html', 'svg', 'mermaid', 'jsx', 'tsx']);

const PREVIEWABLE_LANGUAGES = new Set([
  'html',
  'htm',
  'svg',
  'mermaid',
  'markdown',
  'md',
  'document',
  'slides',
  'slide',
  'csv',
  'flashcards',
]);

function looksLikeSvg(code: string): boolean {
  return /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!doctype\s+svg[^>]*>\s*)?<svg[\s>]/i.test(code);
}

function looksLikeHtml(code: string): boolean {
  const trimmed = code.trim();
  if (!trimmed) return false;
  if (/^(?:<!doctype\s+html\b|<html[\s>])/i.test(trimmed)) return true;
  if (
    /^<(?:div|section|main|article|header|footer|nav|form|table|canvas|style|button|aside|figure|dialog|details|ul|ol|h[1-6]|p)\b/i.test(
      trimmed
    ) &&
    /<\/(?:div|section|main|article|header|footer|nav|form|table|canvas|style|button|aside|figure|dialog|details|ul|ol|h[1-6]|p|body|html)>/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

function looksLikeMermaid(code: string): boolean {
  return /^\s*(?:%%[^\n]*\n\s*)*(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|pie|mindmap|timeline|journey|gitGraph|quadrantChart|xychart-beta)\b/.test(
    code
  );
}

function isValidStructuredJson(code: string): boolean {
  const trimmed = code.trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return false;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed !== null && typeof parsed === 'object';
  } catch {
    return false;
  }
}

/**
 * Normalizes fenced language tags and detects mislabeled or untagged HTML/SVG/Mermaid snippets
 * (e.g. LLMs emitting ```xml containing <svg>, ```svg+xml, ```html5, ``` html, or bare ```).
 */
export function normalizeArtifactLanguage(rawLang: string, code: string): string {
  // Handle info strings like "html:index.html" or "language-svg"
  const cleaned = (rawLang || '')
    .trim()
    .toLowerCase()
    .replace(/^language-/, '')
    .split(':')[0]
    .trim();

  if (cleaned === 'html' || cleaned === 'htm' || cleaned === 'html5' || cleaned === 'xhtml') {
    return 'html';
  }
  if (cleaned === 'svg' || cleaned === 'svg+xml' || cleaned === 'image/svg+xml') {
    return 'svg';
  }
  if (cleaned === 'mermaid' || cleaned === 'mmd') {
    return 'mermaid';
  }
  if (cleaned === 'jsx' || cleaned === 'react' || cleaned === 'reactjs' || cleaned === 'javascriptreact') {
    return 'jsx';
  }
  if (cleaned === 'tsx' || cleaned === 'react-ts' || cleaned === 'typescriptreact') {
    return 'tsx';
  }
  if (
    cleaned === 'flashcards' ||
    cleaned === 'flashcard' ||
    cleaned === 'anki' ||
    cleaned === 'study-cards'
  ) {
    return 'flashcards';
  }
  if (
    cleaned === 'questions' ||
    cleaned === 'question' ||
    cleaned === 'ask_user' ||
    cleaned === 'ask-user' ||
    cleaned === 'questionnaire' ||
    cleaned === 'clarify'
  ) {
    return 'questions';
  }
  if (cleaned === 'json' && looksLikeFlashcardDeckJson(code)) {
    return 'flashcards';
  }
  if (cleaned === 'json' && looksLikeQuestionPromptJson(code)) {
    return 'questions';
  }
  if (cleaned === 'xml' && looksLikeSvg(code)) {
    return 'svg';
  }
  if (!cleaned || cleaned === 'text' || cleaned === 'txt' || cleaned === 'plaintext' || cleaned === 'code') {
    if (looksLikeSvg(code)) return 'svg';
    if (looksLikeHtml(code)) return 'html';
    if (looksLikeMermaid(code)) return 'mermaid';
    if (looksLikeFlashcardDeckJson(code)) return 'flashcards';
    if (looksLikeQuestionPromptJson(code)) return 'questions';
    return 'text';
  }
  return cleaned;
}

function isArtifactPreviewable(lang: string, code: string): boolean {
  if (PREVIEWABLE_LANGUAGES.has(lang)) return true;
  if (isReactPreviewLanguage(lang) && isReactComponentArtifact(code)) {
    return true;
  }
  if (lang === 'json' && isValidStructuredJson(code) && code.split('\n').length >= 3) {
    return true;
  }
  return false;
}

function extractTitleFromMeta(meta?: string): string | null {
  if (!meta) return null;
  const quoted = meta.match(/(?:title|name|file|filename)\s*=\s*["']([^"']+)["']/i);
  if (quoted?.[1]?.trim()) return quoted[1].trim().slice(0, 60);
  const fileMatch = meta.match(
    /(?:^|[\s:])([a-zA-Z0-9._/-]+\.(?:html?|svg|css|js|ts|tsx|jsx|mmd|mermaid|md|csv|json|py))\b/i
  );
  if (fileMatch?.[1]) {
    const base = fileMatch[1].split('/').pop() || fileMatch[1];
    return base.slice(0, 60);
  }
  return null;
}

function inferArtifactTitle(lang: string, code: string, index: number, meta?: string): string {
  if (lang === 'html' || lang === 'htm') {
    const titleMatch = code.match(/<title>([^<]+)<\/title>/i);
    if (titleMatch?.[1]?.trim()) return titleMatch[1].trim().slice(0, 60);
    const metaTitle = extractTitleFromMeta(meta);
    if (metaTitle) return metaTitle;
    const h1Match = code.match(/<h1\b[^>]*>([^<]{2,60})<\/h1>/i);
    if (h1Match?.[1]?.trim()) return h1Match[1].trim();
    return `HTML Preview ${index}`;
  }
  if (lang === 'svg') {
    const titleMatch = code.match(/<title>([^<]+)<\/title>/i);
    if (titleMatch?.[1]?.trim()) return titleMatch[1].trim().slice(0, 60);
    const ariaMatch = code.match(/<svg\b[^>]*aria-label=["']([^"']{2,60})["']/i);
    if (ariaMatch?.[1]?.trim()) return ariaMatch[1].trim();
    const metaTitle = extractTitleFromMeta(meta);
    if (metaTitle) return metaTitle;
    return `Vector Graphic ${index}`;
  }
  if (lang === 'mermaid') {
    const titleLine = code.match(/^\s*title\s+(.+)$/im) || code.match(/^\s*%%\s*(.{3,60})$/m);
    if (titleLine?.[1]?.trim()) return titleLine[1].trim().slice(0, 60);
    if (/^\s*sequenceDiagram\b/m.test(code)) return `Sequence Diagram ${index}`;
    if (/^\s*erDiagram\b/m.test(code)) return `ER Diagram ${index}`;
    if (/^\s*gantt\b/m.test(code)) return `Gantt Chart ${index}`;
    if (/^\s*mindmap\b/m.test(code)) return `Mindmap ${index}`;
    if (/^\s*classDiagram\b/m.test(code)) return `Class Diagram ${index}`;
    if (/^\s*stateDiagram\b/m.test(code)) return `State Diagram ${index}`;
    return `Mermaid Diagram ${index}`;
  }
  if (lang === 'markdown' || lang === 'md' || lang === 'document') {
    const hMatch = code.match(/^#\s+(.+)$/m);
    return hMatch?.[1]?.trim().slice(0, 60) || `Document ${index}`;
  }
  if (lang === 'slides' || lang === 'slide') {
    const hMatch = code.match(/^#{1,2}\s+(.+)$/m);
    return hMatch?.[1]?.trim().slice(0, 60) || `Slide Deck ${index}`;
  }
  if (lang === 'flashcards') {
    return (
      extractFlashcardDeckTitle(code) ||
      extractTitleFromMeta(meta) ||
      `Flashcards ${index}`
    );
  }
  if (lang === 'csv') {
    return extractTitleFromMeta(meta) || `Spreadsheet ${index}`;
  }
  if (lang === 'json') {
    return extractTitleFromMeta(meta) || `JSON Data ${index}`;
  }
  if (isReactPreviewLanguage(lang)) {
    const metaTitle = extractTitleFromMeta(meta);
    if (metaTitle) return metaTitle;
    const compMatch =
      code.match(/\bexport\s+default\s+(?:function|class)\s+([A-Z][A-Za-z0-9_]*)\b/) ||
      code.match(/^(?:export\s+)?(?:function|class|const)\s+([A-Z][A-Za-z0-9_]*)\b/m);
    if (compMatch?.[1]) return `${compMatch[1]} (${lang.toUpperCase()})`;
    return `React Component ${index}`;
  }
  const metaTitle = extractTitleFromMeta(meta);
  if (metaTitle) return metaTitle;
  const langLabel = lang ? lang.toUpperCase() : 'Code';
  return `${langLabel} Snippet ${index}`;
}

function shouldBundleCssIntoHtml(html: string, cssBlock: { code: string; meta?: string }): boolean {
  // Explicit relative stylesheet link in HTML
  if (/<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](?!https?:\/\/|\/\/|data:|blob:)/i.test(html)) {
    return true;
  }
  if (/<link\b[^>]*href=["'](?!https?:\/\/|\/\/|data:|blob:)[^"']+\.css["']/i.test(html)) {
    return true;
  }
  if (cssBlock.meta && /\.css\b/i.test(cssBlock.meta)) {
    return true;
  }
  // If HTML has no inline <style>, pair a sibling CSS block when it has standard CSS rules
  if (!/<style[\s>]/i.test(html) && /\{[\s\S]*:[\s\S]*\}/.test(cssBlock.code)) {
    return true;
  }
  return false;
}

function shouldBundleJsIntoHtml(html: string, jsBlock: { code: string; meta?: string }): boolean {
  // Explicit relative script src in HTML
  if (/<script\b[^>]*src=["'](?!https?:\/\/|\/\/|data:|blob:)[^"']+["']/i.test(html)) {
    return true;
  }
  // Ignore obvious Node/server scripts
  if (/\b(?:require\(|module\.exports|process\.env|import\s+.+\s+from\s+['"][^.])/.test(jsBlock.code)) {
    return false;
  }
  // Pair browser DOM script when HTML has no inline script body
  const hasInlineScript = /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html);
  const looksLikeDomJs =
    /\b(?:document\.|window\.|getElementById|querySelector|addEventListener|getContext)\b/.test(
      jsBlock.code
    );
  return !hasInlineScript && looksLikeDomJs;
}

/**
 * Extracts code & visual artifacts from markdown using the same scanner as `parseMarkdownBlocks`,
 * ensuring exact matching, support for unclosed/streaming/truncated fences, raw unfenced SVG/HTML,
 * mislabeled language tags, and auto-bundled sibling CSS/JS for HTML previews.
 */
export function extractArtifacts(markdown: string, messageId: string): ArtifactItem[] {
  const blocks = parseMarkdownBlocks(markdown);
  const codeEntries: Array<{
    blockIndex: number;
    lang: string;
    rawLang: string;
    code: string;
    meta?: string;
    isComplete: boolean;
  }> = [];

  blocks.forEach((block, blockIndex) => {
    if (block.type !== 'code') return;
    const code = block.code.trimEnd();
    const lang = normalizeArtifactLanguage(block.language, code);
    codeEntries.push({
      blockIndex,
      lang,
      rawLang: block.language,
      code,
      meta: block.meta,
      isComplete: block.isComplete !== false,
    });
  });

  const htmlEntries = codeEntries.filter((e) => e.lang === 'html');
  const cssEntries = codeEntries.filter((e) => e.lang === 'css');
  const jsEntries = codeEntries.filter((e) => e.lang === 'js' || e.lang === 'javascript');

  const artifacts: ArtifactItem[] = [];
  let index = 0;

  for (const entry of codeEntries) {
    if (entry.lang === 'questions') continue;
    const lineCount = entry.code ? entry.code.split('\n').length : 0;
    const isPreviewable = isArtifactPreviewable(entry.lang, entry.code);

    if (isPreviewable || lineCount >= 6) {
      index += 1;
      let extraCss: string[] | undefined;
      let extraJs: string[] | undefined;

      if (entry.lang === 'html' && htmlEntries.length <= 2) {
        const matchedCss = cssEntries
          .filter((c) => c.code.trim() && shouldBundleCssIntoHtml(entry.code, c))
          .map((c) => c.code);
        const matchedJs = jsEntries
          .filter((j) => j.code.trim() && shouldBundleJsIntoHtml(entry.code, j))
          .map((j) => j.code);
        if (matchedCss.length > 0) extraCss = matchedCss;
        if (matchedJs.length > 0) extraJs = matchedJs;
      } else if (isReactPreviewLanguage(entry.lang) && isPreviewable) {
        const hasRelativeCssImport =
          /^\s*import\s+['"]\.{1,2}\/[^'"]+\.(?:css|scss|sass|less)['"]/m.test(entry.code);
        if (hasRelativeCssImport && cssEntries.length > 0) {
          const matchedCss = cssEntries.filter((c) => c.code.trim()).map((c) => c.code);
          if (matchedCss.length > 0) extraCss = matchedCss;
        }
      }

      artifacts.push({
        id: `${messageId}-artifact-${index}`,
        title: inferArtifactTitle(entry.lang, entry.code, index, entry.meta),
        language: entry.lang || 'text',
        content: entry.code,
        previewable: isPreviewable,
        isComplete: entry.isComplete,
        extraCss,
        extraJs,
        blockIndex: entry.blockIndex,
      });
    }
  }

  return artifacts;
}

/**
 * Parses markdown into structured blocks without executing HTML,
 * supporting headings, lists, tables, blockquotes, horizontal rules,
 * fenced code blocks (backticks/tildes, >= 3 chars, spaces/info strings, unclosed streaming fences),
 * and standalone unfenced `<svg>...</svg>` or `<!doctype html>...</html>` blocks.
 */
export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  const lines = (input || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block (supports ```, ````, ~~~, optional space after fence, and info string metadata)
    const fenceStart = trimmed.match(/^(`{3,}|~{3,})\s*([^\s]*)?(?:\s+(.*))?$/);
    if (fenceStart) {
      const fenceChars = fenceStart[1];
      const fenceChar = fenceChars[0];
      const fenceLen = fenceChars.length;
      const rawToken = (fenceStart[2] || '').trim();
      const restMeta = (fenceStart[3] || '').trim();
      const language = rawToken ? rawToken.toLowerCase().split(':')[0] : 'text';
      const meta = [rawToken.includes(':') ? rawToken : '', restMeta]
        .filter(Boolean)
        .join(' ')
        .trim();

      const closePattern = new RegExp(`^\\${fenceChar}{${fenceLen},}\\s*$`);
      const codeLines: string[] = [];
      let isComplete = false;
      i += 1;
      while (i < lines.length) {
        if (closePattern.test(lines[i].trim())) {
          isComplete = true;
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: 'code',
        language: language || 'text',
        code: codeLines.join('\n'),
        meta: meta || undefined,
        isComplete,
      });
      continue;
    }

    // Standalone unfenced <svg>...</svg> block (when a model forgets triple backticks)
    if (
      /^<svg[\s>]/i.test(trimmed) ||
      (/^<\?xml\b/i.test(trimmed) &&
        (/<svg[\s>]/i.test(trimmed) ||
          (i + 1 < lines.length && /<svg[\s>]/i.test(lines[i + 1].trim()))))
    ) {
      const svgLines: string[] = [];
      let isComplete = false;
      while (i < lines.length) {
        svgLines.push(lines[i]);
        if (/<\/svg\s*>/i.test(lines[i])) {
          isComplete = true;
          i += 1;
          break;
        }
        i += 1;
      }
      blocks.push({
        type: 'code',
        language: 'svg',
        code: svgLines.join('\n'),
        isComplete,
      });
      continue;
    }

    // Standalone unfenced <!doctype html>...</html> or <html>...</html> block
    if (/^(?:<!doctype\s+html\b|<html[\s>])/i.test(trimmed)) {
      const htmlLines: string[] = [];
      let isComplete = false;
      while (i < lines.length) {
        htmlLines.push(lines[i]);
        if (/<\/html\s*>/i.test(lines[i])) {
          isComplete = true;
          i += 1;
          break;
        }
        i += 1;
      }
      blocks.push({
        type: 'code',
        language: 'html',
        code: htmlLines.join('\n'),
        isComplete,
      });
      continue;
    }

    // Display math block: $$...$$ (single or multi-line)
    if (trimmed.startsWith('$$')) {
      if (trimmed.length >= 4 && trimmed.endsWith('$$')) {
        blocks.push({
          type: 'math',
          content: trimmed.slice(2, -2).trim(),
          isComplete: true,
        });
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      let isComplete = false;
      i += 1;
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (curTrim.endsWith('$$')) {
          const beforeClose = curTrim.slice(0, -2).trim();
          if (beforeClose) mathLines.push(beforeClose);
          isComplete = true;
          i += 1;
          break;
        }
        mathLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: 'math',
        content: mathLines.join('\n').trim(),
        isComplete,
      });
      continue;
    }

    // Display math block: \[...\] (single or multi-line)
    if (trimmed.startsWith('\\[')) {
      if (trimmed.length >= 4 && trimmed.endsWith('\\]')) {
        blocks.push({
          type: 'math',
          content: trimmed.slice(2, -2).trim(),
          isComplete: true,
        });
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      let isComplete = false;
      i += 1;
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (curTrim.endsWith('\\]')) {
          const beforeClose = curTrim.slice(0, -2).trim();
          if (beforeClose) mathLines.push(beforeClose);
          isComplete = true;
          i += 1;
          break;
        }
        mathLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: 'math',
        content: mathLines.join('\n').trim(),
        isComplete,
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, text: headingMatch[2].trim() });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join('\n') });
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableRow(lines[i].trim()));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (collect contiguous plain lines)
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const nextTrim = lines[i].trim();
      if (
        !nextTrim ||
        /^(`{3,}|~{3,})/.test(nextTrim) ||
        /^<svg[\s>]/i.test(nextTrim) ||
        /^(?:<!doctype\s+html\b|<html[\s>])/i.test(nextTrim) ||
        nextTrim.startsWith('$$') ||
        nextTrim.startsWith('\\[') ||
        /^#{1,4}\s+/.test(nextTrim) ||
        nextTrim.startsWith('>') ||
        /^[-*+]\s+/.test(nextTrim) ||
        /^\d+\.\s+/.test(nextTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrim)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

export type InlineToken =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'math'; text: string; display: boolean }
  | { type: 'bold'; text: string }
  | { type: 'italic'; text: string }
  | { type: 'strike'; text: string }
  | { type: 'link'; label: string; href: string };

/**
 * Linear scanner for inline markdown (`code`, **bold**, *italic*, ~~strike~~, [label](url))
 * and LaTeX math (`$...$`, `$$...$$`, `\(...\)`). Inline code wins over math so `$x$`
 * inside backticks remains literal, and currency like `$10 and $20` stays plain text.
 */
export function tokenizeInlineMarkdown(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let i = 0;
  let buf = '';

  const flush = () => {
    if (buf) {
      tokens.push({ type: 'text', text: buf });
      buf = '';
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // Escaped dollar sign \$ -> literal $
    if (ch === '\\' && input[i + 1] === '$') {
      buf += '$';
      i += 2;
      continue;
    }

    // Inline code: `...`
    if (ch === '`') {
      const close = input.indexOf('`', i + 1);
      if (close > i + 1) {
        flush();
        tokens.push({ type: 'code', text: input.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    }

    // Inline LaTeX: \(...\)
    if (ch === '\\' && input[i + 1] === '(') {
      const close = input.indexOf('\\)', i + 2);
      if (close > i + 2) {
        const inner = input.slice(i + 2, close);
        if (!inner.includes('\n') && inner.trim()) {
          flush();
          tokens.push({ type: 'math', text: inner, display: false });
          i = close + 2;
          continue;
        }
      }
    }

    // Mid-paragraph display LaTeX: $$...$$
    if (ch === '$' && input[i + 1] === '$') {
      const close = input.indexOf('$$', i + 2);
      if (close > i + 2) {
        const inner = input.slice(i + 2, close).trim();
        if (inner) {
          flush();
          tokens.push({ type: 'math', text: inner, display: true });
          i = close + 2;
          continue;
        }
      }
    }

    // Inline LaTeX: $...$ (single line, rejects currency like "$10 and $20" or "$10-$20")
    if (ch === '$' && input[i + 1] !== '$') {
      const prev = i > 0 ? input[i - 1] : '';
      const next = i + 1 < input.length ? input[i + 1] : '';
      if (next && !/\s/.test(next) && prev !== '$' && !/\d/.test(prev)) {
        let close = i + 1;
        let found = -1;
        while (close < input.length) {
          if (input[close] === '\n') break;
          if (input[close] === '\\' && close + 1 < input.length) {
            close += 2;
            continue;
          }
          if (input[close] === '$') {
            const beforeClose = input[close - 1];
            const afterClose = close + 1 < input.length ? input[close + 1] : '';
            if (
              close > i + 1 &&
              !/\s/.test(beforeClose) &&
              afterClose !== '$' &&
              !/\d/.test(afterClose)
            ) {
              found = close;
            }
            break;
          }
          close += 1;
        }
        if (found !== -1) {
          flush();
          tokens.push({ type: 'math', text: input.slice(i + 1, found), display: false });
          i = found + 1;
          continue;
        }
      }
    }

    // Bold: **...**
    if (ch === '*' && input[i + 1] === '*') {
      const close = input.indexOf('**', i + 2);
      if (close > i + 2 && !input.slice(i + 2, close).includes('\n')) {
        flush();
        tokens.push({ type: 'bold', text: input.slice(i + 2, close) });
        i = close + 2;
        continue;
      }
    }

    // Strikethrough: ~~...~~
    if (ch === '~' && input[i + 1] === '~') {
      const close = input.indexOf('~~', i + 2);
      if (close > i + 2 && !input.slice(i + 2, close).includes('\n')) {
        flush();
        tokens.push({ type: 'strike', text: input.slice(i + 2, close) });
        i = close + 2;
        continue;
      }
    }

    // Italic: *...*
    if (ch === '*' && input[i + 1] !== '*') {
      const close = input.indexOf('*', i + 1);
      if (
        close > i + 1 &&
        !/\s/.test(input[i + 1]) &&
        !/\s/.test(input[close - 1]) &&
        !input.slice(i + 1, close).includes('\n')
      ) {
        flush();
        tokens.push({ type: 'italic', text: input.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    }

    // Link: [label](href)
    if (ch === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket > i + 1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen > closeBracket + 2) {
          const label = input.slice(i + 1, closeBracket);
          const href = input.slice(closeBracket + 2, closeParen).trim();
          if (!label.includes('\n') && !href.includes('\n')) {
            flush();
            tokens.push({ type: 'link', label, href });
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    buf += ch;
    i += 1;
  }

  flush();
  return tokens;
}

function splitTableRow(row: string): string[] {
  const cleaned = row.replace(/^\|/, '').replace(/\|$/, '');
  return cleaned.split('|').map((cell) => cell.trim());
}
