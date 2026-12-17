import type { ChatMessage, ConversationCompaction } from '../types/chat';
import { extractArtifacts, parseThinkTags } from './messageParser';

export const COMPACT_TRIGGER_RATIO = 0.82;
export const COMPACT_TARGET_RATIO = 0.56;
export const DEFAULT_CONTEXT_WINDOW_TOKENS = 65_536;
export const MIN_MESSAGES_TO_COMPACT = 6;
export const DEFAULT_KEEP_RECENT_MESSAGES = 6;

const CONTEXT_OVERFLOW_RE =
  /context[_ ]length|maximum context|max(?:imum)?\s+tokens|too many tokens|exceeds?(?:\s+the)?\s+(?:model'?s\s+)?(?:context|token)|reduce(?:\s+the)?\s+(?:length|tokens)|prompt\s+is\s+too\s+long/i;

export function isContextOverflowError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { message?: unknown; statusCode?: unknown };
  if (e.statusCode === 413) return true;
  if (typeof e.message === 'string' && CONTEXT_OVERFLOW_RE.test(e.message)) {
    return true;
  }
  return false;
}

export function parseContextWindowTokens(contextWindow?: string): number {
  const raw = String(contextWindow || '').trim().toUpperCase();
  if (!raw || raw === 'LIVE') return DEFAULT_CONTEXT_WINDOW_TOKENS;

  const mMatch = raw.match(/^(\d+(?:\.\d+)?)\s*M$/);
  if (mMatch) {
    const val = parseFloat(mMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      if (Math.abs(val - 1) < 0.01) return 1_048_576;
      if (Math.abs(val - 2) < 0.01) return 2_097_152;
      return Math.round(val * 1_000_000);
    }
  }

  const kMatch = raw.match(/^(\d+(?:\.\d+)?)\s*K$/);
  if (kMatch) {
    const val = parseFloat(kMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return Math.round(val * 1024);
    }
  }

  const numMatch = raw.match(/^(\d{4,9})$/);
  if (numMatch) {
    const val = parseInt(numMatch[1], 10);
    if (Number.isFinite(val) && val >= 1024) return val;
  }

  return DEFAULT_CONTEXT_WINDOW_TOKENS;
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.4);
}

export function estimateMessageTokens(msg: ChatMessage): number {
  let total = 10; // role/framing overhead
  total += estimateTextTokens(msg.content || '');
  if (msg.attachments && msg.attachments.length > 0) {
    for (const att of msg.attachments) {
      if (att.kind === 'image') {
        total += att.dataUrl ? 900 : 30;
      } else {
        total += estimateTextTokens(att.content || '') + 16;
      }
    }
  }
  return total;
}

export function estimateMessagesTokens(messages: ChatMessage[]): number {
  let total = 0;
  for (const msg of messages) {
    if (msg.role === 'system') continue;
    total += estimateMessageTokens(msg);
  }
  return total;
}

function summarizeSnippet(raw: string, maxChars: number): string {
  const cleaned = parseThinkTags(raw || '')
    .answer.replace(/```[\s\S]*?```/g, ' [code/artifact] ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1).trimEnd()}…`;
}

export function buildCompactionSummary(
  olderMessages: ChatMessage[],
  priorSummary?: string,
  maxSummaryChars = 2800
): string {
  const sections: string[] = [];

  if (priorSummary && priorSummary.trim()) {
    const trimmedPrior = priorSummary.trim();
    const priorCap = Math.min(900, Math.floor(maxSummaryChars * 0.35));
    sections.push(
      `Earlier checkpoint:\n${
        trimmedPrior.length > priorCap
          ? `${trimmedPrior.slice(0, priorCap - 1).trimEnd()}…`
          : trimmedPrior
      }`
    );
  }

  const userLines: string[] = [];
  const assistantLines: string[] = [];
  const artifactNotes: string[] = [];
  const seenArtifacts = new Set<string>();

  for (const msg of olderMessages) {
    if (msg.role === 'user') {
      const snippet = summarizeSnippet(msg.content, 190);
      const attNames = (msg.attachments || []).map((a) => a.name).filter(Boolean);
      const attTag = attNames.length > 0 ? ` [attachments: ${attNames.join(', ')}]` : '';
      if (snippet || attTag) {
        userLines.push(`- ${snippet}${attTag}`.trim());
      }
    } else if (msg.role === 'assistant' && !msg.isError) {
      const answer = parseThinkTags(msg.content || '').answer;
      const artifacts = extractArtifacts(answer, msg.id);
      for (const art of artifacts) {
        const label = `${art.title} (${art.language})`;
        if (!seenArtifacts.has(label)) {
          seenArtifacts.add(label);
          artifactNotes.push(`- ${label}`);
        }
      }
      const snippet = summarizeSnippet(answer, 210);
      if (snippet) {
        assistantLines.push(`- ${snippet}`);
      }
    }
  }

  if (userLines.length > 0) {
    const keptUsers = userLines.length > 8
      ? [userLines[0], ...userLines.slice(-7)]
      : userLines;
    sections.push(`User goals, constraints & inputs:\n${keptUsers.join('\n')}`);
  }

  if (artifactNotes.length > 0) {
    sections.push(`Artifacts & outputs already created:\n${artifactNotes.slice(-8).join('\n')}`);
  }

  if (assistantLines.length > 0) {
    const keptAssistant = assistantLines.slice(-6);
    sections.push(`Key conclusions & progress so far:\n${keptAssistant.join('\n')}`);
  }

  const combined = sections.join('\n\n').trim();
  if (!combined) return 'Earlier messages in this thread were compacted to fit the context window.';
  if (combined.length <= maxSummaryChars) return combined;
  return `${combined.slice(0, maxSummaryChars - 1).trimEnd()}…`;
}

export function formatCompactedSystemPrompt(
  baseSystemPrompt: string,
  compactionSummary?: string
): string {
  const cleanSummary = (compactionSummary || '').trim();
  if (!cleanSummary) return baseSystemPrompt;
  const block = [
    '[Compacted Earlier Conversation Context — use for continuity without repeating prior replies]',
    cleanSummary,
    '[End of Compacted Context — recent turns follow verbatim]',
  ].join('\n');
  return baseSystemPrompt.trim() ? `${baseSystemPrompt.trim()}\n\n${block}` : block;
}

export interface PrepareCompactionInput {
  messages: ChatMessage[];
  systemPrompt: string;
  modelContextWindow?: string;
  maxOutputTokens: number;
  existingCompaction?: ConversationCompaction;
  forceCompact?: boolean;
}

export interface PrepareCompactionResult {
  apiMessages: ChatMessage[];
  effectiveSystemPrompt: string;
  updatedCompaction?: ConversationCompaction;
  didCompact: boolean;
  estimatedInputTokens: number;
  contextWindowTokens: number;
}

function resolveActiveWindow(
  messages: ChatMessage[],
  existingCompaction?: ConversationCompaction
): { activeMessages: ChatMessage[]; priorAnchorSummary: string | undefined } {
  if (!existingCompaction) {
    return { activeMessages: messages, priorAnchorSummary: undefined };
  }
  const anchorIdx = messages.findIndex(
    (m) => m.id === existingCompaction.compactedUntilMessageId
  );
  if (anchorIdx === -1 || anchorIdx >= messages.length - 1) {
    return { activeMessages: messages, priorAnchorSummary: undefined };
  }
  return {
    activeMessages: messages.slice(anchorIdx + 1),
    priorAnchorSummary: existingCompaction.summary,
  };
}

function sanitizeHistoryTail(messages: ChatMessage[]): ChatMessage[] {
  // Keep only user/assistant messages and ensure the tail starts cleanly if needed
  const clean = messages.filter((m) => m.role === 'user' || m.role === 'assistant');
  return clean;
}

export function prepareApiHistoryWithCompaction(
  input: PrepareCompactionInput
): PrepareCompactionResult {
  const contextWindowTokens = parseContextWindowTokens(input.modelContextWindow);
  const reservedOutput = Math.min(
    Math.max(512, input.maxOutputTokens || 2048),
    Math.floor(contextWindowTokens * 0.3)
  );
  const availableInputBudget = Math.max(2048, contextWindowTokens - reservedOutput);
  const triggerBudget = Math.floor(availableInputBudget * COMPACT_TRIGGER_RATIO);
  const targetBudget = Math.floor(availableInputBudget * COMPACT_TARGET_RATIO);

  const cleanAll = sanitizeHistoryTail(input.messages);
  const { activeMessages, priorAnchorSummary } = resolveActiveWindow(
    cleanAll,
    input.existingCompaction
  );

  const currentSystemPrompt = formatCompactedSystemPrompt(
    input.systemPrompt,
    priorAnchorSummary
  );
  const currentEstimated =
    estimateTextTokens(currentSystemPrompt) + estimateMessagesTokens(activeMessages);

  if (!input.forceCompact && currentEstimated <= triggerBudget) {
    return {
      apiMessages: activeMessages,
      effectiveSystemPrompt: currentSystemPrompt,
      updatedCompaction: priorAnchorSummary ? input.existingCompaction : undefined,
      didCompact: false,
      estimatedInputTokens: currentEstimated,
      contextWindowTokens,
    };
  }

  // Not enough messages in the active window to compact meaningfully unless forced on a huge turn
  if (!input.forceCompact && activeMessages.length < MIN_MESSAGES_TO_COMPACT) {
    return {
      apiMessages: activeMessages,
      effectiveSystemPrompt: currentSystemPrompt,
      updatedCompaction: priorAnchorSummary ? input.existingCompaction : undefined,
      didCompact: false,
      estimatedInputTokens: currentEstimated,
      contextWindowTokens,
    };
  }

  // Try keeping 6 -> 4 -> 2 -> 1 recent messages verbatim until tail + summary fits inside targetBudget
  const keepCandidates =
    activeMessages.length > 6
      ? [6, 4, 2, 1]
      : activeMessages.length > 4
      ? [4, 2, 1]
      : activeMessages.length > 2
      ? [2, 1]
      : [1];

  const maxSummaryChars = Math.min(2800, Math.max(900, Math.floor(availableInputBudget * 0.14 * 3.4)));

  let chosenKeepCount = keepCandidates[keepCandidates.length - 1];
  let chosenSummary = '';
  let chosenPrompt = '';
  let chosenTail: ChatMessage[] = activeMessages.slice(-1);

  for (const keepCount of keepCandidates) {
    if (keepCount >= activeMessages.length) continue;
    let splitIdx = activeMessages.length - keepCount;
    // Prefer starting the verbatim tail on a user message when possible
    if (splitIdx > 1 && activeMessages[splitIdx]?.role === 'assistant') {
      splitIdx -= 1;
    }
    const older = activeMessages.slice(0, splitIdx);
    const tail = activeMessages.slice(splitIdx);
    if (older.length === 0 || tail.length === 0) continue;

    const summary = buildCompactionSummary(older, priorAnchorSummary, maxSummaryChars);
    const promptWithSummary = formatCompactedSystemPrompt(input.systemPrompt, summary);
    const est = estimateTextTokens(promptWithSummary) + estimateMessagesTokens(tail);

    chosenKeepCount = tail.length;
    chosenSummary = summary;
    chosenPrompt = promptWithSummary;
    chosenTail = tail;

    if (est <= targetBudget) {
      break;
    }
  }

  // Fallback if activeMessages had only 1 massive message (or couldn't split cleanly)
  if (!chosenSummary) {
    if (activeMessages.length >= 2) {
      const older = activeMessages.slice(0, activeMessages.length - 1);
      chosenTail = activeMessages.slice(-1);
      chosenSummary = buildCompactionSummary(older, priorAnchorSummary, maxSummaryChars);
      chosenPrompt = formatCompactedSystemPrompt(input.systemPrompt, chosenSummary);
      chosenKeepCount = 1;
    } else {
      return {
        apiMessages: activeMessages,
        effectiveSystemPrompt: currentSystemPrompt,
        updatedCompaction: priorAnchorSummary ? input.existingCompaction : undefined,
        didCompact: false,
        estimatedInputTokens: currentEstimated,
        contextWindowTokens,
      };
    }
  }

  const lastOlderMsg = activeMessages[activeMessages.length - chosenKeepCount - 1];
  if (!lastOlderMsg) {
    return {
      apiMessages: activeMessages,
      effectiveSystemPrompt: currentSystemPrompt,
      updatedCompaction: priorAnchorSummary ? input.existingCompaction : undefined,
      didCompact: false,
      estimatedInputTokens: currentEstimated,
      contextWindowTokens,
    };
  }

  const totalCompactedCount = cleanAll.length - chosenTail.length;
  const newEstimated =
    estimateTextTokens(chosenPrompt) + estimateMessagesTokens(chosenTail);
  const savedTokens = Math.max(0, currentEstimated - newEstimated);

  const updatedCompaction: ConversationCompaction = {
    summary: chosenSummary,
    compactedUntilMessageId: lastOlderMsg.id,
    compactedMessageCount: Math.max(1, totalCompactedCount),
    estimatedSavedTokens:
      (input.existingCompaction?.estimatedSavedTokens || 0) + savedTokens,
    updatedAt: Date.now(),
  };

  return {
    apiMessages: chosenTail,
    effectiveSystemPrompt: chosenPrompt,
    updatedCompaction,
    didCompact: true,
    estimatedInputTokens: newEstimated,
    contextWindowTokens,
  };
}
