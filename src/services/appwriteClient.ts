import { AI_MODES, EFFORT_LEVELS, NVIDIA_MODELS, RESPONSE_STYLES } from '../data/models';
import type {
  AiModeId,
  AppwriteConfig,
  AuthSession,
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
  looksIndonesianQuery,
  normalizeWebSearchSource,
  parseDuckDuckGoInstantAnswer,
  parseWikipediaSearchResults,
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

const SAFE_CLIENT_API_KEY_RE = /^[\x21-\x7e]{8,512}$/;

function sanitizeClientApiKeys(rawKeys?: string[]): string[] {
  if (!Array.isArray(rawKeys) || rawKeys.length === 0) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawKeys) {
    const key = typeof raw === 'string' ? raw.trim() : '';
    if (!SAFE_CLIENT_API_KEY_RE.test(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= 10) break;
  }
  return out;
}

export interface UserAuthHeadersInput {
  authToken?: string;
  clientApiKeys?: string[];
}

/**
 * Builds proxy auth headers for the current session:
 * - cpanel-api sessions forward their Bearer token (never a local-fallback token) so the
 *   Appwrite proxy resolves encrypted user keys server-to-server as priority #1.
 * - local-fallback sessions omit Authorization (avoiding spurious 401s against AUTH_API_URL)
 *   and forward their active local keys via X-Upstream-Api-Key so user keys beat the default.
 */
export function buildProxyUserAuth(
  session: AuthSession | null,
  localActiveKeys: string[] = []
): UserAuthHeadersInput | undefined {
  if (!session) return undefined;
  if (session.source === 'cpanel-api') {
    const token = session.token?.trim();
    return token ? { authToken: token } : undefined;
  }
  const cleanKeys = sanitizeClientApiKeys(localActiveKeys);
  return cleanKeys.length > 0 ? { clientApiKeys: cleanKeys } : undefined;
}

function getUserAuthHeaders(auth?: UserAuthHeadersInput): Record<string, string> {
  const headers: Record<string, string> = {};
  const token = auth?.authToken?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const clean = sanitizeClientApiKeys(auth?.clientApiKeys);
  if (clean.length > 0) {
    headers['X-Upstream-Api-Key'] = clean.join(',');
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
              f.storage === 'cpanel'
                ? `[Image attached earlier: ${f.name} — stored on cPanel, preview omitted after reload]`
                : `[Image attached earlier: ${f.name} — preview not stored after reload]`
            );
          }
          continue;
        }
        if (f.kind === 'file') {
          const metaLabel = f.meta ? ` (${f.meta})` : '';
          textBlocks.push(`[Attached file: ${f.name}${metaLabel}]\n${f.content}`);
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
  finishReason?: string;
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
    const finishReason =
      typeof choice?.finish_reason === 'string' ? choice.finish_reason : undefined;
    return {
      contentDelta: typeof delta.content === 'string' ? delta.content : '',
      reasoningDelta,
      done:
        finishReason === 'stop' ||
        finishReason === 'length' ||
        finishReason === 'tool_calls' ||
        finishReason === 'content_filter',
      finishReason,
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

export interface ProxyKeyRoutingInfo {
  priority: string[];
  authApiConfigured: boolean;
  allowClientKey: boolean;
  requireUserKey: boolean;
  hasDefaultKey?: boolean;
}

export interface TestAppwriteConnectionResult {
  ok: boolean;
  message: string;
  supportsUserKeys?: boolean;
  keyRouting?: ProxyKeyRoutingInfo;
}

function parseProxyHealthRouting(data: unknown): {
  supportsUserKeys?: boolean;
  keyRouting?: ProxyKeyRoutingInfo;
} {
  if (!data || typeof data !== 'object') return {};
  const obj = data as Record<string, unknown>;
  const supportsUserKeys =
    typeof obj.supportsUserKeys === 'boolean' ? obj.supportsUserKeys : undefined;
  let keyRouting: ProxyKeyRoutingInfo | undefined;
  if (obj.keyRouting && typeof obj.keyRouting === 'object') {
    const kr = obj.keyRouting as Record<string, unknown>;
    if (
      typeof kr.authApiConfigured === 'boolean' &&
      typeof kr.allowClientKey === 'boolean' &&
      typeof kr.requireUserKey === 'boolean'
    ) {
      keyRouting = {
        priority: Array.isArray(kr.priority)
          ? kr.priority.filter((item): item is string => typeof item === 'string')
          : [],
        authApiConfigured: kr.authApiConfigured,
        allowClientKey: kr.allowClientKey,
        requireUserKey: kr.requireUserKey,
        hasDefaultKey: typeof kr.hasDefaultKey === 'boolean' ? kr.hasDefaultKey : undefined,
      };
    }
  }
  return { supportsUserKeys, keyRouting };
}

function formatRoutingSummarySuffix(
  supportsUserKeys?: boolean,
  keyRouting?: ProxyKeyRoutingInfo
): string {
  if (supportsUserKeys === false) {
    return ' User API key routing is currently off on this deployed function — set AUTH_API_URL or redeploy via Deploy ZIP Builder so user keys take priority over the default key.';
  }
  if (supportsUserKeys === true) {
    return keyRouting?.requireUserKey
      ? ' User API keys are active and required (default server fallback disabled).'
      : ' User API keys are prioritized before the default server key.';
  }
  return '';
}

export async function testAppwriteConnection(
  config: AppwriteConfig
): Promise<TestAppwriteConnectionResult> {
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
      const healthData = await res.json().catch(() => null);
      const { supportsUserKeys, keyRouting } = parseProxyHealthRouting(healthData);
      return {
        ok: true,
        message: `Connected cleanly to Appwrite Function (HTTP ${res.status}).${formatRoutingSummarySuffix(
          supportsUserKeys,
          keyRouting
        )}`,
        supportsUserKeys,
        keyRouting,
      };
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

    let parsedHealth: unknown = null;
    if (typeof execData?.responseBody === 'string' && execData.responseBody.trim()) {
      try {
        parsedHealth = JSON.parse(execData.responseBody);
      } catch {
        parsedHealth = null;
      }
    }
    const { supportsUserKeys, keyRouting } = parseProxyHealthRouting(parsedHealth);

    return {
      ok: true,
      message: `Appwrite Execution API reachable and Project/Function accepted.${formatRoutingSummarySuffix(
        supportsUserKeys,
        keyRouting
      )}`,
      supportsUserKeys,
      keyRouting,
    };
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
  provider: string;
  providersUsed?: string[];
  webSearchVersion?: number;
  warning?: string;
}

const REDEPLOY_SEARCH_HINT =
  'Redeploy your updated Appwrite Function (Connection Settings → Deploy ZIP Builder) to enable full multi-source web and news search.';

function mergeUniqueResults(
  lists: WebSearchResult[][],
  maxResults: number
): WebSearchResult[] {
  const merged: WebSearchResult[] = [];
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  for (const list of lists) {
    for (const item of list) {
      if (merged.length >= maxResults) return merged;
      const titleKey = item.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .slice(0, 64);
      if (seenUrls.has(item.url) || (titleKey && seenTitles.has(titleKey))) continue;
      seenUrls.add(item.url);
      if (titleKey) seenTitles.add(titleKey);
      merged.push(item);
    }
  }
  return merged;
}

/**
 * Direct CORS-safe public fallback (Wikipedia Search API + DuckDuckGo Instant Answer).
 * Used only when the Appwrite Function returns 0 results or hasn't been redeployed yet.
 */
export async function runBrowserFallbackSearch(
  query: string,
  maxResults = 5,
  signal?: AbortSignal
): Promise<WebSearchResult[]> {
  const encoded = encodeURIComponent(query);
  const isId = looksIndonesianQuery(query);
  const primaryLang: 'id' | 'en' = isId ? 'id' : 'en';
  const fetchWiki = async (lang: 'id' | 'en'): Promise<WebSearchResult[]> => {
    const base =
      lang === 'id'
        ? 'https://id.wikipedia.org/w/api.php'
        : 'https://en.wikipedia.org/w/api.php';
    try {
      const res = await fetch(
        `${base}?action=query&list=search&srsearch=${encoded}&format=json&utf8=1&srlimit=${Math.min(
          4,
          maxResults
        )}&origin=*`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal,
        }
      );
      if (!res.ok) return [];
      const data = await res.json().catch(() => null);
      return parseWikipediaSearchResults(data, lang, maxResults);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      return [];
    }
  };

  const fetchDdgInstant = async (): Promise<WebSearchResult[]> => {
    try {
      const res = await fetch(
        `https://api.duckduckgo.com/?q=${encoded}&format=json&no_html=1&skip_disambig=1`,
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal,
        }
      );
      if (res.status !== 200 && res.status !== 202) return [];
      const data = await res.json().catch(() => null);
      return parseDuckDuckGoInstantAnswer(data, Math.min(3, maxResults));
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      return [];
    }
  };

  const [ddgInstant, wikiPrimary] = await Promise.all([
    fetchDdgInstant(),
    fetchWiki(primaryLang),
  ]);

  let combined = mergeUniqueResults([ddgInstant, wikiPrimary], maxResults);
  if (combined.length < 2 && primaryLang === 'id') {
    const wikiEn = await fetchWiki('en');
    combined = mergeUniqueResults([combined, wikiEn], maxResults);
  }
  return combined;
}

export async function runWebSearch(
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

  let backendFailedReason = '';
  let backendVersion = 1;
  let backendProvider = 'web';
  let backendProvidersUsed: string[] | undefined;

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
      backendFailedReason = `Web search proxy returned HTTP ${response.status}.`;
    } else {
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
        backendFailedReason =
          (root && typeof root.error === 'string' && root.error) ||
          'Web search returned an unexpected response.';
      } else {
        backendVersion =
          typeof root.webSearchVersion === 'number' ? root.webSearchVersion : 1;
        backendProvider =
          typeof root.provider === 'string' && root.provider.trim()
            ? root.provider
            : 'web';
        backendProvidersUsed = Array.isArray(root.providersUsed)
          ? root.providersUsed.filter((p): p is string => typeof p === 'string')
          : undefined;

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
            publishedAt:
              typeof obj.publishedAt === 'string' ? obj.publishedAt.trim() : undefined,
            source: normalizeWebSearchSource(obj.source ?? root.provider),
          });
        }

        if (results.length > 0) {
          return {
            query: typeof root.query === 'string' && root.query.trim() ? root.query : query,
            results,
            provider: backendProvider,
            providersUsed: backendProvidersUsed,
            webSearchVersion: backendVersion,
          };
        }
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    backendFailedReason =
      err instanceof Error
        ? `Web search network error: ${err.message}`
        : 'Network error running web search.';
  }

  // Fallback to direct CORS-safe reference endpoints (Wikipedia + DDG Instant Answer)
  const fallbackResults = await runBrowserFallbackSearch(
    query,
    maxResults,
    options.signal
  );

  if (fallbackResults.length > 0) {
    const needsRedeploy = backendVersion < 2 || Boolean(backendFailedReason);
    return {
      query,
      results: fallbackResults,
      provider: 'browser-fallback',
      providersUsed: [...new Set(fallbackResults.map((r) => r.source))],
      webSearchVersion: backendVersion,
      warning: needsRedeploy
        ? `Using fallback reference sources. ${REDEPLOY_SEARCH_HINT}`
        : undefined,
    };
  }

  const warning =
    backendFailedReason
      ? `${backendFailedReason} ${REDEPLOY_SEARCH_HINT}`
      : backendVersion < 2
      ? `No web results returned. ${REDEPLOY_SEARCH_HINT}`
      : `No live web results found for "${query}".`;

  return {
    query,
    results: [],
    provider: backendProvider,
    providersUsed: backendProvidersUsed,
    webSearchVersion: backendVersion,
    warning,
  };
}

export const runDuckDuckGoSearch = runWebSearch;

export interface CompletionOptions {
  styleId?: ResponseStyleId;
  extendedThinking?: boolean;
  activeSkills?: HermesSkill[];
  aiMode?: AiModeId;
  effortLevel?: EffortLevel;
  modelCapabilities?: ResolvedModelCapabilities;
  userAuth?: UserAuthHeadersInput;
  webSearchToolInstruction?: string;
  webSearchQuery?: string;
  webSearchResults?: WebSearchResult[];
  webSearchWarning?: string;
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
        maxTokens: Math.max(maxTokens, 8192),
        temperature: Math.min(temperature, 0.5),
        forceThinking: true,
      };
    case 'max':
      return {
        maxTokens: Math.max(maxTokens, 16384),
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
  statusCode?: number;
  isTruncated: boolean;

  constructor(
    message: string,
    partialContent = '',
    partialReasoning = '',
    isTimeout = /timed?\s*out|timeout/i.test(message),
    statusCode?: number,
    isTruncated = false
  ) {
    super(message);
    this.name = 'StreamCompletionError';
    this.partialContent = partialContent;
    this.partialReasoning = partialReasoning;
    this.isTimeout = isTimeout;
    this.statusCode = statusCode;
    this.isTruncated = isTruncated;
  }
}

export async function readSseCompletionStream(
  body: ReadableStream<Uint8Array>,
  onDelta: (content: string, reasoning: string) => void,
  hasImages = false
): Promise<{ content: string; reasoning: string; finishReason?: string }> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let reasoning = '';
  let sawAnyData = false;
  let receivedDone = false;
  let finishReason: string | undefined;

  const processLine = (line: string) => {
    if (line.trim().startsWith('data:')) {
      sawAnyData = true;
    }
    const chunk = parseSseLine(line);
    if (chunk.error) {
      throw new StreamCompletionError(
        formatCompletionError(chunk.error, hasImages),
        content,
        reasoning
      );
    }
    if (chunk.finishReason) {
      finishReason = chunk.finishReason;
    }
    if (chunk.done) {
      receivedDone = true;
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

  if (!receivedDone && (sawAnyData || (!content && !reasoning))) {
    const msg =
      content || reasoning
        ? 'Stream ended before completion (proxy timeout or interrupted connection).'
        : 'Stream closed before sending any data.';
    throw new StreamCompletionError(msg, content, reasoning, true, undefined, true);
  }

  return { content, reasoning, finishReason };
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
): Promise<{ content: string; reasoning: string; finishReason?: string }> {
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

  const webSearchContext = options.webSearchQuery
    ? formatWebSearchContext(
        options.webSearchQuery,
        options.webSearchResults || [],
        undefined,
        options.webSearchWarning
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
      webSearchToolInstruction: options.webSearchToolInstruction,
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
    const isTimeoutStatus =
      response.status === 408 || response.status === 504 || response.status === 524;
    throw new StreamCompletionError(
      formatCompletionError(message, hasImages),
      '',
      '',
      isTimeoutStatus,
      response.status,
      false
    );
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

