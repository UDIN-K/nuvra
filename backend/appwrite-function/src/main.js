// Appwrite Function (Node.js 18+) — NVIDIA NIM / OpenAI-Compatible AI Proxy
// Environment Variables in Appwrite Console:
//   NVIDIA_API_KEY       = nvapi-xxxxxxxxxxxxxxxx (Required unless UPSTREAM_API_KEY is set)
//   UPSTREAM_API_KEY     = optional alternative upstream API key (fallback to NVIDIA_API_KEY)
//   UPSTREAM_BASE_URL    = optional https://.../v1 endpoint (default: https://integrate.api.nvidia.com/v1)
//   UPSTREAM_TIMEOUT_MS  = optional upstream timeout in ms, clamped 5000..120000 (default: 55000)
//   ALLOWED_ORIGIN       = https://yourdomain.com (Comma-separated origins; avoid * in production)
//   PROXY_SECRET         = optional shared secret expected in X-Proxy-Secret header
//   ALLOW_LOCAL_UPSTREAM = set to "true" only when routing to a trusted local OpenAI-compatible server

import { createHash, timingSafeEqual } from 'node:crypto';
import net from 'node:net';

const DEFAULT_UPSTREAM_BASE_URL = 'https://integrate.api.nvidia.com/v1';
const DEFAULT_MODEL = 'meta/llama-3.3-70b-instruct';
const MODELS_TIMEOUT_MS = 15_000;
const DEFAULT_CHAT_TIMEOUT_MS = 55_000;
const MIN_TIMEOUT_MS = 5_000;
const MAX_TIMEOUT_MS = 120_000;
const MAX_MESSAGES = 100;
const MAX_TEXT_LENGTH = 400_000;
const MAX_CONTENT_PARTS = 20;
const MAX_IMAGES_PER_REQUEST = 6;
const MAX_IMAGE_DATA_URL_LENGTH = 6_000_000;

const ALLOWED_ROLES = new Set(['system', 'user', 'assistant']);
const ALLOWED_REASONING_EFFORTS = new Set(['none', 'low', 'medium', 'high', 'xhigh', 'max']);
const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_MODEL_RE = /^[^\s\x00-\x1f]{1,200}$/;
const UNSUPPORTED_REASONING_PARAM_RE =
  /chat_template_kwargs|reasoning_effort|extra[_ ]inputs|extra_forbidden|unrecognized|unknown field|additional properties|not permitted/i;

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

function resolveUpstreamBaseUrl() {
  const raw = (process.env.UPSTREAM_BASE_URL || '').trim();
  const allowLocal = (process.env.ALLOW_LOCAL_UPSTREAM || '').trim().toLowerCase() === 'true';
  if (!raw) {
    return { ok: true, baseUrl: DEFAULT_UPSTREAM_BASE_URL };
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'Server misconfigured: invalid UPSTREAM_BASE_URL.' };
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return { ok: false, error: 'Server misconfigured: invalid UPSTREAM_BASE_URL.' };
  }

  const isHttps = parsed.protocol === 'https:';
  const isHttp = parsed.protocol === 'http:';
  if (!isHttps && !(allowLocal && isHttp)) {
    return { ok: false, error: 'Server misconfigured: UPSTREAM_BASE_URL must use HTTPS.' };
  }

  if (!allowLocal && isBlockedHost(parsed.hostname)) {
    return {
      ok: false,
      error: 'Server misconfigured: UPSTREAM_BASE_URL host is not allowed.',
    };
  }

  return { ok: true, baseUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
}

function resolveChatTimeoutMs() {
  const raw = Number(process.env.UPSTREAM_TIMEOUT_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_CHAT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(raw)));
}

function resolveCorsHeaders(req) {
  const rawAllowed = (process.env.ALLOWED_ORIGIN || '').trim();
  const requestOrigin = getHeader(req.headers, 'origin');

  let allowOrigin = '';
  if (!rawAllowed || rawAllowed === '*') {
    allowOrigin = '*';
  } else {
    const list = rawAllowed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (requestOrigin && list.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else if (list.length > 0) {
      allowOrigin = list[0];
    }
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Appwrite-Project, X-Proxy-Secret',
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

async function* forwardTextStream(body, onError) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (chunk) yield chunk;
    }
    const tail = decoder.decode();
    if (tail) yield tail;
  } catch (err) {
    if (typeof onError === 'function') onError(err);
    const msg = isTimeoutError(err)
      ? 'Upstream AI provider timed out while streaming.'
      : 'Stream interrupted by upstream AI provider.';
    yield `data: ${JSON.stringify({ error: { message: msg } })}\n\n`;
  } finally {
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

  const requiredProxySecret = (process.env.PROXY_SECRET || '').trim();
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

  if (req.method === 'GET' && !wantsModels) {
    return res.json(
      {
        ok: true,
        service: 'nuvra-appwrite-ai-proxy',
        supportsModels: true,
        supportsVision: true,
        supportsReasoning: true,
        supportsStreaming: typeof res.sendStream === 'function',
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

  const apiKey = (
    process.env.UPSTREAM_API_KEY ||
    process.env.NVIDIA_API_KEY ||
    ''
  ).trim();
  const isCustomUpstream = Boolean((process.env.UPSTREAM_BASE_URL || '').trim());
  const allowLocal = (process.env.ALLOW_LOCAL_UPSTREAM || '').trim().toLowerCase() === 'true';

  if (!apiKey && !(isCustomUpstream && allowLocal)) {
    error('Missing NVIDIA_API_KEY / UPSTREAM_API_KEY environment variable');
    return res.json(
      {
        error:
          'Server misconfigured: NVIDIA_API_KEY (or UPSTREAM_API_KEY) is not set in Appwrite.',
      },
      500,
      corsHeaders
    );
  }

  const authHeaders = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

  // 1. Live upstream model catalog
  if (wantsModels) {
    try {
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
        return res.json(
          {
            error: extractUpstreamError(
              modelsData,
              rawText,
              `Failed to fetch models (HTTP ${modelsRes.status}).`
            ),
          },
          modelsRes.status,
          corsHeaders
        );
      }
      if (!modelsData) {
        return res.json(
          { error: 'Upstream returned a non-JSON response for models.' },
          502,
          corsHeaders
        );
      }
      return res.json(modelsData, 200, corsHeaders);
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
  const sendUpstreamChat = (bodyObj) =>
    fetch(`${upstream.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: canStream
          ? 'text/event-stream, application/json'
          : 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify(bodyObj),
      signal: AbortSignal.timeout(chatTimeoutMs),
    });

  try {
    let upstreamRes = await sendUpstreamChat(
      reasoningOptions.hasExtras
        ? { ...baseRequestBody, ...reasoningOptions.extras }
        : baseRequestBody
    );

    if (!upstreamRes.ok) {
      const { data, rawText } = await readUpstreamJsonSafe(upstreamRes);
      const errMsg = extractUpstreamError(
        data,
        rawText,
        `Upstream AI request failed (HTTP ${upstreamRes.status}).`
      );
      if (
        reasoningOptions.hasExtras &&
        (upstreamRes.status === 400 || upstreamRes.status === 422) &&
        UNSUPPORTED_REASONING_PARAM_RE.test(errMsg)
      ) {
        log(`Upstream rejected optional reasoning params for ${rawModel}; retrying without them.`);
        upstreamRes = await sendUpstreamChat(baseRequestBody);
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
      } else {
        log(`Upstream AI returned HTTP ${upstreamRes.status}`);
        return res.json({ error: errMsg }, upstreamRes.status, corsHeaders);
      }
    }

    const contentType = upstreamRes.headers.get('content-type') || '';
    if (canStream && upstreamRes.body && contentType.includes('text/event-stream')) {
      return res.sendStream(
        forwardTextStream(upstreamRes.body, (err) =>
          error(err?.message || 'Upstream stream error')
        ),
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
    if (isTimeoutError(err)) {
      error(`Upstream chat request timed out after ${chatTimeoutMs}ms`);
      return res.json(
        { error: 'Upstream AI provider timed out. Try again or shorten the prompt.' },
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
  }
};
