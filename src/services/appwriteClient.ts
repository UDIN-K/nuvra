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
  parseDuckDuckGoInstantAnswer,
  sanitizeWebUrl,
} from '../utils/webSearch';

export interface ConfigValidationResult {
  valid: boolean;
  errors: Partial<Record<'functionUrl' | 'endpoint' | 'projectId' | 'functionId', string>>;
}

export function validateAppwriteConfig(config: AppwriteConfig): ConfigValidationResult {
  const errors: ConfigValidationResult['errors'] = {};

  if (config.mode === 'preview') {
    return { valid: true, errors };
  }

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

  if (config.mode === 'preview') {
    return { ok: true, message: 'Preview mode active — built-in deterministic simulation ready.' };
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
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error reaching Appwrite.',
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
  if (config.mode === 'preview') {
    return { models: NVIDIA_MODELS, fromLive: false };
  }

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
    return {
      models: NVIDIA_MODELS,
      fromLive: false,
      error: err instanceof Error ? err.message : 'Network error fetching NVIDIA models.',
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

  // Preview Mode: query DuckDuckGo's CORS-friendly Instant Answer JSON API
  if (config.mode === 'preview') {
    try {
      const iaUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(
        query
      )}&format=json&no_html=1&skip_disambig=1`;
      const res = await fetch(iaUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: options.signal,
      });
      if (!res.ok) {
        return {
          query,
          results: [],
          provider: 'duckduckgo',
          warning: `DuckDuckGo Instant Answer returned HTTP ${res.status}. Connect your Appwrite Function for full DuckDuckGo organic web results.`,
        };
      }
      const json = await res.json().catch(() => null);
      const results = parseDuckDuckGoInstantAnswer(json, maxResults);
      return {
        query,
        results,
        provider: 'duckduckgo',
        warning:
          results.length === 0
            ? 'Preview Mode uses DuckDuckGo Instant Answer API (encyclopedic/topic hits). Connect your Appwrite Function for full organic DuckDuckGo web results.'
            : undefined,
      };
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      return {
        query,
        results: [],
        provider: 'duckduckgo',
        warning:
          'Could not reach DuckDuckGo directly from this browser window. Connect your Appwrite Function for server-side DuckDuckGo web search.',
      };
    }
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

  if (config.mode === 'preview') {
    return simulateNvidiaPreviewStream(
      messages,
      modelId,
      handlers,
      {
        ...options,
        extendedThinking: useExtendedThinking,
        modelCapabilities: caps,
      },
      effectiveConfig
    );
  }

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

  const response = await fetch(url, init);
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
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    let reasoning = '';

    const processLine = (line: string) => {
      const chunk = parseSseLine(line);
      if (chunk.error) {
        throw new Error(formatCompletionError(chunk.error, hasImages));
      }
      if (chunk.contentDelta || chunk.reasoningDelta) {
        content += chunk.contentDelta;
        reasoning += chunk.reasoningDelta;
        handlers.onDelta(content, reasoning);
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
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // Ignore release error
      }
    }

    return { content, reasoning };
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

async function simulateNvidiaPreviewStream(
  messages: ChatMessage[],
  modelId: string,
  handlers: StreamHandlers,
  options: CompletionOptions = {},
  effectiveConfig: EffectiveInferenceConfig = {
    maxTokens: 2048,
    temperature: 0.6,
    forceThinking: false,
  }
): Promise<{ content: string; reasoning: string }> {
  const lastUser = [...messages].reverse().find((m) => m.role === 'user');
  const rawPrompt = lastUser?.content || '';
  const prompt = rawPrompt.toLowerCase();
  const hasAttachments = Boolean(lastUser?.attachments && lastUser.attachments.length > 0);
  const activeSkills = options.activeSkills || [];
  const aiModeId: AiModeId = options.aiMode || 'standard';
  const effortId: EffortLevel = options.effortLevel || 'medium';
  const modeObj = AI_MODES.find((m) => m.id === aiModeId) || AI_MODES[0];
  const effortObj = EFFORT_LEVELS.find((e) => e.id === effortId) || EFFORT_LEVELS[1];

  const caps =
    options.modelCapabilities ??
    resolveModelCapabilities(NVIDIA_MODELS.find((m) => m.id === modelId) ?? modelId);

  let reasoning = '';
  let reply = '';

  const previewReasoningActive =
    (caps.supportsReasoning &&
      (Boolean(options.extendedThinking) || caps.reasoningMode === 'always')) ||
    aiModeId !== 'standard' ||
    activeSkills.length > 0;

  if (previewReasoningActive) {
    const skillNote =
      activeSkills.length > 0
        ? `Loaded Hermes Skill(s): ${activeSkills.map((s) => `${s.slug} (${s.source})`).join(', ')}.`
        : '';

    const modeSteps =
      aiModeId === 'self-improve'
        ? [
            'Pass 1 (Candidate): Formulate baseline response covering primary user intent.',
            'Pass 2 (Self-Critique): Audit draft for missing edge cases, security assumptions, and clarity gaps.',
            'Pass 3 (Refinement): Synthesize hardened final response with explicit improvements.',
          ]
        : aiModeId === 'agentic-code'
        ? [
            'Step 1 (Contract & Types): Inspect data shapes, error boundaries, and dependency constraints.',
            'Step 2 (Implementation): Plan modular, placeholder-free code changes with safe defaults.',
            'Step 3 (Verification): Define concrete unit tests and runtime checks to confirm correctness.',
          ]
        : aiModeId === 'architect'
        ? [
            'Step 1 (Boundaries): Map client, Appwrite proxy, cPanel API, and upstream trust zones.',
            'Step 2 (Tradeoffs): Compare latency, streaming UX, operational cost, and failure modes.',
            'Step 3 (Decision): Recommend resilient architecture with explicit rollback strategy.',
          ]
        : aiModeId === 'research'
        ? [
            'Step 1 (Decompose): Break prompt into core sub-questions and testable hypotheses.',
            'Step 2 (Evaluate): Separate verified facts from assumptions and compare alternatives.',
            'Step 3 (Synthesize): Structure clear conclusions ranked by confidence.',
          ]
        : [
            '1. Parse user intent, active response style, and attachment context.',
            '2. Verify structural clarity: separate explanation, code artifacts, and actionable recommendations.',
            '3. Format output cleanly with Markdown headings, tables, or self-contained Artifacts when interactive UI is requested.',
          ];

    const extraEffortNote =
      effortId === 'high' || effortId === 'max'
        ? `Effort ${effortObj.name} (${effectiveConfig.maxTokens} tokens max, temp ${effectiveConfig.temperature.toFixed(1)}): Running multi-pass verification & edge-case checks.`
        : `Effort ${effortObj.name} (${effectiveConfig.maxTokens} tokens max, temp ${effectiveConfig.temperature.toFixed(1)}).`;

    reasoning = [
      `Mode: ${modeObj.name} · ${extraEffortNote}`,
      skillNote,
      ...modeSteps,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const wantsJsx =
    /\b(react|jsx|tsx|komponen react|react component)\b/i.test(prompt);
  const wantsMermaid =
    /\b(mermaid|flowchart|sequence|erd|mindmap|gantt|alur kerja)\b/i.test(prompt);
  const wantsSvg =
    /\b(svg|logo|vektor|vector|ikon|icon|ilustrasi|diagram)\b/i.test(prompt);
  const wantsHtml =
    /\b(pomodoro|timer|html|website|landing page|halaman web|kalkulator|calculator|widget|tombol|komponen ui|card)\b/i.test(
      prompt
    );
  const wantsDoc =
    /\b(pptx|powerpoint|slide|presentasi|excel|xlsx|spreadsheet|csv|pdf|docx|word|laporan|proposal)\b/i.test(
      prompt
    );
  const wantsMath =
    /\b(latex|katex|rumus|persamaan|integral|matematika|formula|quadratic|kuadrat)\b/i.test(
      prompt
    );

  const hasSearchResults =
    Array.isArray(options.webSearchResults) && options.webSearchResults.length > 0;

  if (hasSearchResults && options.webSearchResults) {
    const bulletSummary = options.webSearchResults
      .map(
        (item, idx) =>
          `- **[${idx + 1}] [${item.title}](${item.url})** — ${item.snippet}`
      )
      .join('\n');

    reply = `### DuckDuckGo Web Search Results · \`${options.webSearchQuery || rawPrompt}\`\n\n${bulletSummary}\n\n> **Preview Mode note**: The live DuckDuckGo results above are ready to be synthesized by \`${modelId}\`. Connect your **Appwrite Function URL** in the sidebar for full NVIDIA NIM synthesis with inline citations.`;
  } else if (activeSkills.length > 0 && !wantsJsx && !wantsMermaid && !wantsSvg && !wantsHtml && !wantsDoc && !wantsMath) {
    const primary = activeSkills[0];
    const skillListMd = activeSkills
      .map((s) => `- **${s.name}** (${s.source}) — ${s.description}`)
      .join('\n');

    if (primary.slug === 'hermes-security') {
      reply = `### Security Audit (${primary.name})\n\nActive Hermes Skill(s):\n${skillListMd}\n\n#### 1. Threat Model & Trust Boundaries\n- **Browser Static Client**: Untrusted environment; must never hold \`NVIDIA_API_KEY\` or Appwrite Admin keys.\n- **Appwrite Function Proxy**: Server-side boundary enforcing \`ALLOWED_ORIGIN\` CORS and forwarding sanitized \`messages\` to NVIDIA NIM.\n\n#### 2. Findings Summary\n| Severity | Area | Verification |\n| --- | --- | --- |\n| Low | CORS Header | Restrict \`ALLOWED_ORIGIN\` from \`*\` to your production Appwrite Sites domain before launch |\n| Verified Safe | Secret Isolation | \`NVIDIA_API_KEY\` stays exclusively inside Appwrite Function env vars |\n\n> Connect your Appwrite Function URL to run this skill against live code with \`${modelId}\`.`;
    } else if (primary.slug === 'ethos-explore') {
      reply = `### Agent Ethos Discovery (${primary.name})\n\nActive Hermes Skill(s):\n${skillListMd}\n\nI scanned your current studio context (static React client routing through Appwrite Functions to NVIDIA NIM). Before drafting \`ethos.md\`, let's lock down intent one question at a time:\n\n1. **Role**: In one concrete sentence, what primary job is your agent accountable for?\n\n*(Reply with the agent's Role and we'll clarify **Purpose & Outcomes**, **Principles**, and **Constraints** next.)*`;
    } else if (primary.slug === 'grill-me') {
      reply = `### Plan Stress-Test (${primary.name})\n\nActive Hermes Skill(s):\n${skillListMd}\n\nBefore writing implementation code for your request, let's challenge 3 critical assumptions:\n\n1. **Failure Mode**: What happens if the upstream NVIDIA NIM or Appwrite Function call times out mid-stream—should partial output remain editable or roll back?\n2. **State Ownership**: Which fields must persist across refreshes vs. stay ephemeral per session?\n3. **Boundary Input**: What is the largest payload or edge-case input you expect to reject cleanly?\n\n*(Answer these and I will output the hardened contract and implementation plan.)*`;
    } else if (primary.slug === 'dcf-model') {
      reply = `### DCF Valuation Framework (${primary.name})\n\nActive Hermes Skill(s):\n${skillListMd}\n\n#### 1. UFCF & Discounting Structure\n| Component | Formula / Driver | Notes |\n| --- | --- | --- |\n| **UFCF** | \`EBIT × (1 - t) + D&A - CapEx - ΔNWC\` | Unlevered cash flow to firm |\n| **WACC** | \`Ke × (E/V) + Kd × (1 - t) × (D/V)\` | CAPM Cost of Equity + after-tax Debt |\n| **Terminal Value** | Gordon Growth & EV/EBITDA cross-check | Verify implied perpetual growth <= GDP |\n\n> Share historical financials or connect your **Appwrite Function URL** to generate a full sensitivity grid with \`${modelId}\`.`;
    } else {
      const checklistLines = primary.instructions
        .split('\n')
        .filter((l) => /^\s*(\d+\.|-|\*)/.test(l))
        .slice(0, 5)
        .join('\n');

      reply = `### Executing with Hermes Skill: \`${primary.name}\`\n\n${skillListMd}\n\n#### Workflow Applied to Your Prompt\n> ${lastUser?.content || '(no prompt text)'}\n\n${checklistLines || 'Applying the active `SKILL.md` instructions cleanly to your request.'}\n\nWhen you connect your **Appwrite Function URL**, this full \`SKILL.md\` specification is automatically injected into the system prompt sent to \`${modelId}\` on **NVIDIA NIM**.`;
    }
  } else if (!hasAttachments && wantsJsx) {
    reply = `Berikut contoh komponen **React + TypeScript (TSX)** interaktif dengan **Tailwind CSS** dan ikon **lucide-react** yang langsung dikompilasi dan dipratinjau di sandbox — klik **Expand** untuk mencoba tampilan desktop/tablet/mobile:

\`\`\`tsx title="FocusChecklist.tsx"
import { useState } from 'react';
import { Check, Plus, RotateCcw, Trash2 } from 'lucide-react';

interface Task {
  id: number;
  label: string;
  done: boolean;
}

const INITIAL_TASKS: Task[] = [
  { id: 1, label: 'Siapkan endpoint Appwrite Function', done: true },
  { id: 2, label: 'Uji live preview React/TSX', done: false },
  { id: 3, label: 'Coba OCR pada PDF hasil scan', done: false },
];

export default function FocusChecklist() {
  const [tasks, setTasks] = useState<Task[]>(INITIAL_TASKS);
  const [draft, setDraft] = useState('');

  const completed = tasks.filter((t) => t.done).length;
  const pct = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    const label = draft.trim();
    if (!label) return;
    setTasks((prev) => [...prev, { id: Date.now(), label, done: false }]);
    setDraft('');
  };

  const toggle = (id: number) =>
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));

  const remove = (id: number) =>
    setTasks((prev) => prev.filter((t) => t.id !== id));

  return (
    <div className="min-h-full bg-zinc-50 p-5 text-zinc-900 dark:bg-[#111315] dark:text-zinc-100">
      <div className="mx-auto max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-[#16181B]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Sprint Checklist</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {completed} dari {tasks.length} selesai ({pct}%)
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTasks(INITIAL_TASKS)}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-300"
            style={{ width: pct + '%' }}
          />
        </div>

        <form onSubmit={addTask} className="mt-4 flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Tambah tugas baru..."
            className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm outline-none focus:border-emerald-500 dark:border-zinc-700 dark:bg-zinc-900"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            Add
          </button>
        </form>

        <ul className="mt-4 space-y-2">
          {tasks.map((task) => (
            <li
              key={task.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200/80 px-3 py-2 dark:border-zinc-800"
            >
              <button
                type="button"
                onClick={() => toggle(task.id)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-sm"
              >
                <span
                  className={
                    task.done
                      ? 'flex h-4 w-4 shrink-0 items-center justify-center rounded border border-emerald-600 bg-emerald-600 text-white'
                      : 'flex h-4 w-4 shrink-0 items-center justify-center rounded border border-zinc-300 dark:border-zinc-600'
                  }
                >
                  {task.done && <Check className="h-3 w-3" />}
                </span>
                <span className={task.done ? 'truncate text-zinc-400 line-through' : 'truncate'}>
                  {task.label}
                </span>
              </button>
              <button
                type="button"
                onClick={() => remove(task.id)}
                aria-label="Remove task"
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 dark:hover:bg-zinc-800"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
\`\`\``;
  } else if (!hasAttachments && wantsMath) {
    reply = `Berikut contoh **rumus kuadrat** dan **integral** yang dirender otomatis dengan **KaTeX** (inline maupun blok):

Untuk persamaan $ax^2 + bx + c = 0$ dengan \\(a \\neq 0\\), akar-akarnya adalah:

$$
x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}
$$

Diskriminan $\\Delta = b^2 - 4ac$ menentukan jumlah akar real, dan contoh integral tentu:

\\[\\int_0^1 x^2 \\, dx = \\frac{1}{3}\\]

Simbol mata uang biasa seperti $10 dan $20 (atau kisaran $10-$20) serta kode inline \`$not_math$\` tetap ditampilkan sebagai teks normal.

\`\`\`ts
export function solveQuadratic(a: number, b: number, c: number): number[] {
  const discriminant = b * b - 4 * a * c;
  if (a === 0 || discriminant < 0) return [];
  if (discriminant === 0) return [-b / (2 * a)];
  const root = Math.sqrt(discriminant);
  return [(-b - root) / (2 * a), (-b + root) / (2 * a)];
}
\`\`\``;
  } else if (!hasAttachments && wantsMermaid) {
    reply = `Berikut diagram alur **Mermaid** yang langsung dirender otomatis — klik **Expand** untuk zoom, ganti background, atau simpan sebagai **PNG / PDF**:

\`\`\`mermaid
flowchart LR
  U[Browser / Static SPA] -->|fetch JSON| F[Appwrite Function Proxy]
  F -->|Bearer NVIDIA_API_KEY| N[NVIDIA NIM API]
  N -->|Markdown / HTML / SVG| F
  F -->|Stream SSE| U
  U -->|Sandboxed iframe| P[Live Artifact Preview]
  U -->|Client-side engine| E[PDF / DOCX / PPTX / XLSX]
\`\`\``;
  } else if (!hasAttachments && wantsSvg && !prompt.includes('pomodoro') && !prompt.includes('timer') && !prompt.includes('html')) {
    reply = `Here is a crisp vector architecture diagram rendered directly in the sandboxed preview — use **Expand** for zoom, dark/light/grid canvas toggle, or **PNG / PDF** export:

\`\`\`svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 280" width="760" height="280">
  <title>Nuvra Studio Architecture</title>
  <rect width="760" height="280" rx="16" fill="#fafafa"/>
  <rect x="28" y="88" width="190" height="104" rx="12" fill="#ffffff" stroke="#d4d4d8" stroke-width="1.5"/>
  <text x="123" y="130" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="600" fill="#18181b">Static Web App</text>
  <text x="123" y="154" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#71717a">React + Vite</text>

  <line x1="218" y1="140" x2="280" y2="140" stroke="#059669" stroke-width="2"/>
  <polygon points="280,135 290,140 280,145" fill="#059669"/>

  <rect x="290" y="88" width="190" height="104" rx="12" fill="#ffffff" stroke="#059669" stroke-width="1.75"/>
  <text x="385" y="130" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="600" fill="#18181b">Appwrite Function</text>
  <text x="385" y="154" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#059669">Holds NVIDIA_API_KEY</text>

  <line x1="480" y1="140" x2="542" y2="140" stroke="#059669" stroke-width="2"/>
  <polygon points="542,135 552,140 542,145" fill="#059669"/>

  <rect x="552" y="88" width="180" height="104" rx="12" fill="#18181b"/>
  <text x="642" y="130" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" font-weight="600" fill="#ffffff">NVIDIA NIM API</text>
  <text x="642" y="154" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" fill="#a1a1aa">Llama 3.3 / DeepSeek R1</text>
</svg>
\`\`\``;
  } else if (!hasAttachments && wantsHtml) {
    reply = `Here is a self-contained interactive **Focus Timer** widget — try **Start / Reset** right in the live preview, or click **Expand** to test desktop/tablet/mobile widths.

\`\`\`html
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Focus Timer</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f4f4f5; color: #18181b; }
    .card { width: 320px; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 16px; padding: 28px; text-align: center; box-shadow: 0 8px 24px rgba(0,0,0,0.05); }
    .label { font-size: 12px; font-weight: 600; color: #059669; letter-spacing: 0.06em; text-transform: uppercase; }
    .clock { font-size: 54px; font-weight: 700; font-variant-numeric: tabular-nums; margin: 14px 0 22px; }
    .row { display: flex; gap: 10px; justify-content: center; }
    button { border: 1px solid #d4d4d8; background: #fff; color: #18181b; padding: 10px 18px; border-radius: 10px; font-weight: 600; cursor: pointer; }
    button.primary { background: #059669; border-color: #059669; color: #fff; }
  </style>
</head>
<body>
  <div class="card">
    <div class="label" id="mode">Focus Session</div>
    <div class="clock" id="clock">25:00</div>
    <div class="row">
      <button class="primary" id="toggle">Start</button>
      <button id="reset">Reset</button>
    </div>
  </div>
  <script>
    let seconds = 25 * 60;
    let timer = null;
    const clock = document.getElementById('clock');
    const toggle = document.getElementById('toggle');
    const render = () => {
      const m = String(Math.floor(seconds / 60)).padStart(2, '0');
      const s = String(seconds % 60).padStart(2, '0');
      clock.textContent = m + ':' + s;
    };
    toggle.onclick = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
        toggle.textContent = 'Start';
      } else {
        toggle.textContent = 'Pause';
        timer = setInterval(() => {
          if (seconds > 0) { seconds -= 1; render(); }
          else { clearInterval(timer); timer = null; toggle.textContent = 'Start'; }
        }, 1000);
      }
    };
    document.getElementById('reset').onclick = () => {
      clearInterval(timer);
      timer = null;
      seconds = 25 * 60;
      toggle.textContent = 'Start';
      render();
    };
  </script>
</body>
</html>
\`\`\``;
  } else if (hasAttachments && lastUser?.attachments) {
    const details = lastUser.attachments
      .map((a) => {
        const tag = a.meta ? ` (${a.meta})` : '';
        if (a.kind === 'document') {
          const words = a.content.split(/\s+/).filter(Boolean).length;
          return `- **${a.name}**${tag} — extracted **${words.toLocaleString('en-US')} words** client-side in your browser.`;
        }
        if (a.kind === 'image') {
          return `- **${a.name}**${tag} — image ready for multimodal vision (kept in session memory, not written to \`localStorage\`).`;
        }
        return `- **${a.name}**${tag}`;
      })
      .join('\n');
    const firstDoc = lastUser.attachments.find((a) => a.kind === 'document');
    const hasImageAtt = lastUser.attachments.some((a) => a.kind === 'image');
    const snippet = firstDoc
      ? `\n\n#### Extracted Preview (\`${firstDoc.name}\`)\n> ${firstDoc.content.slice(0, 320).replace(/\s+/g, ' ').trim()}${firstDoc.content.length > 320 ? '...' : ''}`
      : '';
    const visionTip = hasImageAtt
      ? caps.supportsVision
        ? ' Your selected model supports **Vision**, so these images will be sent directly when connected to live NVIDIA NIM.'
        : ' Note: the currently selected model is text-only — switch to a **Vision** model (such as **Llama 3.2 90B Vision** or **Nemotron Nano 12B VL**) to inspect images live.'
      : '';
    reply = `I received your attached file(s) under **${modeObj.name}** mode (**${effortObj.name}** effort, max \`${effectiveConfig.maxTokens}\` tokens):\n\n${details}${snippet}\n\nIn **Preview Mode**, attachments are packaged locally into the OpenAI/NVIDIA-compatible \`messages\` payload — no backend parsing server required.${visionTip} Connect your **Appwrite Function URL** in the sidebar to run live analysis with \`${modelId}\`, or click **Export** below to save this reply as **PDF / DOCX / XLSX / PPTX**.`;
  } else if (
    prompt.includes('pptx') ||
    prompt.includes('powerpoint') ||
    prompt.includes('slide') ||
    prompt.includes('presentasi')
  ) {
    reply = `Berikut draft presentasi yang siap diekspor langsung ke **PowerPoint (.pptx)** atau **PDF (.pdf)** dari tombol **Export** di panel Artifact maupun di bawah pesan ini:

\`\`\`slides
# Nuvra Studio
Open-Source Static AI Workspace for Appwrite & NVIDIA NIM

---

## Why Static-First AI?
- Zero API secrets shipped inside the browser bundle
- Deploys anywhere: Appwrite Sites, Vercel, Cloudflare Pages, or cPanel
- Built-in client-side PDF, DOCX, PPTX, XLSX, and CSV engine

---

## Core Architecture
| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend SPA | React 19 + Vite 8 | Chat UI, Hermes Skills, Artifacts & client-side export |
| Inference Proxy | Appwrite Function | Holds NVIDIA_API_KEY, enforces CORS & secret check |
| Sync API (Optional) | PHP 8.1 + MySQL | Accounts, workspace sync & MIME-verified uploads |

---

## Next Steps
- Connect your Appwrite Function URL and click Sync Models
- Activate relevant Hermes SKILL.md workflows per conversation
- Export reports, slides, and spreadsheets with one click
\`\`\``;
  } else if (
    prompt.includes('excel') ||
    prompt.includes('xlsx') ||
    prompt.includes('spreadsheet') ||
    prompt.includes('csv')
  ) {
    reply = `Data spreadsheet siap diunduh sebagai **Excel (.xlsx)** atau **CSV (.csv)** langsung dari browser — klik **Export** di panel Artifact atau di bawah pesan ini:

\`\`\`csv
Quarter,Revenue_USD,Expenses_USD,Net_Profit_USD,Growth_Pct
Q1 2026,48000,31200,16800,12.4
Q2 2026,56400,33800,22600,17.5
Q3 2026,64200,36100,28100,13.8
Q4 2026,75900,39500,36400,18.2
\`\`\``;
  } else if (
    prompt.includes('pdf') ||
    prompt.includes('docx') ||
    prompt.includes('word') ||
    prompt.includes('laporan') ||
    prompt.includes('proposal')
  ) {
    reply = `Dokumen siap diekspor ke **PDF (.pdf)** atau **Word (.docx)** langsung di browser tanpa server tambahan — klik **Export** di panel Artifact di kanan atau di bawah pesan ini:

\`\`\`document
# Project Proposal: Static AI Workspace

## Executive Summary
Nuvra Studio enables teams to run an open-source, self-hosted AI agent workspace entirely on static hosting. All API keys remain strictly isolated inside an Appwrite Function proxy, while document generation and parsing run locally in the browser.

## Key Capabilities
- **Client-Side Document Export**: Generate formatted PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx), and CSV files directly via lazy-loaded browser modules.
- **Document Attachment Reading**: Upload PDF, DOCX, XLSX, and PPTX files (up to 10 MB) and extract text/tables locally before sending prompts.
- **Hermes Skills & Agent Modes**: Combine 67 portable SKILL.md workflows with 5 AI modes and 4 effort presets.

## Implementation Timeline
| Phase | Deliverable | Owner | Target |
| --- | --- | --- | --- |
| Phase 1 | Static SPA + Preview Mode | Frontend | Week 1 |
| Phase 2 | Appwrite Function + NVIDIA NIM | Backend | Week 2 |
| Phase 3 | Document Engine & cPanel Sync | Full-Stack | Week 3 |

> Tip: Switch out of Preview Mode in Appwrite Connection to generate tailored proposals, CVs, and reports with live NVIDIA NIM models.
\`\`\``;
  } else if (aiModeId === 'self-improve') {
    reply = `### Self-Improve Loop · ${effortObj.name} Effort\n\nPrompt analyzed with \`${modelId}\` (\`max_tokens: ${effectiveConfig.maxTokens}\`, \`temperature: ${effectiveConfig.temperature.toFixed(1)}\`):\n> ${rawPrompt || '(no prompt text)'}\n\n#### 1. Candidate Framing\n- Addresses the core request directly with structured execution boundaries.\n\n#### 2. Self-Critique & Hardening Pass\n- **Edge Cases Checked**: Null/empty inputs, timeout/abort handling, and upstream failure fallback.\n- **Security & Trust Boundary**: Secrets stay isolated inside your Appwrite Function & cPanel config rather than browser bundle.\n\n#### 3. Refined Output\nReady to execute live multi-pass self-refinement as soon as your **Appwrite Function URL** is connected.`;
  } else if (aiModeId === 'agentic-code') {
    reply = `### Agentic Code Plan · ${effortObj.name} Effort\n\nActive engine: \`${modelId}\` · Budget: \`${effectiveConfig.maxTokens}\` tokens · Temp: \`${effectiveConfig.temperature.toFixed(1)}\`\n\n> ${rawPrompt || '(no prompt text)'}\n\n#### 1. Architecture & Contracts\n- Isolate pure logic into typed helper modules so behavior is unit-testable outside UI components.\n- Enforce strict validation on boundaries before persisting or forwarding requests.\n\n#### 2. Implementation Checklist\n- Zero placeholder stubs; complete error handling and loading/abort states.\n- Keep Appwrite proxy (\`NVIDIA_API_KEY\`) and cPanel PHP REST endpoints cleanly decoupled.\n\n#### 3. Verification Commands\n\`\`\`bash\nnpm run lint && npm run build\n\`\`\`\n\n> Connect your **Appwrite Function URL** in the sidebar to generate live production code diffs with \`${modelId}\`.`;
  } else if (aiModeId === 'architect') {
    reply = `### System Architect Review · ${effortObj.name} Effort\n\nEvaluating with \`${modelId}\` (\`max_tokens: ${effectiveConfig.maxTokens}\`):\n> ${rawPrompt || '(no prompt text)'}\n\n| Layer | Responsibility | Failure Guard |\n| --- | --- | --- |\n| **Static Frontend** | Interactive UI, local cache & optimistic state | Graceful preview fallback & abortable SSE |\n| **Appwrite Node.js Proxy** | Holds \`NVIDIA_API_KEY\`, enforces \`ALLOWED_ORIGIN\` CORS | Upstream timeout guard & clean JSON errors |\n| **cPanel PHP + MySQL** | Auth tokens, workspace snapshots & file uploads | PDO prepared statements + MIME/size limits |\n\n> Switch out of **Preview Mode** in **Appwrite Connection** to run live architectural deep-dives.`;
  } else if (aiModeId === 'research') {
    reply = `### Deep Research Synthesis · ${effortObj.name} Effort\n\nInvestigating via \`${modelId}\` (\`max_tokens: ${effectiveConfig.maxTokens}\`, \`temperature: ${effectiveConfig.temperature.toFixed(1)}\`):\n> ${rawPrompt || '(no prompt text)'}\n\n#### Sub-Questions Decomposed\n1. **Verified Constraints**: Static browser bundles cannot safely hold API secrets; Appwrite Function handles upstream NIM streaming.\n2. **Tradeoff Evaluation**: \`${effortObj.name}\` effort balances token depth against latency for your current workflow.\n3. **Next Verification Step**: Connect your live **Appwrite Function URL** to synthesize real-time citations and full responses from NVIDIA NIM.`;
  } else if (prompt.includes('tradeoff') || prompt.includes('execution api')) {
    reply = `### Appwrite Direct Function URL vs. Execution API

When connecting a static React app to **NVIDIA NIM**, choosing between an Appwrite Function's direct domain URL and the REST Execution API comes down to streaming and latency:

| Dimension | Direct Function URL | Execution API (\`/executions\`) |
| --- | --- | --- |
| **Streaming (SSE)** | Supported via standard \`fetch()\` streams | Buffered until function exits (\`responseBody\`) |
| **First-Token Latency** | Low — tokens flush as NVIDIA emits them | Higher — waits for full completion |
| **CORS Setup** | Handled in Function response headers | Handled automatically by Appwrite Console |
| **Security** | Both keep \`NVIDIA_API_KEY\` server-side | Adds Appwrite RBAC & \`X-Appwrite-Project\` |

> **Recommendation**: Use **Direct Function URL** for interactive chat with streaming tokens, and restrict \`ALLOWED_ORIGIN\` in your Appwrite Function environment variables to your static site domain.`;
  } else if (prompt.includes('appwrite') || prompt.includes('jelaskan') || prompt.includes('nvidia')) {
    reply = `### Alur Static AI Web + Appwrite + NVIDIA NIM

Karena aplikasi web ini bersifat **static** (React + Vite), menyimpan API key NVIDIA langsung di kode frontend berbahaya karena bisa dilihat di DevTools. Solusinya adalah memakai **Appwrite Function** sebagai proxy ringan:

1. **Static Frontend** mengirim \`fetch()\` berisi \`model\`, \`messages\`, dan \`temperature\` ke **Appwrite Function URL** (atau endpoint \`/v1/functions/{id}/executions\`).
2. **Appwrite Function** membaca environment variable \`NVIDIA_API_KEY\` secara aman di sisi server Appwrite.
3. **NVIDIA NIM API** (\`https://integrate.api.nvidia.com/v1/chat/completions\`) memproses prompt menggunakan model pilihan seperti **Llama 3.3 70B** atau **DeepSeek R1**, lalu mengembalikan hasilnya ke browser.

| Komponen | Lokasi | Tugas |
| --- | --- | --- |
| Static UI | Appwrite Sites / Vercel | Render chat, Markdown, dan Artifacts |
| Proxy Endpoint | Appwrite Functions | Menyimpan \`NVIDIA_API_KEY\` & CORS |
| Inference | NVIDIA NIM API | Menjalankan LLM |

> Buka menu **Appwrite Connection** di sidebar kiri bawah untuk menyalin kode \`main.js\` Appwrite Function dan memasukkan URL Function kamu.`;
  } else {
    reply = `Running in **Preview Mode** with \`${modelId}\` (**${modeObj.name}** · **${effortObj.name}** effort, \`${effectiveConfig.maxTokens}\` tokens).\n\nYour prompt:\n> ${rawPrompt}\n\nTo connect this static interface to live **NVIDIA NIM** inference:\n1. Open **Appwrite Connection** in the bottom-left sidebar.\n2. Copy or deploy the Node.js **Appwrite Function** from \`backend/appwrite-function\` and add your \`NVIDIA_API_KEY\` environment variable.\n3. Paste your Appwrite Function URL and switch out of Preview Mode.`;
  }

  // Stream smoothly in natural chunks
  if (reasoning) {
    const rChunks = reasoning.match(/.{1,18}/g) || [reasoning];
    let accR = '';
    for (const chunk of rChunks) {
      if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      accR += chunk;
      handlers.onDelta('', accR);
      await delay(14);
    }
  }

  const tokens = reply.match(/\S+\s*/g) || [reply];
  let acc = '';
  for (const tok of tokens) {
    if (handlers.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    acc += tok;
    handlers.onDelta(acc, reasoning);
    await delay(16);
  }

  return { content: reply, reasoning };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
