import { rowsToCsv } from './documentHelpers';

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  hint?: string;
  tag?: string;
}

export interface FlashcardDeck {
  title: string;
  topic?: string;
  cards: FlashcardItem[];
}

function cleanText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function stripOuterFence(raw: string): string {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(/^(?:`{3,}|~{3,})\s*[a-zA-Z0-9_-]*[^\n]*\n([\s\S]*?)(?:\n(?:`{3,}|~{3,})\s*)?$/);
  return match ? match[1].trim() : trimmed;
}

function normalizeRawCard(entry: unknown, index: number): FlashcardItem | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const obj = entry as Record<string, unknown>;

  const front =
    cleanText(obj.front) ||
    cleanText(obj.question) ||
    cleanText(obj.q) ||
    cleanText(obj.term) ||
    cleanText(obj.prompt) ||
    cleanText(obj.frontText) ||
    cleanText(obj.concept) ||
    cleanText(obj.pertanyaan) ||
    cleanText(obj.istilah);

  const back =
    cleanText(obj.back) ||
    cleanText(obj.answer) ||
    cleanText(obj.a) ||
    cleanText(obj.definition) ||
    cleanText(obj.explanation) ||
    cleanText(obj.backText) ||
    cleanText(obj.detail) ||
    cleanText(obj.jawaban) ||
    cleanText(obj.arti);

  if (!front || !back) return null;

  const hint =
    cleanText(obj.hint) ||
    cleanText(obj.clue) ||
    cleanText(obj.tip) ||
    cleanText(obj.mnemonic) ||
    cleanText(obj.petunjuk);

  const tag =
    cleanText(obj.tag) ||
    cleanText(obj.topic) ||
    cleanText(obj.category) ||
    cleanText(obj.section) ||
    cleanText(obj.topik);

  const rawId = cleanText(obj.id);

  return {
    id: rawId || `card-${index + 1}`,
    front,
    back,
    ...(hint ? { hint } : {}),
    ...(tag ? { tag } : {}),
  };
}

function extractCompletedJsonObjectsFromPartial(raw: string): unknown[] {
  const objects: unknown[] = [];
  let inString = false;
  let escaped = false;
  let depth = 0;
  let objStart = -1;

  // Locate the opening bracket of "cards" / "flashcards" or top-level array to avoid picking the root object
  const cardsArrMatch = raw.match(/"(?:cards|flashcards|items)"\s*:\s*\[/i);
  const startOffset = cardsArrMatch
    ? (cardsArrMatch.index ?? 0) + cardsArrMatch[0].length
    : raw.indexOf('[');
  if (startOffset < 0) return objects;

  for (let i = startOffset; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && objStart !== -1) {
          const slice = raw.slice(objStart, i + 1);
          try {
            objects.push(JSON.parse(slice));
          } catch {
            // Skip malformed fragment
          }
          objStart = -1;
        }
      }
    } else if (ch === ']' && depth === 0) {
      break;
    }
  }

  return objects;
}

function tryParseJsonDeck(
  raw: string,
  fallbackTitle: string
): FlashcardDeck | null {
  const trimmed = raw.trim();
  if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return null;

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      const cards = parsed
        .map((item, idx) => normalizeRawCard(item, idx))
        .filter((c): c is FlashcardItem => c !== null);
      if (cards.length > 0) {
        return { title: fallbackTitle, cards };
      }
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const rawCards = Array.isArray(obj.cards)
        ? obj.cards
        : Array.isArray(obj.flashcards)
        ? obj.flashcards
        : Array.isArray(obj.items)
        ? obj.items
        : null;
      if (rawCards) {
        const cards = rawCards
          .map((item, idx) => normalizeRawCard(item, idx))
          .filter((c): c is FlashcardItem => c !== null);
        const title = cleanText(obj.title) || cleanText(obj.name) || fallbackTitle;
        const topic = cleanText(obj.topic) || cleanText(obj.subject) || cleanText(obj.description) || undefined;
        return { title, ...(topic ? { topic } : {}), cards };
      }
    }
  } catch {
    // Fall through to partial-streaming recovery
  }

  const partialObjects = extractCompletedJsonObjectsFromPartial(trimmed);
  if (partialObjects.length > 0) {
    const cards = partialObjects
      .map((item, idx) => normalizeRawCard(item, idx))
      .filter((c): c is FlashcardItem => c !== null);
    if (cards.length > 0) {
      const titleMatch = trimmed.match(/"(?:title|name)"\s*:\s*"((?:[^"\\]|\\.)*)"/i);
      const topicMatch = trimmed.match(/"(?:topic|subject)"\s*:\s*"((?:[^"\\]|\\.)*)"/i);
      let title = fallbackTitle;
      let topic: string | undefined;
      if (titleMatch?.[1]) {
        try {
          title = JSON.parse(`"${titleMatch[1]}"`) || fallbackTitle;
        } catch {
          title = titleMatch[1];
        }
      }
      if (topicMatch?.[1]) {
        try {
          topic = JSON.parse(`"${topicMatch[1]}"`) || undefined;
        } catch {
          topic = topicMatch[1];
        }
      }
      return { title, ...(topic ? { topic } : {}), cards };
    }
  }

  return null;
}

function parseMarkdownFallbackDeck(
  raw: string,
  fallbackTitle: string
): FlashcardDeck {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  let title = fallbackTitle;
  let topic: string | undefined;

  const contentLines: string[] = [];
  for (const line of lines) {
    const hMatch = line.match(/^#\s+(.+)$/);
    if (hMatch && title === fallbackTitle && contentLines.length === 0) {
      title = hMatch[1].trim();
      continue;
    }
    const topicMatch = line.match(/^(?:Topic|Subject|Topik)\s*:\s*(.+)$/i);
    if (topicMatch && !topic && contentLines.length === 0) {
      topic = topicMatch[1].trim();
      continue;
    }
    contentLines.push(line);
  }

  const sections = contentLines
    .join('\n')
    .split(/\n\s*---+\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const cards: FlashcardItem[] = [];

  for (const section of sections) {
    let front = '';
    let back = '';
    let hint = '';
    let tag = '';
    let activeField: 'front' | 'back' | 'hint' | null = null;

    for (const line of section.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (activeField === 'front') front += '\n';
        else if (activeField === 'back') back += '\n';
        continue;
      }

      const frontMatch = trimmed.match(
        /^(?:\d+[.)]\s*)?(?:\*\*)?(?:Q|Question|Front|Term|Prompt|Pertanyaan|Istilah)\s*[:\-]\s*(?:\*\*)?\s*(.*)$/i
      );
      if (frontMatch) {
        if (front.trim() && back.trim()) {
          cards.push({
            id: `card-${cards.length + 1}`,
            front: front.trim(),
            back: back.trim(),
            ...(hint.trim() ? { hint: hint.trim() } : {}),
            ...(tag.trim() ? { tag: tag.trim() } : {}),
          });
          front = '';
          back = '';
          hint = '';
          tag = '';
        }
        front = frontMatch[1].replace(/\*\*$/, '').trim();
        activeField = 'front';
        continue;
      }

      const backMatch = trimmed.match(
        /^(?:\*\*)?(?:A|Answer|Back|Definition|Explanation|Jawaban|Arti|Penjelasan)\s*[:\-]\s*(?:\*\*)?\s*(.*)$/i
      );
      if (backMatch) {
        back = backMatch[1].replace(/\*\*$/, '').trim();
        activeField = 'back';
        continue;
      }

      const hintMatch = trimmed.match(
        /^(?:\*\*)?(?:Hint|Clue|Tip|Mnemonic|Petunjuk)\s*[:\-]\s*(?:\*\*)?\s*(.*)$/i
      );
      if (hintMatch) {
        hint = hintMatch[1].replace(/\*\*$/, '').trim();
        activeField = 'hint';
        continue;
      }

      const tagMatch = trimmed.match(
        /^(?:\*\*)?(?:Tag|Category|Topik|Topic)\s*[:\-]\s*(?:\*\*)?\s*(.*)$/i
      );
      if (tagMatch) {
        tag = tagMatch[1].replace(/\*\*$/, '').trim();
        continue;
      }

      if (activeField === 'front') {
        front = front ? `${front}\n${trimmed}` : trimmed;
      } else if (activeField === 'back') {
        back = back ? `${back}\n${trimmed}` : trimmed;
      } else if (activeField === 'hint') {
        hint = hint ? `${hint} ${trimmed}` : trimmed;
      }
    }

    if (front.trim() && back.trim()) {
      cards.push({
        id: `card-${cards.length + 1}`,
        front: front.trim(),
        back: back.trim(),
        ...(hint.trim() ? { hint: hint.trim() } : {}),
        ...(tag.trim() ? { tag: tag.trim() } : {}),
      });
    }
  }

  return {
    title,
    ...(topic ? { topic } : {}),
    cards,
  };
}

export function looksLikeFlashcardDeckJson(code: string): boolean {
  const trimmed = (code || '').trim();
  if (!trimmed || trimmed[0] !== '{') return false;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const rawCards = Array.isArray(parsed?.cards)
      ? parsed.cards
      : Array.isArray(parsed?.flashcards)
      ? parsed.flashcards
      : null;
    if (!rawCards || rawCards.length === 0) return false;
    return rawCards.some((item) => normalizeRawCard(item, 0) !== null);
  } catch {
    return (
      /"(?:cards|flashcards)"\s*:\s*\[/i.test(trimmed) &&
      /"(?:front|question|pertanyaan|term)"\s*:/i.test(trimmed)
    );
  }
}

export function parseFlashcardsContent(
  raw: string,
  fallbackTitle = 'Study Flashcards'
): FlashcardDeck {
  const cleaned = stripOuterFence(raw);
  const fromJson = tryParseJsonDeck(cleaned, fallbackTitle);
  if (fromJson && fromJson.cards.length > 0) {
    return fromJson;
  }

  const fromMarkdown = parseMarkdownFallbackDeck(cleaned, fallbackTitle);
  if (fromMarkdown.cards.length > 0) {
    return fromMarkdown;
  }

  return fromJson || { title: fallbackTitle, cards: [] };
}

export function extractFlashcardDeckTitle(raw: string): string | null {
  const cleaned = stripOuterFence(raw);
  const titleMatch = cleaned.match(/"(?:title|name)"\s*:\s*"((?:[^"\\]|\\.)*)"/i);
  if (titleMatch?.[1]?.trim()) {
    try {
      return String(JSON.parse(`"${titleMatch[1]}"`)).trim().slice(0, 60) || null;
    } catch {
      return titleMatch[1].trim().slice(0, 60) || null;
    }
  }
  const headingMatch = cleaned.match(/^#\s+(.+)$/m);
  return headingMatch?.[1]?.trim().slice(0, 60) || null;
}

export function flashcardsToCsv(deck: FlashcardDeck): string {
  const rows: string[][] = [
    ['Card #', 'Topic / Tag', 'Front (Question)', 'Back (Answer)', 'Hint'],
    ...deck.cards.map((card, idx) => [
      String(idx + 1),
      card.tag || deck.topic || '',
      card.front,
      card.back,
      card.hint || '',
    ]),
  ];
  return rowsToCsv(rows);
}

export function flashcardsToMarkdown(deck: FlashcardDeck): string {
  const lines: string[] = [`# ${deck.title || 'Study Flashcards'}`];
  if (deck.topic) {
    lines.push('', `> ${deck.topic} · ${deck.cards.length} cards`);
  }

  if (deck.cards.length > 0) {
    lines.push('', '| # | Front (Question) | Back (Answer) | Hint |', '| --- | --- | --- | --- |');
    deck.cards.forEach((card, idx) => {
      const esc = (s: string) => s.replace(/\r?\n/g, ' ').replace(/\|/g, '/').trim();
      lines.push(
        `| ${idx + 1} | ${esc(card.front)} | ${esc(card.back)} | ${esc(card.hint || '-')} |`
      );
    });

    lines.push('', '## Study Cards');
    deck.cards.forEach((card, idx) => {
      const tagSuffix = card.tag ? ` (${card.tag})` : '';
      lines.push('', `### Card ${idx + 1}${tagSuffix}`);
      lines.push(`**Front:** ${card.front}`);
      lines.push(`**Back:** ${card.back}`);
      if (card.hint) {
        lines.push(`*Hint:* ${card.hint}`);
      }
    });
  }

  return lines.join('\n');
}
