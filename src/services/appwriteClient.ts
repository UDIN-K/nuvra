import { AI_MODES, EFFORT_LEVELS, NVIDIA_MODELS, RESPONSE_STYLES } from '../data/models';
import type {
  AiModeId,
  AppwriteConfig,
  ChatMessage,
  EffortLevel,
  HermesSkill,
  NvidiaModel,
  ResponseStyleId,
  WebSearchResult,
} from '../types/chat';
import {
  buildReasoningPayloadExtras,
  enrichModel,
  isVisionModelId,
  resolveModelCapabilities,
  type RawModelMetadata,
  type ResolvedModelCapabilities,
} from '../utils/modelCapabilities';
import { buildCombinedSystemPrompt } from '../utils/skillParser';
import {
  formatWebSearchContext,
  sanitizeWebUrl,
} from '../utils/webSearch';

export interface ConfigValidationResult {
  valid: boolean;
  errors: Partial<Record<'functionUrl' | 'endpoint' | 'projectId' | 'functionId', string>>;
}

export function validateAppwriteConfig(config: AppwriteConfig): ConfigValidationResult {
  const errors: ConfigValidationResult['errors'] = {};

  if (config.mode === 'function-url') {
    const url = config.functionUrl.trim();
    if (!url) {
      errors.functionUrl = 'Appwrite Function URL is required.';
    } else if (!/^https?:\/\/.+/i.test(url)) {
      errors.functionUrl = 'Enter a valid http:// or https:// Appwrite Function domain URL.';
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  if (config.mode === 'appwrite-sdk') {
    const endpoint = config.endpoint.trim();
    const projectId = config.projectId.trim();
    const functionId = config.functionId.trim();

    if (!endpoint || !/^https?:\/\/.+/i.test(endpoint)) {
      errors.endpoint = 'Valid Appwrite API endpoint is required (e.g. https://cloud.appwrite.io/v1).';
    }
    if (!projectId) {
      errors.projectId = 'Appwrite Project ID is required.';
    }
    if (!functionId) {
      errors.functionId = 'Appwrite Function ID is required.';
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  return { valid: true, errors };
}

export type NvidiaContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type NvidiaMessageContent = string | NvidiaContentPart[];

export interface NvidiaChatPayload {
  model: string;
  messages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: NvidiaMessageContent;
  }>;
  temperature: number;
  max_tokens: number;
  stream: boolean;
  reasoning_effort?: 'low' | 'medium' | 'high';
  chat_template_kwargs?: {
    enable_thinking?: boolean;
    thinking?: boolean;
  };
}

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function isSafeImageDataUrl(url: string | undefined): url is string {
  return typeof url === 'string' && SAFE_IMAGE_DATA_URL_RE.test(url.trim());
}

export { isVisionModelId };

function getProxySecretHeader(config: AppwriteConfig): Record<string, string> {
  const secret = config.proxySecret?.trim();
  return secret ? { 'X-Proxy-Secret': secret } : {};
}

export function formatAppwriteFetchError(
  err: unknown,
  targetUrl: string,
  browserOrigin = typeof window !== 'undefined' ? window.location?.origin || '' : ''
): string {
  const raw =
    err instanceof Error ? err.message : String(err || 'Network error reaching Appwrite.');
  if (/networkerror|failed to fetch|load failed|cors/i.test(raw)) {
    const cleanTarget = targetUrl.trim() || 'Appwrite';
    const originHint = browserOrigin
      ? ` Add "${browserOrigin}" to ALLOWED_ORIGIN in Appwrite Function Variables (comma-separated, e.g. https://yourdomain.com,${browserOrigin}).`
      : ' Check that ALLOWED_ORIGIN in Appwrite Function Variables includes your frontend origin.';
    return `CORS / Network blocked reaching ${cleanTarget}.${originHint}`;
  }
  return raw || 'Network error reaching Appwrite.';
}

export interface UserAuthHeadersInput {
  authToken?: string;
  clientApiKeys?: string[];
}

function getUserAuthHeaders(auth?: UserAuthHeadersInput): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = auth?.authToken?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (Array.isArray(auth?.clientApiKeys) && auth.clientApiKeys.length > 0) {
    const clean = auth.clientApiKeys
      .map((k) => k.trim())
      .filter(Boolean)
      .slice(0, 10);
    if (clean.length > 0) {
      headers['X-Upstream-Api-Key'] = clean.join(',');
    }
  }
  return headers;
}

export function buildNvidiaPayload(
  messages: ChatMessage[],
  systemPrompt: string,
  model: string,
  temperature: number,
  maxTokens: number,
  stream: boolean
): NvidiaChatPayload {
  const formatted: NvidiaChatPayload['messages'] = [];
  if (systemPrompt.trim()) {
    formatted.push({ role: 'system', content: systemPrompt.trim() });
  }

  for (const msg of messages) {
    if (msg.role === 'system') continue;
    let textContent = msg.content;
    const imageParts: NvidiaContentPart[] = [];

    if (msg.attachments && msg.attachments.length > 0) {
      const textBlocks: string[] = [];
      for (const f of msg.attachments) {
        if (f.kind === 'image') {
          if (isSafeImageDataUrl(f.dataUrl)) {
            imageParts.push({
              type: 'image_url',
              image_url: { url: f.dataUrl.trim() },
            });
          } else {
            textBlocks.push(
              `[Image attached earlier: ${f.name} — preview not stored after reload]`
            );
          }
          continue;
        }
        textBlocks.push(`[Attached file: ${f.name}]\n\`\`\`\n${f.content}\n\`\`\``);
      }
      if (textBlocks.length > 0) {
        const joined = textBlocks.join('\n\n');
        textContent = textContent ? `${textContent}\n\n${joined}` : joined;
      }
    }

    if (imageParts.length > 0) {
      const parts: NvidiaContentPart[] = [];
      if (textContent) {
        parts.push({ type: 'text', text: textContent });
      }
      parts.push(...imageParts);
      formatted.push({ role: msg.role, content: parts });
    } else {
      formatted.push({ role: msg.role, content: textContent });
    }
  }

  return {
    model,
    messages: formatted,
    temperature,
    max_tokens: maxTokens,
    stream,
  };
}

export interface PreparedRequest {
  url: string;
  init: RequestInit;
}

export function prepareAppwriteRequest(
  config: AppwriteConfig,
  payload: NvidiaChatPayload,
  signal?: AbortSignal,
  userAuth?: UserAuthHeadersInput
): PreparedRequest {
  const secretHeader = getProxySecretHeader(config);
  const userHeaders = getUserAuthHeaders(userAuth);

  if (config.mode === 'function-url') {
    return {
      url: config.functionUrl.trim(),
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          ...secretHeader,
          ...userHeaders,
        },
        body: JSON.stringify(payload),
        signal,
      },
    };
  }

  // Appwrite Client Execution REST endpoint:
  // POST {endpoint}/functions/{functionId}/executions
  const base = config.endpoint.trim().replace(/\/+$/, '');
  const fnId = encodeURIComponent(config.functionId.trim());
  return {
    url: `${base}/functions/${fnId}/executions`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Appwrite-Project': config.projectId.trim(),
      },
      body: JSON.stringify({
        body: JSON.stringify({ ...payload, stream: false }),
        async: false,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...secretHeader,
          ...userHeaders,
        },
      }),
      signal,
    },
  };
}

export interface ParsedCompletionChunk {
  contentDelta: string;
  reasoningDelta: string;
  done: boolean;
  error?: string;
}

/**
 * Parses a single SSE data line from NVIDIA NIM / OpenAI-compatible streaming responses.
 */
export function parseSseLine(line: string): ParsedCompletionChunk {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.startsWith('data:')) {
    return { contentDelta: '', reasoningDelta: '', done: false };
  }

  const dataStr = trimmed.slice(5).trim();
  if (dataStr === '[DONE]') {
    return { contentDelta: '', reasoningDelta: '', done: true };
  }

  try {
    const parsed = JSON.parse(dataStr);
    if (parsed?.error) {
      const errMsg =
        typeof parsed.error === 'string'
          ? parsed.error
          : typeof parsed.error?.message === 'string'
          ? parsed.error.message
          : 'Streaming error from AI provider.';
      return { contentDelta: '', reasoningDelta: '', done: true, error: errMsg };
    }
    const choice = parsed?.choices?.[0];
    const delta = choice?.delta || choice?.message || {};
    const reasoningDelta =
      typeof delta.reasoning_content === 'string'
        ? delta.reasoning_content
        : typeof delta.reasoning === 'string'
        ? delta.reasoning
        : '';
    return {
      contentDelta: typeof delta.content === 'string' ? delta.content : '',
      reasoningDelta,
      done: choice?.finish_reason === 'stop',
    };
  } catch {
    return { contentDelta: '', reasoningDelta: '', done: false };
  }
}

/**
 * Extracts assistant content & optional reasoning from either:
 * - Direct NVIDIA NIM JSON (`choices[0].message.content`)
 * - Appwrite Execution wrapper (`{ responseBody: "...", responseStatusCode: 200 }`)
 * - Simple `{ reply / text / content }` JSON
 */
export function extractCompletionFromJson(raw: unknown): {
  content: string;
  reasoning: string;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { content: '', reasoning: '', error: 'Empty response from Appwrite.' };
  }

  const obj = raw as Record<string, unknown>;

  // Unwrap Appwrite Execution envelope if present
  if (typeof obj.responseBody === 'string') {
    const statusCode = typeof obj.responseStatusCode === 'number' ? obj.responseStatusCode : 200;
    let inner: unknown = null;
    try {
      inner = JSON.parse(obj.responseBody);
    } catch {
      if (statusCode >= 400) {
        return { content: '', reasoning: '', error: obj.responseBody || `Appwrite function error (${statusCode})` };
      }
      return { content: obj.responseBody, reasoning: '' };
    }
    if (statusCode >= 400) {
      const innerObj = inner as Record<string, unknown>;
      return {
        content: '',
        reasoning: '',
        error: String(innerObj?.error || obj.errors || `Appwrite function returned HTTP ${statusCode}`),
      };
    }
    return extractCompletionFromJson(inner);
  }

  if (typeof obj.error === 'string') {
    return { content: '', reasoning: '', error: obj.error };
  }

  const choices = obj.choices as
    | Array<{ message?: { content?: string; reasoning_content?: string; reasoning?: string } }>
    | undefined;
  if (Array.isArray(choices) && choices[0]?.message) {
    return {
      content: choices[0].message.content || '',
      reasoning:
        choices[0].message.reasoning_content || choices[0].message.reasoning || '',
    };
  }

  if (typeof obj.reply === 'string') {
    return { content: obj.reply, reasoning: '' };
  }
  if (typeof obj.content === 'string') {
    return { content: obj.content, reasoning: '' };
  }
  if (typeof obj.text === 'string') {
    return { content: obj.text, reasoning: '' };
  }

  return { content: JSON.stringify(obj, null, 2), reasoning: '' };
}

export interface StreamHandlers {
  onDelta: (fullContent: string, fullReasoning: string) => void;
  signal?: AbortSignal;
}

export async function testAppwriteConnection(config: AppwriteConfig): Promise<{
  ok: boolean;
  message: string;
}> {
  const validation = validateAppwriteConfig(config);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid configuration.';
    return { ok: false, message: firstError };
  }

  const secretHeader = getProxySecretHeader(config);

  try {
    if (config.mode === 'function-url') {
      const res = await fetch(config.functionUrl.trim(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...secretHeader,
        },
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          message: errData?.error || `Endpoint responded with HTTP ${res.status}.`,
        };
      }
      return { ok: true, message: `Connected cleanly to Appwrite Function (HTTP ${res.status}).` };
    }

    const base = config.endpoint.trim().replace(/\/+$/, '');
    const fnId = encodeURIComponent(config.functionId.trim());
    const res = await fetch(`${base}/functions/${fnId}/executions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Appwrite-Project': config.projectId.trim(),
      },
      body: JSON.stringify({
        body: JSON.stringify({ ping: true }),
        async: false,
        method: 'GET',
        headers: secretHeader,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        ok: false,
        message: (errData as { message?: string })?.message || `Appwrite API returned HTTP ${res.status}.`,
      };
    }

    const execData = (await res.json().catch(() => null)) as {
      responseStatusCode?: number;
      responseBody?: string;
    } | null;
    if (
      execData &&
      typeof execData.responseStatusCode === 'number' &&
      execData.responseStatusCode >= 400
    ) {
      let innerMsg = `Appwrite function returned HTTP ${execData.responseStatusCode}.`;
      if (typeof execData.responseBody === 'string') {
        try {
          const parsed = JSON.parse(execData.responseBody) as { error?: string };
          if (parsed?.error) innerMsg = parsed.error;
        } catch {
          if (execData.responseBody.trim()) {
            innerMsg = execData.responseBody.slice(0, 200);
          }
        }
      }
      return { ok: false, message: innerMsg };
    }

    return { ok: true, message: 'Appwrite Execution API reachable and Project/Function accepted.' };
  } catch (err) {
    const targetUrl =
      config.mode === 'function-url' ? config.functionUrl.trim() : config.endpoint.trim();
    return {
      ok: false,
      message: formatAppwriteFetchError(err, targetUrl),
    };
  }
}

export interface FetchModelsResult {
  models: NvidiaModel[];
  fromLive: boolean;
  error?: string;
}

function formatModelDisplayName(modelId: string): string {
  const known = NVIDIA_MODELS.find((m) => m.id === modelId);
  if (known) return known.name;
  const parts = modelId.split('/');
  const slug = parts[parts.length - 1] || modelId;
  return slug
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Parses OpenAI/NVIDIA NIM `/v1/models` JSON (direct or wrapped in Appwrite Execution `responseBody`).
 */
export function parseNvidiaModelsResponse(raw: unknown): {
  models: NvidiaModel[];
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { models: [], error: 'Empty models response from Appwrite.' };
  }

  const obj = raw as Record<string, unknown>;

  if (typeof obj.responseBody === 'string') {
    const statusCode = typeof obj.responseStatusCode === 'number' ? obj.responseStatusCode : 200;
    try {
      const inner = JSON.parse(obj.responseBody);
      if (statusCode >= 400) {
        return {
          models: [],
          error: String((inner as Record<string, unknown>)?.error || `Appwrite error (${statusCode})`),
        };
      }
      return parseNvidiaModelsResponse(inner);
    } catch {
      return { models: [], error: obj.responseBody || 'Invalid JSON from Appwrite Function.' };
    }
  }

  if (typeof obj.error === 'string') {
    return { models: [], error: obj.error };
  }

  const rawList = Array.isArray(obj.data)
    ? obj.data
    : Array.isArray(obj.models)
    ? obj.models
    : [];

  const seen = new Set<string>();
  const models: NvidiaModel[] = [];

  for (const item of rawList) {
    const id =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
        ? (item as { id: string }).id
        : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);

    const metadata =
      item && typeof item === 'object' ? (item as RawModelMetadata) : undefined;
    const curated = NVIDIA_MODELS.find((m) => m.id === id);
    if (curated) {
      models.push(enrichModel(curated, metadata));
      continue;
    }

    const owner =
      item && typeof item === 'object' && typeof (item as { owned_by?: unknown }).owned_by === 'string'
        ? (item as { owned_by: string }).owned_by
        : id.includes('/')
        ? id.split('/')[0]
        : 'NVIDIA NIM';

    models.push(
      enrichModel(
        {
          id,
          name: formatModelDisplayName(id),
          provider: `${owner} via upstream proxy`,
          contextWindow: 'Live',
          description: `Live model fetched from upstream provider (${id}).`,
          speedTag: 'Live',
        },
        metadata
      )
    );
  }

  // Keep curated models first in order, followed by additional live models alphabetically
  const curatedIds = new Set(NVIDIA_MODELS.map((m) => m.id));
  models.sort((a, b) => {
    const aCur = curatedIds.has(a.id);
    const bCur = curatedIds.has(b.id);
    if (aCur && !bCur) return -1;
    if (!aCur && bCur) return 1;
    return a.name.localeCompare(b.name);
  });

  return { models };
}

export async function fetchAvailableModels(
  config: AppwriteConfig,
  userAuth?: UserAuthHeadersInput
): Promise<FetchModelsResult> {
  const validation = validateAppwriteConfig(config);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid Appwrite configuration.';
    return { models: NVIDIA_MODELS, fromLive: false, error: firstError };
  }

  const secretHeader = getProxySecretHeader(config);
  const userHeaders = getUserAuthHeaders(userAuth);

  try {
    let response: Response;

    if (config.mode === 'function-url') {
      response = await fetch(config.functionUrl.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...secretHeader,
          ...userHeaders,
        },
        body: JSON.stringify({ action: 'models' }),
      });

      if (response.status === 405) {
        const sep = config.functionUrl.includes('?') ? '&' : '?';
        response = await fetch(`${config.functionUrl.trim()}${sep}action=models`, {
          method: 'GET',
          headers: { Accept: 'application/json', ...secretHeader, ...userHeaders },
        });
      }
    } else {
      const base = config.endpoint.trim().replace(/\/+$/, '');
      const fnId = encodeURIComponent(config.functionId.trim());
      response = await fetch(`${base}/functions/${fnId}/executions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Appwrite-Project': config.projectId.trim(),
        },
        body: JSON.stringify({
          body: JSON.stringify({ action: 'models' }),
          async: false,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...secretHeader, ...userHeaders },
        }),
      });
    }

    if (!response.ok) {
      return {
        models: NVIDIA_MODELS,
        fromLive: false,
        error: `Failed to fetch models (HTTP ${response.status}).`,
      };
    }

    const json = await response.json();
    const parsed = parseNvidiaModelsResponse(json);
    if (parsed.error) {
      return { models: NVIDIA_MODELS, fromLive: false, error: parsed.error };
    }
    if (parsed.models.length === 0) {
      return {
        models: NVIDIA_MODELS,
        fromLive: false,
        error: 'Appwrite Function returned 0 models. Check that your Function handles action: "models".',
      };
    }

    return { models: parsed.models, fromLive: true };
  } catch (err) {
    const targetUrl =
      config.mode === 'function-url' ? config.functionUrl.trim() : config.endpoint.trim();
    return {
      models: NVIDIA_MODELS,
      fromLive: false,
      error: formatAppwriteFetchError(err, targetUrl),
    };
  }
}

export interface WebSearchResponse {
  query: string;
  results: WebSearchResult[];
  provider: 'duckduckgo';
  warning?: string;
}

export async function runDuckDuckGoSearch(
  config: AppwriteConfig,
  rawQuery: string,
  options: {
    maxResults?: number;
    signal?: AbortSignal;
    userAuth?: UserAuthHeadersInput;
  } = {}
): Promise<WebSearchResponse> {
  const query = rawQuery.replace(/\s+/g, ' ').trim().slice(0, 260);
  const maxResults = Math.min(8, Math.max(1, Math.floor(options.maxResults ?? 5)));
  if (query.length < 2) {
    return {
      query,
      results: [],
      provider: 'duckduckgo',
      warning: 'Search query was too short for web search.',
    };
  }

  const validation = validateAppwriteConfig(config);
  if (!validation.valid) {
    const firstError =
      Object.values(validation.errors)[0] || 'Invalid Appwrite configuration.';
    return {
      query,
      results: [],
      provider: 'duckduckgo',
      warning: firstError,
    };
  }

  const secretHeader = getProxySecretHeader(config);
  const userHeaders = getUserAuthHeaders(options.userAuth);

  try {
    let response: Response;
    if (config.mode === 'function-url') {
      response = await fetch(config.functionUrl.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...secretHeader,
          ...userHeaders,
        },
        body: JSON.stringify({
          action: 'web-search',
          query,
          maxResults,
        }),
        signal: options.signal,
      });
      if (response.status === 405) {
        const sep = config.functionUrl.includes('?') ? '&' : '?';
        response = await fetch(
          `${config.functionUrl.trim()}${sep}action=web-search&q=${encodeURIComponent(
            query
          )}&maxResults=${maxResults}`,
          {
            method: 'GET',
            headers: { Accept: 'application/json', ...secretHeader, ...userHeaders },
            signal: options.signal,
          }
        );
      }
    } else {
      const base = config.endpoint.trim().replace(/\/+$/, '');
      const fnId = encodeURIComponent(config.functionId.trim());
      response = await fetch(`${base}/functions/${fnId}/executions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Appwrite-Project': config.projectId.trim(),
        },
        body: JSON.stringify({
          body: JSON.stringify({ action: 'web-search', query, maxResults }),
          async: false,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...secretHeader,
            ...userHeaders,
          },
        }),
        signal: options.signal,
      });
    }

    if (!response.ok) {
      return {
        query,
        results: [],
        provider: 'duckduckgo',
        warning: `DuckDuckGo web search failed (HTTP ${response.status}). Redeploy your updated Appwrite Function if needed.`,
      };
    }

    const rawJson = await response.json().catch(() => null);
    let root = rawJson as Record<string, unknown> | null;
    if (root && typeof root.responseBody === 'string') {
      try {
        root = JSON.parse(root.responseBody) as Record<string, unknown>;
      } catch {
        root = null;
      }
    }
    if (!root || typeof root.error === 'string') {
      return {
        query,
        results: [],
        provider: 'duckduckgo',
        warning:
          (root && typeof root.error === 'string' && root.error) ||
          'DuckDuckGo web search returned an unexpected response.',
      };
    }

    const rawResults = Array.isArray(root.results) ? root.results : [];
    const results: WebSearchResult[] = [];
    for (const item of rawResults) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const url = sanitizeWebUrl(typeof obj.url === 'string' ? obj.url : '');
      const title = typeof obj.title === 'string' ? obj.title.trim() : '';
      const snippet = typeof obj.snippet === 'string' ? obj.snippet.trim() : '';
      if (!url || !title) continue;
      results.push({
        title,
        url,
        snippet: snippet || title,
        displayUrl:
          typeof obj.displayUrl === 'string' ? obj.displayUrl.trim() : undefined,
        source: 'duckduckgo',
      });
    }

    return {
      query: typeof root.query === 'string' && root.query.trim() ? root.query : query,
      results,
      provider: 'duckduckgo',
      warning:
        results.length === 0
          ? 'DuckDuckGo returned no web results for this query.'
          : undefined,
    };
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    return {
      query,
      results: [],
      provider: 'duckduckgo',
      warning:
        err instanceof Error
          ? `DuckDuckGo web search error: ${err.message}`
          : 'Network error running DuckDuckGo web search.',
    };
  }
}

export interface CompletionOptions {
  styleId?: ResponseStyleId;
  extendedThinking?: boolean;
  activeSkills?: HermesSkill[];
  aiMode?: AiModeId;
  effortLevel?: EffortLevel;
  modelCapabilities?: ResolvedModelCapabilities;
  userAuth?: UserAuthHeadersInput;
  webSearchQuery?: string;
  webSearchResults?: WebSearchResult[];
}

export interface EffectiveInferenceConfig {
  maxTokens: number;
  temperature: number;
  forceThinking: boolean;
}

export function resolveEffectiveInferenceConfig(
  effortLevel: EffortLevel | undefined,
  maxTokens: number,
  temperature: number
): EffectiveInferenceConfig {
  switch (effortLevel) {
    case 'low':
      return {
        maxTokens: Math.min(maxTokens, 1024),
        temperature: Math.min(temperature, 0.4),
        forceThinking: false,
      };
    case 'high':
      return {
        maxTokens: Math.max(maxTokens, 4096),
        temperature: Math.min(temperature, 0.5),
        forceThinking: true,
      };
    case 'max':
      return {
        maxTokens: Math.max(maxTokens, 8192),
        temperature: Math.min(temperature, 0.4),
        forceThinking: true,
      };
    case 'medium':
    default:
      return {
        maxTokens,
        temperature,
        forceThinking: false,
      };
  }
}

export class StreamCompletionError extends Error {
  partialContent: string;
  partialReasoning: string;
  isTimeout: boolean;

  constructor(
    message: string,
    partialContent = '',
    partialReasoning = '',
    isTimeout = /timed?\s*out|timeout/i.test(message)
  ) {
    super(message);
    this.name = 'StreamCompletionError';
    this.partialContent = partialContent;
    this.partialReasoning = partialReasoning;
    this.isTimeout = isTimeout;
  }
}

export async function readSseCompletionStream(
  body: ReadableStream<Uint8Array>,
  onDelta: (content: string, reasoning: string) => void,
  hasImages = false
): Promise<{ content: string; reasoning: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let reasoning = '';

  const processLine = (line: string) => {
    const chunk = parseSseLine(line);
    if (chunk.error) {
      throw new StreamCompletionError(
        formatCompletionError(chunk.error, hasImages),
        content,
        reasoning
      );
    }
    if (chunk.contentDelta || chunk.reasoningDelta) {
      content += chunk.contentDelta;
      reasoning += chunk.reasoningDelta;
      onDelta(content, reasoning);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        processLine(line);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split('\n')) {
        processLine(line);
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || err instanceof StreamCompletionError) {
      throw err;
    }
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Stream interrupted by upstream AI provider.';
    throw new StreamCompletionError(
      formatCompletionError(msg, hasImages),
      content,
      reasoning
    );
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore release error
    }
  }

  return { content, reasoning };
}

export async function runChatCompletion(
  config: AppwriteConfig,
  messages: ChatMessage[],
  systemPrompt: string,
  modelId: string,
  temperature: number,
  maxTokens: number,
  handlers: StreamHandlers,
  options: CompletionOptions = {}
): Promise<{ content: string; reasoning: string }> {
  const style = RESPONSE_STYLES.find((s) => s.id === options.styleId);
  const aiMode = AI_MODES.find((m) => m.id === (options.aiMode || 'standard'));
  const effort = EFFORT_LEVELS.find((e) => e.id === (options.effortLevel || 'medium'));
  const effectiveConfig = resolveEffectiveInferenceConfig(
    options.effortLevel,
    maxTokens,
    temperature
  );
  const curatedMatch = NVIDIA_MODELS.find((m) => m.id === modelId);
  const caps =
    options.modelCapabilities ?? resolveModelCapabilities(curatedMatch ?? modelId);
  const useExtendedThinking = !caps.supportsReasoning
    ? false
    : caps.reasoningMode === 'always'
    ? true
    : Boolean(options.extendedThinking);
  const reasoningExtras = buildReasoningPayloadExtras(
    caps,
    useExtendedThinking,
    options.effortLevel
  );

  const webSearchContext =
    options.webSearchResults && options.webSearchResults.length > 0
      ? formatWebSearchContext(
          options.webSearchQuery || '',
          options.webSearchResults
        )
      : '';

  const combinedSystemPrompt = buildCombinedSystemPrompt(
    systemPrompt,
    style?.instruction || '',
    useExtendedThinking && caps.reasoningProtocol === 'none',
    options.activeSkills || [],
    {
      aiModeLabel: aiMode?.name,
      aiModeInstruction: aiMode?.instruction,
      effortLabel: effort?.name,
      effortInstruction: effort?.instruction,
      reasoningDirective: reasoningExtras.systemDirective,
      webSearchContext,
    }
  );

  const validation = validateAppwriteConfig(config);
  if (!validation.valid) {
    const firstError = Object.values(validation.errors)[0] || 'Invalid Appwrite configuration.';
    throw new Error(firstError);
  }

  const payload = buildNvidiaPayload(
    messages,
    combinedSystemPrompt,
    modelId,
    effectiveConfig.temperature,
    effectiveConfig.maxTokens,
    config.mode === 'function-url'
  );
  if (reasoningExtras.reasoning_effort) {
    payload.reasoning_effort = reasoningExtras.reasoning_effort;
  }
  if (reasoningExtras.chat_template_kwargs) {
    payload.chat_template_kwargs = reasoningExtras.chat_template_kwargs;
  }
  const hasImages = payload.messages.some(
    (m) => Array.isArray(m.content) && m.content.some((p) => p.type === 'image_url')
  );
  const { url, init } = prepareAppwriteRequest(
    config,
    payload,
    handlers.signal,
    options.userAuth
  );

  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new Error(formatAppwriteFetchError(err, url));
  }
  if (!response.ok) {
    const errText = await response.text();
    let message = `Appwrite request failed (HTTP ${response.status})`;
    try {
      const parsed = JSON.parse(errText);
      message = parsed.error || parsed.message || message;
    } catch {
      if (errText) message = errText.slice(0, 200);
    }
    throw new Error(formatCompletionError(message, hasImages));
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/event-stream') && response.body) {
    return readSseCompletionStream(response.body, handlers.onDelta, hasImages);
  }

  const rawBody = await response.text();
  let json: unknown;
  try {
    json = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    throw new Error('Appwrite returned an unexpected non-JSON response.');
  }
  const extracted = extractCompletionFromJson(json);
  if (extracted.error) {
    throw new Error(formatCompletionError(extracted.error, hasImages));
  }
  handlers.onDelta(extracted.content, extracted.reasoning);
  return { content: extracted.content, reasoning: extracted.reasoning };
}

function formatCompletionError(message: string, hasImages: boolean): string {
  if (
    hasImages &&
    /image_url|multimodal|vision|does not support image|content.*(must be|expected).*string|invalid.*content.*type/i.test(
      message
    )
  ) {
    return `${message} — Tip: The selected model may not support image input. Switch to a vision-capable model such as Llama 3.2 90B Vision.`;
  }
  return message;
}

