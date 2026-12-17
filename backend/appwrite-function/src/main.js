// Appwrite Function (Node.js 18+) — NVIDIA NIM / OpenAI-Compatible AI Proxy
// Environment Variables in Appwrite Console:
//   NVIDIA_API_KEY       = nvapi-xxxxxxxxxxxxxxxx (Required unless UPSTREAM_API_KEY is set)
//   UPSTREAM_API_KEY     = optional alternative upstream API key (fallback to NVIDIA_API_KEY)
//   UPSTREAM_BASE_URL    = optional https://.../v1 endpoint (default: https://integrate.api.nvidia.com/v1)
//   UPSTREAM_TIMEOUT_MS  = optional upstream idle/first-byte timeout in ms, clamped 5000..600000 (default: 90000)
//   ALLOWED_ORIGIN       = https://yourdomain.com (Comma-separated origins; avoid * in production)
//   PROXY_SECRET         = optional shared secret expected in X-Proxy-Secret header
//   ALLOW_LOCAL_UPSTREAM = set to "true" only when routing to a trusted local OpenAI-compatible server

import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function loadOptionalRuntimeConfig() {
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    const configPath = join(dir, 'runtime-config.json');
    if (!existsSync(configPath)) return {};
    const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

const BUNDLED_RUNTIME_CONFIG = loadOptionalRuntimeConfig();

function getEnv(key) {
  const fromProcess = process.env[key];
  if (typeof fromProcess === 'string' && fromProcess.trim() !== '') {
    return fromProcess.trim();
  }
  const fromBundle = BUNDLED_RUNTIME_CONFIG[key];
  if (typeof fromBundle === 'boolean') {
    return fromBundle ? 'true' : 'false';
  }
  return typeof fromBundle === 'string' || typeof fromBundle === 'number'
    ? String(fromBundle).trim()
    : '';
}

const DEFAULT_UPSTREAM_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'meta/llama-3.3-70b-instruct';
const MODELS_TIMEOUT_MS = 15_000;
const DEFAULT_CHAT_TIMEOUT_MS = 90_000;
const MIN_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 600_000;
const MAX_MESSAGES = 100;
const MAX_TEXT_LENGTH = 400_000;
const MAX_CONTENT_PARTS = 20;
const MAX_IMAGES_PER_REQUEST = 6;
const MAX_IMAGE_DATA_URL_LENGTH = 6_000_000;
const WEB_SEARCH_TIMEOUT_MS = 10_000;
const MAX_WEB_SEARCH_QUERY_LENGTH = 260;

const ALLOWED_ROLES = new Set(['system', 'user', 'assistant']);
const ALLOWED_REASONING_EFFORTS = new Set(['none', 'low', 'medium', 'high', 'xhigh', 'max']);
const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_MODEL_RE = /^[^\s\x00-\x1f]{1,200}$/;
const UNSUPPORTED_REASONING_PARAM_RE =
  /chat_template_kwargs|reasoning_effort|extra[_ ]inputs|extra_forbidden|unrecognized|unknown field|additional properties|not permitted/i;

const HTML_ENTITY_MAP = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeHtmlEntities(input) {
  return String(input || '').replace(
    /&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g,
    (full, entity) => {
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

function stripHtmlTags(input) {
  return decodeHtmlEntities(String(input || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeSearchResultUrl(raw) {
  let clean = String(raw || '').trim();
  if (!clean) return '';
  if (clean.startsWith('//')) clean = `https:${clean}`;
  else if (clean.startsWith('/l/?')) clean = `https://duckduckgo.com${clean}`;

  try {
    const parsed = new URL(clean);
    if (
      (parsed.hostname === 'duckduckgo.com' ||
        parsed.hostname === 'www.duckduckgo.com' ||
        parsed.hostname === 'html.duckduckgo.com') &&
      parsed.pathname === '/l/'
    ) {
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) return sanitizeSearchResultUrl(uddg);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (parsed.username || parsed.password) return '';
    if (isBlockedHost(parsed.hostname)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function parseDuckDuckGoHtmlResults(html, maxResults) {
  const results = [];
  const seen = new Set();
  const anchorRe =
    /<a\b[^>]*class=(?:"[^"]*\bresult__a\b[^"]*"|'[^']*\bresult__a\b[^']*')[^>]*href=(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi;
  const matches = [];
  let match;
  while ((match = anchorRe.exec(html)) !== null) {
    matches.push({
      index: match.index,
      href: decodeHtmlEntities(match[1] || match[2] || ''),
      titleHtml: match[3] || '',
    });
    if (matches.length >= maxResults * 3) break;
  }

  for (let i = 0; i < matches.length; i += 1) {
    if (results.length >= maxResults) break;
    const current = matches[i];
    if (/duckduckgo\.com\/y\.js/i.test(current.href)) continue;
    const url = sanitizeSearchResultUrl(current.href);
    const title = stripHtmlTags(current.titleHtml);
    if (!url || !title || seen.has(url)) continue;

    const nextIdx =
      i + 1 < matches.length ? matches[i + 1].index : current.index + 2400;
    const slice = html.slice(current.index, Math.min(nextIdx, current.index + 2400));
    const snippetMatch = slice.match(
      /class=(?:"[^"]*\bresult__snippet\b[^"]*"|'[^']*\bresult__snippet\b[^']*')[^>]*>([\s\S]*?)<\/(?:a|div|span)>/i
    );
    const snippet = snippetMatch ? stripHtmlTags(snippetMatch[1]) : '';
    let displayUrl = '';
    try {
      displayUrl = new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      displayUrl = '';
    }
    seen.add(url);
    results.push({
      title,
      url,
      snippet: snippet || title,
      displayUrl,
      source: 'duckduckgo',
    });
  }
  return results;
}

function parseDuckDuckGoInstantResults(data, maxResults) {
  if (!data || typeof data !== 'object') return [];
  const results = [];
  const seen = new Set();

  const pushEntry = (title, rawUrl, snippet) => {
    if (results.length >= maxResults) return;
    const url = sanitizeSearchResultUrl(rawUrl);
    const cleanTitle = stripHtmlTags(title);
    const cleanSnippet = stripHtmlTags(snippet);
    if (!url || !cleanTitle || !cleanSnippet || seen.has(url)) return;
    let displayUrl = '';
    try {
      displayUrl = new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      displayUrl = '';
    }
    seen.add(url);
    results.push({
      title: cleanTitle,
      url,
      snippet: cleanSnippet,
      displayUrl,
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
  const walkTopics = (items) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (results.length >= maxResults) break;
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

async function runDuckDuckGoWebSearch(rawQuery, rawMaxResults, log) {
  const query = String(rawQuery || '')
    .replace(/[\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_WEB_SEARCH_QUERY_LENGTH);

  if (query.length < 2) {
    return {
      ok: false,
      status: 400,
      error: 'Search query must contain at least 2 characters.',
    };
  }

  const maxResults =
    typeof rawMaxResults === 'number' && Number.isFinite(rawMaxResults)
      ? Math.min(8, Math.max(1, Math.floor(rawMaxResults)))
      : 5;

  const merged = [];
  const seen = new Set();
  const addItems = (items) => {
    for (const item of items) {
      if (merged.length >= maxResults) break;
      if (!seen.has(item.url)) {
        seen.add(item.url);
        merged.push(item);
      }
    }
  };

  // 1. Primary: DuckDuckGo HTML Lite/HTML endpoint (organic web search)
  try {
    const htmlUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=wt-wt`;
    const htmlRes = await fetch(htmlUrl, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; NuvraStudio/1.0; +https://duckduckgo.com)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
      },
      signal: AbortSignal.timeout(WEB_SEARCH_TIMEOUT_MS),
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      addItems(parseDuckDuckGoHtmlResults(html, maxResults));
    } else {
      log(`DuckDuckGo HTML search returned HTTP ${htmlRes.status}`);
    }
  } catch (err) {
    log(`DuckDuckGo HTML search error: ${err?.message || 'request failed'}`);
  }

  // 2. Fallback / Supplement: DuckDuckGo Instant Answer JSON API (free, no key)
  if (merged.length < maxResults) {
    try {
      const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(
        query
      )}&format=json&no_html=1&skip_disambig=1`;
      const iaRes = await fetch(iaUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(6_000),
      });
      if (iaRes.ok) {
        const { data } = await readUpstreamJsonSafe(iaRes);
        addItems(parseDuckDuckGoInstantResults(data, maxResults));
      }
    } catch {
      // Ignore secondary fallback error if primary succeeded or fails below
    }
  }

  return {
    ok: true,
    query,
    provider: 'duckduckgo',
    results: merged.slice(0, maxResults),
  };
}

function getHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(value) ? String(value[0] || '') : String(value || '');
    }
  }
  return '';
}

function safeSecretEquals(supplied, expected) {
  const a = createHash('sha256').update(String(supplied), 'utf8').digest();
  const b = createHash('sha256').update(String(expected), 'utf8').digest();
  return timingSafeEqual(a, b);
}

function isBlockedIpv4(ip) {
  const parts = ip.split('.').map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function isBlockedHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    return isBlockedIpv4(host);
  }
  if (ipVersion === 6) {
    if (host === '::1' || host === '::') return true;
    const mappedV4 = host.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mappedV4) return isBlockedIpv4(mappedV4[1]);
    const mappedHex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isBlockedIpv4(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    if (host.startsWith('fc') || host.startsWith('fd')) return true;
    if (/^fe[89ab]/i.test(host)) return true;
  }

  return false;
}

function resolveSafeHttpUrl(raw, allowLocal, label) {
  if (!raw) {
    return { ok: true, baseUrl: '' };
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: `Server misconfigured: invalid ${label}.` };
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { ok: false, error: `Server misconfigured: invalid ${label}.` };
  }

  const isHttps = parsed.protocol === 'https:';
  const isHttp = parsed.protocol === 'http:';
  if (!isHttps && !(allowLocal && isHttp)) {
    return { ok: false, error: `Server misconfigured: ${label} must use HTTPS.` };
  }

  if (!allowLocal && isBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      error: `Server misconfigured: ${label} host is not allowed.`,
    };
  }

  return { ok: true, baseUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
}

function resolveUpstreamBaseUrl() {
  const raw = getEnv('UPSTREAM_BASE_URL');
  const allowLocal = getEnv('ALLOW_LOCAL_UPSTREAM').toLowerCase() === 'true';
  if (!raw) {
    return { ok: true, baseUrl: DEFAULT_UPSTREAM_BASE_URL };
  }
  return resolveSafeHttpUrl(raw, allowLocal, 'UPSTREAM_BASE_URL');
}

function resolveAuthApiUrl() {
  const raw = getEnv('AUTH_API_URL');
  const allowLocal = getEnv('ALLOW_LOCAL_UPSTREAM').toLowerCase() === 'true';
  if (!raw) {
    return { ok: true, baseUrl: '' };
  }
  return resolveSafeHttpUrl(raw, allowLocal, 'AUTH_API_URL');
}

function parseClientSuppliedKeys(rawHeader) {
  const clean = String(rawHeader || '').trim();
  if (!clean) return [];
  if (clean.startsWith('[')) {
    try {
      const arr = JSON.parse(clean);
      if (Array.isArray(arr)) {
        return arr
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter((k) => k.length >= 8 && k.length <= 512 && !/\s/.test(k))
          .slice(0, 10);
      }
    } catch {
      return [];
    }
  }
  return clean
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k.length >= 8 && k.length <= 512 && !/\s/.test(k))
    .slice(0, 10);
}

const ROTATABLE_UPSTREAM_STATUSES = new Set([401, 403, 429]);

async function resolveUpstreamKeyPool(req, log) {
  const serverKey = getEnv('UPSTREAM_API_KEY') || getEnv('NVIDIA_API_KEY');
  const allowClientKey = getEnv('ALLOW_CLIENT_API_KEY').toLowerCase() === 'true';
  const requireUserKey = getEnv('REQUIRE_USER_API_KEY').toLowerCase() === 'true';
  const authApi = resolveAuthApiUrl();
  if (!authApi.ok) {
    return { ok: false, status: 500, error: authApi.error };
  }

  const authHeader = getHeader(req.headers, 'authorization').trim();
  const hasBearer = /^Bearer\s+\S+/i.test(authHeader);

  if (authApi.baseUrl && hasBearer) {
    const bridgeSecret = getEnv('AUTH_BRIDGE_SECRET');
    try {
      const res = await fetch(`${authApi.baseUrl}/auth/api-keys/resolve`, {
        method: 'GET',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          ...(bridgeSecret ? { 'X-Bridge-Secret': bridgeSecret } : {}),
        },
        signal: AbortSignal.timeout(8_000),
      });
      const { data } = await readUpstreamJsonSafe(res);
      if (res.status === 401) {
        return {
          ok: false,
          status: 401,
          error:
            (data && typeof data.error === 'string' && data.error) ||
            'Login session expired. Please sign in again.',
        };
      }
      if (!res.ok) {
        log(`AUTH_API_URL key lookup returned HTTP ${res.status}`);
        if (serverKey && !requireUserKey) {
          return { ok: true, keys: [serverKey], source: 'server-fallback' };
        }
        return {
          ok: false,
          status: 502,
          error: 'Could not retrieve your saved API keys from login backend.',
        };
      }

      const userKeys = Array.isArray(data?.keys)
        ? data.keys
            .map((entry) =>
              typeof entry === 'string'
                ? entry.trim()
                : typeof entry?.apiKey === 'string'
                ? entry.apiKey.trim()
                : ''
            )
            .filter(Boolean)
        : [];

      if (userKeys.length > 0) {
        return { ok: true, keys: userKeys.slice(0, 10), source: 'user-login' };
      }
      if (serverKey && !requireUserKey) {
        return { ok: true, keys: [serverKey], source: 'server-fallback' };
      }
      return {
        ok: false,
        status: 400,
        error:
          'No active NVIDIA API key found for your logged-in account. Add at least one key in Account -> API Keys.',
      };
    } catch {
      if (serverKey && !requireUserKey) {
        return { ok: true, keys: [serverKey], source: 'server-fallback' };
      }
      return {
        ok: false,
        status: 502,
        error: 'Failed to contact login backend for user API keys.',
      };
    }
  }

  if (allowClientKey) {
    const clientKeys = parseClientSuppliedKeys(getHeader(req.headers, 'x-upstream-api-key'));
    if (clientKeys.length > 0) {
      return { ok: true, keys: clientKeys, source: 'client-header' };
    }
  }

  if (serverKey && !requireUserKey) {
    return { ok: true, keys: [serverKey], source: 'server-default' };
  }

  if (requireUserKey || authApi.baseUrl) {
    return {
      ok: false,
      status: 401,
      error: 'Sign in and add an NVIDIA API key in Account -> API Keys to continue.',
    };
  }

  return { ok: true, keys: [], source: 'none' };
}

function resolveChatTimeoutMs() {
  const raw = Number(getEnv('UPSTREAM_TIMEOUT_MS'));
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_CHAT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(raw)));
}

function originMatchesPattern(requestOrigin, pattern) {
  const cleanPattern = String(pattern || '').trim().replace(/\/+$/, '');
  const cleanOrigin = String(requestOrigin || '').trim().replace(/\/+$/, '');
  if (!cleanPattern || !cleanOrigin) return false;
  if (cleanPattern === '*' || cleanPattern.toLowerCase() === cleanOrigin.toLowerCase()) {
    return true;
  }
  if (!cleanPattern.includes('*')) return false;
  const escaped = cleanPattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`, 'i').test(cleanOrigin);
}

function resolveCorsHeaders(req) {
  const rawAllowed = getEnv('ALLOWED_ORIGIN');
  const requestOrigin = getHeader(req.headers, 'origin').trim().replace(/\/+$/, '');

  let allowOrigin = '';
  if (!rawAllowed || rawAllowed === '*') {
    allowOrigin = '*';
  } else {
    const list = rawAllowed
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    if (requestOrigin && list.some((pattern) => originMatchesPattern(requestOrigin, pattern))) {
      allowOrigin = requestOrigin;
    } else if (list.length > 0) {
      allowOrigin = list[0];
    }
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Appwrite-Project, X-Proxy-Secret, X-Upstream-Api-Key',
    Vary: 'Origin',
  };
}

function parseJsonBody(req) {
  if (req.method !== 'POST') return {};
  if (req.body === undefined || req.body === null || req.body === '') return {};
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  return {};
}

function sanitizeMessages(rawMessages) {
  if (
    !Array.isArray(rawMessages) ||
    rawMessages.length === 0 ||
    rawMessages.length > MAX_MESSAGES
  ) {
    return {
      ok: false,
      error: `Request must include between 1 and ${MAX_MESSAGES} messages.`,
    };
  }

  let totalImages = 0;
  const sanitized = [];

  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') {
      return { ok: false, error: 'Each message must be an object.' };
    }
    const role = typeof item.role === 'string' ? item.role : '';
    if (!ALLOWED_ROLES.has(role)) {
      return { ok: false, error: 'Message role must be system, user, or assistant.' };
    }

    if (typeof item.content === 'string') {
      if (item.content.length > MAX_TEXT_LENGTH) {
        return { ok: false, error: 'Message text exceeds maximum allowed length.' };
      }
      sanitized.push({ role, content: item.content });
      continue;
    }

    if (Array.isArray(item.content)) {
      if (item.content.length === 0 || item.content.length > MAX_CONTENT_PARTS) {
        return {
          ok: false,
          error: `Multimodal message must contain 1 to ${MAX_CONTENT_PARTS} content parts.`,
        };
      }
      const parts = [];
      for (const part of item.content) {
        if (!part || typeof part !== 'object') {
          return { ok: false, error: 'Invalid content part in message.' };
        }
        if (part.type === 'text') {
          if (typeof part.text !== 'string' || part.text.length > MAX_TEXT_LENGTH) {
            return { ok: false, error: 'Invalid or oversized text content part.' };
          }
          parts.push({ type: 'text', text: part.text });
        } else if (part.type === 'image_url') {
          const url = part.image_url && typeof part.image_url.url === 'string'
            ? part.image_url.url.trim()
            : '';
          if (
            !url ||
            url.length > MAX_IMAGE_DATA_URL_LENGTH ||
            !SAFE_IMAGE_DATA_URL_RE.test(url)
          ) {
            return {
              ok: false,
              error:
                'image_url must be a base64 data URI (PNG, JPEG, WEBP, or GIF) within size limits.',
            };
          }
          totalImages += 1;
          if (totalImages > MAX_IMAGES_PER_REQUEST) {
            return {
              ok: false,
              error: `At most ${MAX_IMAGES_PER_REQUEST} images are allowed per request.`,
            };
          }
          parts.push({ type: 'image_url', image_url: { url } });
        } else {
          return { ok: false, error: 'Unsupported content part type in message.' };
        }
      }
      sanitized.push({ role, content: parts });
      continue;
    }

    return {
      ok: false,
      error: 'Message content must be a string or an array of text/image_url parts.',
    };
  }

  return { ok: true, messages: sanitized };
}

function sanitizeReasoningOptions(payload) {
  const extras = {};
  if (
    typeof payload?.reasoning_effort === 'string' &&
    ALLOWED_REASONING_EFFORTS.has(payload.reasoning_effort.trim().toLowerCase())
  ) {
    extras.reasoning_effort = payload.reasoning_effort.trim().toLowerCase();
  }

  const rawKwargs = payload?.chat_template_kwargs;
  if (rawKwargs && typeof rawKwargs === 'object' && !Array.isArray(rawKwargs)) {
    const cleanKwargs = {};
    if (typeof rawKwargs.enable_thinking === 'boolean') {
      cleanKwargs.enable_thinking = rawKwargs.enable_thinking;
    }
    if (typeof rawKwargs.thinking === 'boolean') {
      cleanKwargs.thinking = rawKwargs.thinking;
    }
    if (Object.keys(cleanKwargs).length > 0) {
      extras.chat_template_kwargs = cleanKwargs;
    }
  }

  return { hasExtras: Object.keys(extras).length > 0, extras };
}

async function readUpstreamJsonSafe(response) {
  const rawText = await response.text();
  if (!rawText) return { data: null, rawText: '' };
  try {
    return { data: JSON.parse(rawText), rawText };
  } catch {
    return { data: null, rawText };
  }
}

function extractUpstreamError(data, rawText, fallback) {
  if (data && typeof data === 'object') {
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim().slice(0, 400);
    }
    if (data.error && typeof data.error.message === 'string' && data.error.message.trim()) {
      return data.error.message.trim().slice(0, 400);
    }
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message.trim().slice(0, 400);
    }
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail.trim().slice(0, 400);
    }
  }
  if (rawText) {
    const compact = rawText.replace(/\s+/g, ' ').trim();
    if (compact && !compact.startsWith('<')) {
      return compact.slice(0, 240);
    }
  }
  return fallback;
}

function isTimeoutError(err) {
  if (!err || typeof err !== 'object') return false;
  return err.name === 'TimeoutError' || err.name === 'AbortError' || err.code === 23;
}

function createIdleAbortWatchdog(timeoutMs) {
  const controller = new AbortController();
  let timer = null;
  let cleared = false;

  const touch = () => {
    if (cleared) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!cleared) {
        const timeoutErr = new Error(`Upstream AI idle timeout after ${timeoutMs}ms`);
        timeoutErr.name = 'TimeoutError';
        controller.abort(timeoutErr);
      }
    }, timeoutMs);
  };

  const clear = () => {
    cleared = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  touch();
  return { signal: controller.signal, touch, clear };
}

async function* forwardTextStream(body, options = {}) {
  const { onError, onChunk, onFinish, idleTimeoutMs = DEFAULT_CHAT_TIMEOUT_MS } =
    typeof options === 'function' ? { onError: options } : options;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (typeof onChunk === 'function') onChunk();
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) yield chunk;
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  } catch (err) {
    if (typeof onError === 'function') onError(err);
    const secs = Math.max(1, Math.round(idleTimeoutMs / 1000));
    const msg = isTimeoutError(err)
      ? `Upstream AI provider timed out while streaming (no data for ${secs}s). Try shorter reasoning or retry.`
      : 'Stream interrupted by upstream AI provider.';
    yield `data: ${JSON.stringify({ error: { message: msg } })}\n\n`;
  } finally {
    if (typeof onFinish === 'function') onFinish();
    try {
      reader.releaseLock();
    } catch {
      // Ignore release errors
    }
  }
}

export default async ({ req, res, log, error }) => {
  const corsHeaders = resolveCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return res.text('', 204, corsHeaders);
  }

  const requiredProxySecret = getEnv('PROXY_SECRET');
  if (requiredProxySecret) {
    const supplied = getHeader(req.headers, 'x-proxy-secret').trim();
    if (!supplied || !safeSecretEquals(supplied, requiredProxySecret)) {
      return res.json(
        { error: 'Unauthorized: invalid or missing proxy secret.' },
        401,
        corsHeaders
      );
    }
  }

  const payload = parseJsonBody(req);
  if (payload === null) {
    return res.json({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const wantsModels =
    req.query?.action === 'models' || payload?.action === 'models';
  const wantsWebSearch =
    req.query?.action === 'web-search' || payload?.action === 'web-search';

  if (req.method === 'GET' && !wantsModels && !wantsWebSearch) {
    return res.json(
      {
        ok: true,
        service: 'nuvra-appwrite-ai-proxy',
        supportsModels: true,
        supportsVision: true,
        supportsReasoning: true,
        supportsWebSearch: true,
        webSearchProvider: 'duckduckgo',
        supportsUserKeys: Boolean(getEnv('AUTH_API_URL')) || getEnv('ALLOW_CLIENT_API_KEY').toLowerCase() === 'true',
        supportsStreaming: typeof res.sendStream === 'function',
      },
      200,
      corsHeaders
    );
  }

  // 0. Free DuckDuckGo Web Search (does not consume NVIDIA API keys)
  if (wantsWebSearch) {
    const query = payload?.query ?? req.query?.q ?? req.query?.query ?? '';
    const maxResults = payload?.maxResults ?? Number(req.query?.maxResults || 5);
    const searchOut = await runDuckDuckGoWebSearch(query, maxResults, log);
    if (!searchOut.ok) {
      return res.json({ error: searchOut.error }, searchOut.status || 400, corsHeaders);
    }
    return res.json(
      {
        ok: true,
        provider: searchOut.provider,
        query: searchOut.query,
        results: searchOut.results,
      },
      200,
      corsHeaders
    );
  }

  const upstream = resolveUpstreamBaseUrl();
  if (!upstream.ok) {
    error(upstream.error);
    return res.json({ error: upstream.error }, 500, corsHeaders);
  }

  const isCustomUpstream = Boolean(getEnv('UPSTREAM_BASE_URL'));
  const allowLocal = getEnv('ALLOW_LOCAL_UPSTREAM').toLowerCase() === 'true';
  const keyPoolResult = await resolveUpstreamKeyPool(req, log);
  if (!keyPoolResult.ok) {
    return res.json(
      { error: keyPoolResult.error },
      keyPoolResult.status || 400,
      corsHeaders
    );
  }

  const keyPool = keyPoolResult.keys;
  if (keyPool.length === 0 && !(isCustomUpstream && allowLocal)) {
    error('Missing NVIDIA_API_KEY / user API key');
    return res.json(
      {
        error:
          'No API key configured. Sign in and add your NVIDIA API key in Account -> API Keys, or set NVIDIA_API_KEY in Appwrite.',
      },
      400,
      corsHeaders
    );
  }

  const effectiveKeys = keyPool.length > 0 ? keyPool : [''];

  // 1. Live upstream model catalog (rotates across user's key pool on 401/403/429)
  if (wantsModels) {
    try {
      let lastStatus = 502;
      let lastErr = 'Failed to fetch models from upstream.';
      for (let i = 0; i < effectiveKeys.length; i += 1) {
        const key = effectiveKeys[i];
        const authHeaders = key ? { Authorization: `Bearer ${key}` } : {};
        const modelsRes = await fetch(`${upstream.baseUrl}/models`, {
          method: 'GET',
          headers: {
            ...authHeaders,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
        });
        const { data: modelsData, rawText } = await readUpstreamJsonSafe(modelsRes);
        if (!modelsRes.ok) {
          lastStatus = modelsRes.status;
          lastErr = extractUpstreamError(
            modelsData,
            rawText,
            `Failed to fetch models (HTTP ${modelsRes.status}).`
          );
          if (
            ROTATABLE_UPSTREAM_STATUSES.has(modelsRes.status) &&
            i + 1 < effectiveKeys.length
          ) {
            log(`Models key #${i + 1} returned HTTP ${modelsRes.status}; rotating to next key.`);
            continue;
          }
          return res.json({ error: lastErr }, modelsRes.status, corsHeaders);
        }
        if (!modelsData) {
          return res.json(
            { error: 'Upstream returned a non-JSON response for models.' },
            502,
            corsHeaders
          );
        }
        return res.json(modelsData, 200, corsHeaders);
      }
      return res.json({ error: lastErr }, lastStatus, corsHeaders);
    } catch (err) {
      if (isTimeoutError(err)) {
        error('Timeout fetching upstream models');
        return res.json(
          { error: 'Upstream AI provider timed out while fetching models.' },
          504,
          corsHeaders
        );
      }
      error(err?.message || 'Error fetching upstream models');
      return res.json(
        { error: 'Upstream error while contacting AI models endpoint.' },
        502,
        corsHeaders
      );
    }
  }

  // 2. Chat Completions
  if (req.method !== 'POST') {
    return res.json({ error: 'Method not allowed.' }, 405, corsHeaders);
  }

  const rawModel =
    typeof payload.model === 'string' && payload.model.trim()
      ? payload.model.trim()
      : DEFAULT_MODEL;
  if (!SAFE_MODEL_RE.test(rawModel)) {
    return res.json({ error: 'Invalid model identifier.' }, 400, corsHeaders);
  }

  const validatedMessages = sanitizeMessages(payload.messages);
  if (!validatedMessages.ok) {
    return res.json({ error: validatedMessages.error }, 400, corsHeaders);
  }

  const temperature =
    typeof payload.temperature === 'number' && Number.isFinite(payload.temperature)
      ? Math.min(2, Math.max(0, payload.temperature))
      : 0.6;
  const maxTokens =
    typeof payload.max_tokens === 'number' && Number.isFinite(payload.max_tokens)
      ? Math.min(16384, Math.max(64, Math.floor(payload.max_tokens)))
      : 2048;

  const canStream =
    payload.stream === true && typeof res.sendStream === 'function';
  const chatTimeoutMs = resolveChatTimeoutMs();
  const reasoningOptions = sanitizeReasoningOptions(payload);
  const baseRequestBody = {
    model: rawModel,
    messages: validatedMessages.messages,
    temperature,
    max_tokens: maxTokens,
    stream: canStream,
  };
  const sendUpstreamChat = (bodyObj, apiKey, signal) =>
    fetch(`${upstream.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: canStream
          ? 'text/event-stream, application/json'
          : 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(bodyObj),
      signal,
    });

  let streamHandedOff = false;
  const watchdog = createIdleAbortWatchdog(chatTimeoutMs);
  try {
    let upstreamRes = null;
    for (let i = 0; i < effectiveKeys.length; i += 1) {
      const activeKey = effectiveKeys[i];
      watchdog.touch();
      upstreamRes = await sendUpstreamChat(
        reasoningOptions.hasExtras
          ? { ...baseRequestBody, ...reasoningOptions.extras }
          : baseRequestBody,
        activeKey,
        watchdog.signal
      );

      if (!upstreamRes.ok) {
        const { data, rawText } = await readUpstreamJsonSafe(upstreamRes);
        const errMsg = extractUpstreamError(
          data,
          rawText,
          `Upstream AI request failed (HTTP ${upstreamRes.status}).`
        );

        if (
          ROTATABLE_UPSTREAM_STATUSES.has(upstreamRes.status) &&
          i + 1 < effectiveKeys.length
        ) {
          log(`API key #${i + 1} returned HTTP ${upstreamRes.status}; failing over to key #${i + 2}.`);
          continue;
        }

        if (
          reasoningOptions.hasExtras &&
          (upstreamRes.status === 400 || upstreamRes.status === 422) &&
          UNSUPPORTED_REASONING_PARAM_RE.test(errMsg)
        ) {
          log(`Upstream rejected optional reasoning params for ${rawModel}; retrying without them.`);
          watchdog.touch();
          upstreamRes = await sendUpstreamChat(baseRequestBody, activeKey, watchdog.signal);
          if (!upstreamRes.ok) {
            const retryParsed = await readUpstreamJsonSafe(upstreamRes);
            log(`Upstream AI retry returned HTTP ${upstreamRes.status}`);
            return res.json(
              {
                error: extractUpstreamError(
                  retryParsed.data,
                  retryParsed.rawText,
                  `Upstream AI request failed (HTTP ${upstreamRes.status}).`
                ),
              },
              upstreamRes.status,
              corsHeaders
            );
          }
          break;
        }

        log(`Upstream AI returned HTTP ${upstreamRes.status}`);
        return res.json({ error: errMsg }, upstreamRes.status, corsHeaders);
      }

      break;
    }

    if (!upstreamRes) {
      return res.json({ error: 'No upstream response received.' }, 502, corsHeaders);
    }

    const contentType = upstreamRes.headers.get('content-type') || '';
    if (canStream && upstreamRes.body && contentType.includes('text/event-stream')) {
      watchdog.touch();
      streamHandedOff = true;
      return res.sendStream(
        forwardTextStream(upstreamRes.body, {
          idleTimeoutMs: chatTimeoutMs,
          onChunk: watchdog.touch,
          onFinish: watchdog.clear,
          onError: (err) => error(err?.message || 'Upstream stream error'),
        }),
        200,
        {
          ...corsHeaders,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        }
      );
    }

    const { data } = await readUpstreamJsonSafe(upstreamRes);
    if (!data) {
      return res.json(
        { error: 'Upstream returned an unexpected non-JSON response.' },
        502,
        corsHeaders
      );
    }

    return res.json(data, 200, corsHeaders);
  } catch (err) {
    if (isTimeoutError(err) || isTimeoutError(watchdog.signal.reason)) {
      error(`Upstream chat request timed out after ${chatTimeoutMs}ms`);
      return res.json(
        { error: 'Upstream AI provider timed out. Try again, lower effort, or disable Thinking.' },
        504,
        corsHeaders
      );
    }
    error(err?.message || 'Unexpected proxy error');
    return res.json(
      { error: 'Unexpected error communicating with upstream AI provider.' },
      502,
      corsHeaders
    );
  } finally {
    if (!streamHandedOff) {
      watchdog.clear();
    }
  }
};
