import type { ArtifactItem } from '../types/chat';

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

const PREVIEWABLE_LANGUAGES = new Set(['html', 'htm', 'svg']);

/**
 * Extracts fenced code blocks from markdown text and builds Artifact items
 * for previewable snippets (HTML/SVG) or substantial code blocks (>= 6 lines).
 */
export function extractArtifacts(markdown: string, messageId: string): ArtifactItem[] {
  const artifacts: ArtifactItem[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)(?:[^\n]*)\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const rawLang = (match[1] || 'text').toLowerCase();
    const code = match[2].trimEnd();
    const lineCount = code.split('\n').length;
    const isPreviewable = PREVIEWABLE_LANGUAGES.has(rawLang);

    if (isPreviewable || lineCount >= 6) {
      index += 1;
      const title = inferArtifactTitle(rawLang, code, index);
      artifacts.push({
        id: `${messageId}-artifact-${index}`,
        title,
        language: rawLang || 'text',
        content: code,
        previewable: isPreviewable,
      });
    }
  }

  return artifacts;
}

function inferArtifactTitle(lang: string, code: string, index: number): string {
  if (lang === 'html' || lang === 'htm') {
    const titleMatch = code.match(/<title>([^<]+)<\/title>/i);
    if (titleMatch?.[1]) {
      return titleMatch[1].trim();
    }
    return `Interactive HTML Preview ${index}`;
  }
  if (lang === 'svg') {
    return `Vector Graphic ${index}`;
  }
  const langLabel = lang ? lang.toUpperCase() : 'Code';
  return `${langLabel} Snippet ${index}`;
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; language: string; code: string; artifactIndex?: number }
  | { type: 'blockquote'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

/**
 * Parses markdown into structured blocks without executing HTML,
 * supporting headings, lists, tables, blockquotes, horizontal rules, and code fences.
 */
export function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block (also handles unclosed fences while streaming)
    const fenceStart = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
    if (fenceStart) {
      const language = (fenceStart[1] || 'text').toLowerCase();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i += 1;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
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
        nextTrim.startsWith('```') ||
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

function splitTableRow(row: string): string[] {
  const cleaned = row.replace(/^\|/, '').replace(/\|$/, '');
  return cleaned.split('|').map((cell) => cell.trim());
}
