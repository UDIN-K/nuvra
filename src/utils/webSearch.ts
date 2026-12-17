import type { ChatMessage, WebSearchResult } from '../types/chat';

export const MAX_WEB_SEARCH_QUERY_LENGTH = 260;

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(input: string): string {
  return String(input || '').replace(
    /&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g,
    (full, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower in HTML_ENTITY_MAP) return HTML_ENTITY_MAP[lower];
      if (lower.startsWith('#x')) {
        const cp = parseInt(lower.slice(2), 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : full;
      }
      if (lower.startsWith('#')) {
        const cp = parseInt(lower.slice(1), 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
          ? String.fromCodePoint(cp)
          : full;
      }
      return full;
    }
  );
}

export function stripHtmlTags(input: string): string {
  const withoutTags = String(input || '').replace(/<[^>]*>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

export function sanitizeWebUrl(raw: string | undefined): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';

  // Unwrap DuckDuckGo redirect links like //duckduckgo.com/l/?uddg=https%3A%2F%2F...
  let candidate = clean;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  } else if (candidate.startsWith('/l/?')) {
    candidate = `https://duckduckgo.com${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (
      (parsed.hostname === 'duckduckgo.com' ||
        parsed.hostname === 'www.duckduckgo.com' ||
        parsed.hostname === 'html.duckduckgo.com') &&
      parsed.pathname === '/l/'
    ) {
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) {
        return sanitizeWebUrl(uddg);
      }
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    if (parsed.username || parsed.password) {
      return '';
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

function getDisplayHost(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function parseDuckDuckGoHtml(
  html: string,
  maxResults = 5
): WebSearchResult[] {
  const limit = Math.min(10, Math.max(1, Math.floor(maxResults)));
  const results: WebSearchResult[] = [];
  const seenUrls = new Set<string>();

  // Match each organic result block in html.duckduckgo.com/html/
  const anchorRe =
    /<a\b[^>]*class=(?:"[^"]*\bresult__a\b[^"]*"|'[^']*\bresult__a\b[^']*')[^>]*href=(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;
  const matches: Array<{ index: number; href: string; titleHtml: string }> = [];

  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html)) !== null) {
    matches.push({
      index: match.index,
      href: decodeHtmlEntities(match[1] || match[2] || ''),
      titleHtml: match[3] || '',
    });
    if (matches.length >= limit * 3) break;
  }

  for (let i = 0; i < matches.length; i += 1) {
    if (results.length >= limit) break;
    const current = matches[i];
    const nextIdx =
      i + 1 < matches.length ? matches[i + 1].index : current.index + 2400;
    const slice = html.slice(current.index, Math.min(nextIdx, current.index + 2400));

    // Skip DuckDuckGo ad / tracking links if any sneak in
    if (/duckduckgo\.com\/y\.js/i.test(current.href)) continue;

    const url = sanitizeWebUrl(current.href);
    const title = stripHtmlTags(current.titleHtml);
    if (!url || !title || seenUrls.has(url)) continue;

    const snippetMatch = slice.match(
      /class=(?:"[^"]*\bresult__snippet\b[^"]*"|'[^']*\bresult__snippet\b[^']*')[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i
    );
    const snippet = snippetMatch ? stripHtmlTags(snippetMatch[1]) : '';

    seenUrls.add(url);
    results.push({
      title,
      url,
      snippet: snippet || title,
      displayUrl: getDisplayHost(url),
      source: 'duckduckgo',
    });
  }

  return results;
}

interface DuckDuckGoRelatedTopic {
  Text?: string;
  FirstURL?: string;
  Topics?: DuckDuckGoRelatedTopic[];
}

interface DuckDuckGoInstantPayload {
  Heading?: string;
  AbstractText?: string;
  AbstractURL?: string;
  AbstractSource?: string;
  Answer?: string;
  Definition?: string;
  DefinitionURL?: string;
  RelatedTopics?: DuckDuckGoRelatedTopic[];
}

export function parseDuckDuckGoInstantAnswer(
  json: unknown,
  maxResults = 5
): WebSearchResult[] {
  if (!json || typeof json !== 'object') return [];
  const data = json as DuckDuckGoInstantPayload;
  const limit = Math.min(10, Math.max(1, Math.floor(maxResults)));
  const results: WebSearchResult[] = [];
  const seenUrls = new Set<string>();

  const pushEntry = (title: string, rawUrl: string | undefined, snippet: string) => {
    if (results.length >= limit) return;
    const url = sanitizeWebUrl(rawUrl);
    const cleanTitle = stripHtmlTags(title);
    const cleanSnippet = stripHtmlTags(snippet);
    if (!url || !cleanTitle || !cleanSnippet || seenUrls.has(url)) return;
    seenUrls.add(url);
    results.push({
      title: cleanTitle,
      url,
      snippet: cleanSnippet,
      displayUrl: getDisplayHost(url),
      source: 'duckduckgo',
    });
  };

  if (data.AbstractText && data.AbstractURL) {
    pushEntry(
      data.Heading || data.AbstractSource || 'DuckDuckGo Summary',
      data.AbstractURL,
      data.AbstractText
    );
  }

  if (data.Definition && data.DefinitionURL) {
    pushEntry(
      data.Heading ? `${data.Heading} (Definition)` : 'Definition',
      data.DefinitionURL,
      data.Definition
    );
  }

  const walkTopics = (items: DuckDuckGoRelatedTopic[] | undefined) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (results.length >= limit) break;
      if (item && Array.isArray(item.Topics)) {
        walkTopics(item.Topics);
        continue;
      }
      if (item?.Text && item?.FirstURL) {
        const dashIdx = item.Text.indexOf(' - ');
        const title =
          dashIdx > 0 && dashIdx < 90
            ? item.Text.slice(0, dashIdx)
            : item.Text.slice(0, 72);
        pushEntry(title, item.FirstURL, item.Text);
      }
    }
  };

  walkTopics(data.RelatedTopics);
  return results;
}

export function buildSearchQueryFromPrompt(
  userPrompt: string,
  recentMessages: ChatMessage[] = []
): string {
  const withoutCode = String(userPrompt || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (withoutCode.length >= 3) {
    return withoutCode.slice(0, MAX_WEB_SEARCH_QUERY_LENGTH).trim();
  }

  const fallbackUser = [...recentMessages]
    .reverse()
    .find((m) => m.role === 'user' && m.content.trim().length > 0);
  if (!fallbackUser) return '';

  return fallbackUser.content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_WEB_SEARCH_QUERY_LENGTH)
    .trim();
}

export function formatWebSearchContext(
  query: string,
  results: WebSearchResult[],
  nowIso = new Date().toISOString().slice(0, 10)
): string {
  if (!query.trim() || results.length === 0) return '';

  const formattedSources = results
    .map(
      (item, idx) =>
        `[${idx + 1}] ${item.title}\nURL: ${item.url}\nSnippet: ${item.snippet}`
    )
    .join('\n\n');

  return [
    `Live DuckDuckGo Web Search was executed on ${nowIso} for query: "${query.trim()}".`,
    'Use the verified search snippets below when answering. Cite sources inline as [1], [2], etc. Do NOT invent URLs or facts not supported by these results or your verified knowledge; if the results do not answer part of the question, clearly say so.',
    '',
    formattedSources,
  ].join('\n');
}
