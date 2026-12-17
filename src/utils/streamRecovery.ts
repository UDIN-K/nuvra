import type {
  ChatMessage,
  EffortLevel,
  ReasoningMode,
} from '../types/chat';
import { parseThinkTags } from './messageParser';

export const MAX_AUTO_RESUME_ATTEMPTS = 6;
export const MAX_STALLED_ATTEMPTS = 2;
export const AUTO_RESUME_BACKOFF_MS = [500, 1000, 1600, 2400, 3200, 4000] as const;
export const MAX_REASONING_CARRY_CHARS = 24_000;
export const MAX_ANSWER_CARRY_CHARS = 24_000;
export const MAX_REASONING_BEFORE_WRAPUP = 20_000;

export type InterruptionReason =
  | 'timeout'
  | 'truncated'
  | 'network'
  | 'rate-limit'
  | 'length'
  | 'incomplete-thinking'
  | 'fatal';

export interface SplitStreamOutput {
  reasoning: string;
  answer: string;
  hasUnclosedThink: boolean;
}

export interface RetryDecision {
  shouldRetry: boolean;
  reason: InterruptionReason;
}

export interface AutoResumePlan {
  phase: 'empty' | 'thinking' | 'wrap-up' | 'answering';
  messages: ChatMessage[];
  systemPrompt: string;
  effortLevel: EffortLevel;
  extendedThinking: boolean;
  delayMs: number;
  statusLabel: string;
}

const FATAL_HTTP_STATUSES = new Set([400, 401, 402, 403, 404, 405, 413, 422]);
const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504, 520, 521, 522, 524]);

const FATAL_MESSAGE_RE =
  /invalid.*api\s*key|unauthorized|forbidden|missing proxy secret|proxy secret|does not support image|model.*not found|invalid request|context[_ ]length|maximum context|too many tokens|add an nvidia api key|quota exceeded|billing/i;

const TIMEOUT_MESSAGE_RE =
  /timed?\s*out|timeout|gateway time|504\b|524\b|408\b|deadline exceeded/i;

const TRUNCATED_MESSAGE_RE =
  /ended before|stream interrupted|unexpected eof|incomplete stream|closed before|premature close|truncated/i;

const NETWORK_MESSAGE_RE =
  /connection.*(?:closed|reset|dropped|lost|refused)|network\s*error|failed to fetch|load failed|bad gateway|service unavailable|econnreset|socket hang up|502\b|503\b|520\b|522\b/i;

const RATE_LIMIT_MESSAGE_RE = /rate limit|too many requests|429\b/i;

const CORS_MESSAGE_RE = /cors\s*\/\s*network blocked|allowed_origin/i;

/**
 * Normalizes a streaming completion chunk by separating inline `<think>` blocks
 * from visible answer text and combining them with native `reasoning_content`.
 */
export function splitStreamOutput(
  rawContent: string,
  rawReasoning: string
): SplitStreamOutput {
  const parsed = parseThinkTags(rawContent || '');
  const nativeReasoning = rawReasoning || '';
  const tagReasoning = parsed.reasoning || '';

  let reasoning = '';
  if (nativeReasoning && tagReasoning) {
    reasoning = appendWithOverlapDedupe(nativeReasoning, tagReasoning, '\n\n');
  } else {
    reasoning = nativeReasoning || tagReasoning;
  }

  return {
    reasoning,
    answer: parsed.answer,
    hasUnclosedThink: parsed.isThinking,
  };
}

/**
 * Appends `incoming` onto `existing` while trimming duplicated suffix/prefix text
 * that LLMs commonly emit when continuing a cut-off stream chunk.
 */
export function appendWithOverlapDedupe(
  existing: string,
  incoming: string,
  separator = '',
  minOverlap = 8,
  maxWindow = 320
): string {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const limit = Math.min(existing.length, incoming.length, maxWindow);
  let overlapLen = 0;

  for (let len = limit; len >= minOverlap; len -= 1) {
    if (existing.endsWith(incoming.slice(0, len))) {
      overlapLen = len;
      break;
    }
  }

  if (overlapLen === 0) {
    // Also check trimmed-whitespace boundary overlap (e.g. model skipped a trailing newline/space).
    const trimmedIncoming = incoming.replace(/^[ \t]+/, '');
    const trimmedLimit = Math.min(existing.length, trimmedIncoming.length, maxWindow);
    for (let len = trimmedLimit; len >= minOverlap; len -= 1) {
      if (existing.endsWith(trimmedIncoming.slice(0, len))) {
        return existing + trimmedIncoming.slice(len);
      }
    }
  }

  if (overlapLen > 0) {
    return existing + incoming.slice(overlapLen);
  }

  if (separator && !existing.endsWith(separator) && !incoming.startsWith(separator)) {
    return `${existing}${separator}${incoming}`;
  }

  return existing + incoming;
}

/**
 * Merges a resumed attempt's reasoning and answer onto the accumulated baseline.
 */
export function mergeResumedOutput(
  baseReasoning: string,
  baseAnswer: string,
  chunkReasoning: string,
  chunkAnswer: string
): { reasoning: string; answer: string } {
  const reasoning = chunkReasoning.trim()
    ? appendWithOverlapDedupe(baseReasoning.trimEnd(), chunkReasoning.trimStart(), '\n\n')
    : baseReasoning;
  const answer = chunkAnswer
    ? appendWithOverlapDedupe(baseAnswer, chunkAnswer, '')
    : baseAnswer;
  return { reasoning, answer };
}

/**
 * Keeps both the opening goal/context and the exact latest tail of a long reasoning
 * trace so the continuation model doesn't lose direction or repeat the ending.
 */
export function trimWithHeadTail(
  text: string,
  maxChars: number,
  headRatio = 0.22
): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  const marker = '\n\n[… earlier middle notes omitted for length …]\n\n';
  const budget = Math.max(200, maxChars - marker.length);
  const headLen = Math.floor(budget * headRatio);
  const tailLen = budget - headLen;
  if (headLen < 80) {
    return `…${trimmed.slice(-budget)}`;
  }
  return `${trimmed.slice(0, headLen).trimEnd()}${marker}${trimmed.slice(-tailLen).trimStart()}`;
}

export function classifyStreamInterruption(
  err: unknown,
  ctx: {
    hasPartial: boolean;
    attempt: number;
    maxAttempts?: number;
    stalledCount: number;
    chunkAddedChars: number;
  }
): RetryDecision {
  const maxAttempts = ctx.maxAttempts ?? MAX_AUTO_RESUME_ATTEMPTS;
  if (ctx.attempt >= maxAttempts) {
    return { shouldRetry: false, reason: 'fatal' };
  }

  const nextStalled = ctx.chunkAddedChars > 0 ? 0 : ctx.stalledCount + 1;
  if (nextStalled >= MAX_STALLED_ATTEMPTS) {
    return { shouldRetry: false, reason: 'fatal' };
  }

  const errObj = err as {
    name?: string;
    message?: string;
    isTimeout?: boolean;
    isTruncated?: boolean;
    statusCode?: number;
  } | null;

  if (!errObj || errObj.name === 'AbortError') {
    return { shouldRetry: false, reason: 'fatal' };
  }

  const message = typeof errObj.message === 'string' ? errObj.message : '';
  const status = typeof errObj.statusCode === 'number' ? errObj.statusCode : undefined;

  if (status !== undefined && FATAL_HTTP_STATUSES.has(status)) {
    return { shouldRetry: false, reason: 'fatal' };
  }

  if (FATAL_MESSAGE_RE.test(message)) {
    return { shouldRetry: false, reason: 'fatal' };
  }

  // A CORS block on the very first request (with zero partial output) is a misconfiguration,
  // not a transient dropped stream. If chunks already arrived, CORS is valid and the socket dropped.
  if (CORS_MESSAGE_RE.test(message) && !ctx.hasPartial) {
    return { shouldRetry: false, reason: 'fatal' };
  }

  if (status === 429 || RATE_LIMIT_MESSAGE_RE.test(message)) {
    return { shouldRetry: true, reason: 'rate-limit' };
  }

  if (errObj.isTruncated || TRUNCATED_MESSAGE_RE.test(message)) {
    return { shouldRetry: true, reason: 'truncated' };
  }

  if (
    errObj.isTimeout ||
    status === 408 ||
    status === 504 ||
    status === 524 ||
    TIMEOUT_MESSAGE_RE.test(message)
  ) {
    return { shouldRetry: true, reason: 'timeout' };
  }

  if (
    (status !== undefined && RETRYABLE_HTTP_STATUSES.has(status)) ||
    NETWORK_MESSAGE_RE.test(message)
  ) {
    return { shouldRetry: true, reason: 'network' };
  }

  return { shouldRetry: false, reason: 'fatal' };
}

/**
 * Checks whether a stream that returned without throwing actually ended early
 * (e.g. unclosed `<think>`, hit `max_tokens` length limit, or stopped after
 * outputting reasoning with no final answer).
 */
export function detectIncompleteCompletion(params: {
  mergedReasoning: string;
  mergedAnswer: string;
  hasUnclosedThink: boolean;
  finishReason?: string;
  hasSearchRequest: boolean;
  attempt: number;
  maxAttempts?: number;
  chunkAddedChars: number;
}): InterruptionReason | null {
  const maxAttempts = params.maxAttempts ?? MAX_AUTO_RESUME_ATTEMPTS;
  if (params.hasSearchRequest || params.attempt >= maxAttempts) {
    return null;
  }
  if (params.chunkAddedChars <= 0) {
    return null;
  }
  if (params.finishReason === 'length') {
    return 'length';
  }
  if (params.hasUnclosedThink) {
    return 'incomplete-thinking';
  }
  if (
    params.mergedReasoning.trim().length > 0 &&
    params.mergedAnswer.trim().length === 0
  ) {
    return 'incomplete-thinking';
  }
  return null;
}

function stepDownEffortForResume(
  effort: EffortLevel,
  attempt: number,
  reason: InterruptionReason
): EffortLevel {
  if (reason === 'length') {
    return effort;
  }
  if (attempt <= 1) {
    return effort === 'max' ? 'high' : effort;
  }
  if (attempt === 2 && (effort === 'max' || effort === 'high')) {
    return 'high';
  }
  if (effort === 'max' || effort === 'high') {
    return 'medium';
  }
  return effort;
}

function reasonPrefix(reason: InterruptionReason): string {
  switch (reason) {
    case 'timeout':
      return 'Timed out';
    case 'rate-limit':
      return 'Rate limited';
    case 'length':
      return 'Chunk limit reached';
    case 'incomplete-thinking':
      return 'Thinking still in progress';
    case 'network':
      return 'Connection dropped';
    case 'truncated':
    default:
      return 'Stream interrupted';
  }
}

export function buildAutoResumePlan(params: {
  baseMessages: ChatMessage[];
  baseSystemPrompt: string;
  baseEffort: EffortLevel;
  baseExtendedThinking: boolean;
  reasoningMode: ReasoningMode;
  accumulatedReasoning: string;
  accumulatedAnswer: string;
  attempt: number;
  maxAttempts?: number;
  reason: InterruptionReason;
  forceWrapUp?: boolean;
}): AutoResumePlan {
  const maxAttempts = params.maxAttempts ?? MAX_AUTO_RESUME_ATTEMPTS;
  const totalChunks = maxAttempts + 1;
  const currentChunk = Math.min(totalChunks, params.attempt + 1);
  const baseDelay =
    AUTO_RESUME_BACKOFF_MS[
      Math.min(Math.max(0, params.attempt - 1), AUTO_RESUME_BACKOFF_MS.length - 1)
    ];
  const delayMs =
    params.reason === 'rate-limit'
      ? Math.max(baseDelay, 2400)
      : params.reason === 'length' || params.reason === 'incomplete-thinking'
      ? Math.min(baseDelay, 400)
      : baseDelay;

  const hasReasoning = params.accumulatedReasoning.trim().length > 0;
  const hasAnswer = params.accumulatedAnswer.trim().length > 0;
  const prefix = reasonPrefix(params.reason);

  if (!hasReasoning && !hasAnswer) {
    return {
      phase: 'empty',
      messages: params.baseMessages,
      systemPrompt: params.baseSystemPrompt,
      effortLevel: stepDownEffortForResume(params.baseEffort, params.attempt, params.reason),
      extendedThinking: params.baseExtendedThinking,
      delayMs,
      statusLabel: `${prefix} · reconnecting (${currentChunk}/${totalChunks})…`,
    };
  }

  const canDisableThinking = params.reasoningMode !== 'always';
  const now = Date.now();

  if (hasAnswer) {
    const carriedAnswer =
      params.accumulatedAnswer.length > MAX_ANSWER_CARRY_CHARS
        ? `…${params.accumulatedAnswer.slice(-MAX_ANSWER_CARRY_CHARS)}`
        : params.accumulatedAnswer;
    const carriedReasoning = hasReasoning
      ? trimWithHeadTail(params.accumulatedReasoning, 2800)
      : '';
    const digest = [
      carriedReasoning
        ? `Completed reasoning summary (already done, do not repeat):\n${carriedReasoning}`
        : '',
      `Partial answer already delivered to the user:\n${carriedAnswer}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    return {
      phase: 'answering',
      messages: [
        ...params.baseMessages,
        {
          id: `resume_ctx_${params.attempt}`,
          role: 'assistant',
          content: digest,
          createdAt: now,
        },
        {
          id: `resume_usr_${params.attempt}`,
          role: 'user',
          content:
            'Your previous response was cut off mid-answer. Continue immediately from the exact end of the partial answer above without repeating earlier text, headings, or code. Keep the same language, formatting, and tone until finished.',
          createdAt: now,
        },
      ],
      systemPrompt: [
        params.baseSystemPrompt,
        'IMPORTANT: Continue seamlessly from the exact cutoff point of the partial answer. Do not restart or repeat previously written content, and skip long internal reasoning.',
      ]
        .filter(Boolean)
        .join('\n\n'),
      effortLevel: canDisableThinking
        ? params.baseEffort === 'max' || params.baseEffort === 'high'
          ? params.baseEffort
          : 'medium'
        : 'low',
      extendedThinking: false,
      delayMs,
      statusLabel: `${prefix} · continuing answer (${currentChunk}/${totalChunks})…`,
    };
  }

  // Still in the thinking phase (reasoning captured, no answer emitted yet).
  const shouldWrapUp =
    Boolean(params.forceWrapUp) ||
    params.attempt >= maxAttempts ||
    params.accumulatedReasoning.length >= MAX_REASONING_BEFORE_WRAPUP;

  const carriedReasoning = trimWithHeadTail(
    params.accumulatedReasoning,
    MAX_REASONING_CARRY_CHARS
  );

  if (shouldWrapUp) {
    return {
      phase: 'wrap-up',
      messages: [
        ...params.baseMessages,
        {
          id: `resume_ctx_${params.attempt}`,
          role: 'assistant',
          content: `Preliminary reasoning notes:\n${carriedReasoning}`,
          createdAt: now,
        },
        {
          id: `resume_usr_${params.attempt}`,
          role: 'user',
          content:
            'Using the preliminary reasoning notes above, write only the complete, polished final answer cleanly in Markdown now. Do not repeat the reasoning notes or start a new long thinking loop.',
          createdAt: now,
        },
      ],
      systemPrompt: [
        params.baseSystemPrompt,
        'IMPORTANT: Preliminary reasoning is already complete. Skip extended thinking and immediately deliver the complete final answer.',
      ]
        .filter(Boolean)
        .join('\n\n'),
      effortLevel: 'low',
      extendedThinking: false,
      delayMs,
      statusLabel: `${prefix} · finishing answer from thinking (${currentChunk}/${totalChunks})…`,
    };
  }

  return {
    phase: 'thinking',
    messages: [
      ...params.baseMessages,
      {
        id: `resume_ctx_${params.attempt}`,
        role: 'assistant',
        content: `Reasoning completed so far (interrupted before finishing):\n${carriedReasoning}`,
        createdAt: now,
      },
      {
        id: `resume_usr_${params.attempt}`,
        role: 'user',
        content:
          'The stream was interrupted while you were still thinking. Continue briefly from where your reasoning left off without repeating earlier steps, finish verifying any remaining key points, and then write the complete final answer clearly in Markdown.',
        createdAt: now,
      },
    ],
    systemPrompt: [
      params.baseSystemPrompt,
      'IMPORTANT: Resume from the saved reasoning above without repeating prior thoughts. Keep the remaining reasoning focused so you finish delivering the complete final answer.',
    ]
      .filter(Boolean)
      .join('\n\n'),
    effortLevel: stepDownEffortForResume(params.baseEffort, params.attempt, params.reason),
    extendedThinking: params.reasoningMode === 'none' ? false : params.baseExtendedThinking,
    delayMs,
    statusLabel: `${prefix} · resuming thinking (${currentChunk}/${totalChunks})…`,
  };
}

export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return signal?.aborted ? Promise.reject(createAbortError()) : Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function createAbortError(): Error {
  const err = new Error('The operation was aborted.');
  err.name = 'AbortError';
  return err;
}
