import type { WorkspaceSnapshot } from '../services/cpanelSyncClient';
import type {
  AiModeId,
  AttachmentFile,
  ChatMessage,
  Conversation,
  EffortLevel,
  HermesSkill,
  MessageVariant,
  PromptTemplate,
  ResponseStyleId,
  SkillCategory,
  SkillTrustLevel,
} from '../types/chat';
import {
  createConversation,
  generateId,
  stripTransientAttachmentData,
} from './chatStorage';

export const WORKSPACE_BACKUP_FORMAT = 'nuvra-workspace-backup';
export const WORKSPACE_BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 15_000_000;

const MAX_CONVERSATIONS = 500;
const MAX_MESSAGES_PER_CONV = 2000;
const MAX_ATTACHMENTS_PER_MSG = 10;
const MAX_ITEMS = 500;

const VALID_ROLES = new Set(['system', 'user', 'assistant']);
const VALID_STYLES = new Set<ResponseStyleId>([
  'normal',
  'concise',
  'explanatory',
  'formal',
  'indonesian',
]);
const VALID_AI_MODES = new Set<AiModeId>([
  'standard',
  'self-improve',
  'agentic-code',
  'architect',
  'research',
]);
const VALID_EFFORTS = new Set<EffortLevel>(['low', 'medium', 'high', 'max']);
const VALID_PROMPT_CATEGORIES = new Set<PromptTemplate['category']>([
  'Coding',
  'Writing',
  'Architecture',
  'Custom',
]);
const VALID_SKILL_CATEGORIES = new Set<SkillCategory>([
  'Agentic AI',
  'Coding & Workflows',
  'DevOps & Infra',
  'Security & Review',
  'NVIDIA & AI',
  'Finance & Business',
  'Memory & Docs',
  'Research & Strategy',
  'Custom',
]);
const VALID_SKILL_TRUST = new Set<SkillTrustLevel>([
  'Official',
  'Verified',
  'Community',
  'Custom',
]);
const VALID_ATT_KINDS = new Set(['text', 'image', 'document']);

export interface WorkspaceBackupFile extends WorkspaceSnapshot {
  format: typeof WORKSPACE_BACKUP_FORMAT;
  version: typeof WORKSPACE_BACKUP_VERSION;
  exportedAt: number;
}

export interface BackupCounts {
  conversations: number;
  customPrompts: number;
  customSkills: number;
  installedSkillIds: number;
}

export type ParseWorkspaceBackupResult =
  | { ok: true; snapshot: WorkspaceSnapshot; counts: BackupCounts }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown, fallback = '', maxLen = 500_000): string {
  if (typeof value !== 'string') return fallback;
  return value.length > maxLen ? value.slice(0, maxLen) : value;
}

function asSafeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed.slice(0, 2000);
}

function asTimestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : fallback;
}

function sanitizeAttachment(raw: unknown): AttachmentFile | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, '', 260).trim();
  if (!name) return null;
  const kind =
    typeof raw.kind === 'string' && VALID_ATT_KINDS.has(raw.kind)
      ? (raw.kind as AttachmentFile['kind'])
      : undefined;
  return {
    id: asString(raw.id, '', 120).trim() || generateId('att'),
    name,
    size:
      typeof raw.size === 'number' && Number.isFinite(raw.size) && raw.size >= 0
        ? Math.floor(raw.size)
        : 0,
    mimeType: asString(raw.mimeType, 'text/plain', 160),
    kind,
    content: asString(raw.content, ''),
    meta: typeof raw.meta === 'string' ? raw.meta.slice(0, 160) : undefined,
    // Intentionally omit `dataUrl` so imports never bloat browser storage
  };
}

function sanitizeVariant(raw: unknown): MessageVariant | null {
  if (!isRecord(raw) || typeof raw.content !== 'string') return null;
  return {
    content: asString(raw.content, ''),
    reasoning: typeof raw.reasoning === 'string' ? asString(raw.reasoning) : undefined,
    modelId: typeof raw.modelId === 'string' ? raw.modelId.slice(0, 200) : undefined,
    durationMs:
      typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs)
        ? Math.max(0, raw.durationMs)
        : undefined,
    isError: typeof raw.isError === 'boolean' ? raw.isError : undefined,
  };
}

function sanitizeMessage(raw: unknown, now: number): ChatMessage | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.role !== 'string' || !VALID_ROLES.has(raw.role)) return null;
  const content = asString(raw.content, '');
  const attachments = Array.isArray(raw.attachments)
    ? raw.attachments
        .slice(0, MAX_ATTACHMENTS_PER_MSG)
        .map(sanitizeAttachment)
        .filter((item): item is AttachmentFile => item !== null)
    : undefined;
  const variants = Array.isArray(raw.variants)
    ? raw.variants
        .slice(0, 20)
        .map(sanitizeVariant)
        .filter((item): item is MessageVariant => item !== null)
    : undefined;

  return {
    id: asString(raw.id, '', 120).trim() || generateId('msg'),
    role: raw.role as ChatMessage['role'],
    content,
    reasoning: typeof raw.reasoning === 'string' ? asString(raw.reasoning) : undefined,
    attachments: attachments && attachments.length > 0 ? attachments : undefined,
    modelId: typeof raw.modelId === 'string' ? raw.modelId.slice(0, 200) : undefined,
    createdAt: asTimestamp(raw.createdAt, now),
    durationMs:
      typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs)
        ? Math.max(0, raw.durationMs)
        : undefined,
    isError: typeof raw.isError === 'boolean' ? raw.isError : undefined,
    variants: variants && variants.length > 0 ? variants : undefined,
    activeVariantIndex:
      typeof raw.activeVariantIndex === 'number' &&
      Number.isInteger(raw.activeVariantIndex) &&
      raw.activeVariantIndex >= 0
        ? raw.activeVariantIndex
        : undefined,
  };
}

function sanitizeConversation(raw: unknown, now: number): Conversation | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (!Array.isArray(raw.messages)) return null;

  const base = createConversation();
  const messages = raw.messages
    .slice(0, MAX_MESSAGES_PER_CONV)
    .map((m) => sanitizeMessage(m, now))
    .filter((m): m is ChatMessage => m !== null);

  const createdAt = asTimestamp(raw.createdAt, now);
  const updatedAt = asTimestamp(raw.updatedAt, createdAt);

  return {
    ...base,
    id: raw.id.trim().slice(0, 120),
    title: asString(raw.title, 'Imported chat', 200).trim() || 'Imported chat',
    modelId: asString(raw.modelId, base.modelId, 200).trim() || base.modelId,
    styleId:
      typeof raw.styleId === 'string' && VALID_STYLES.has(raw.styleId as ResponseStyleId)
        ? (raw.styleId as ResponseStyleId)
        : base.styleId,
    aiMode:
      typeof raw.aiMode === 'string' && VALID_AI_MODES.has(raw.aiMode as AiModeId)
        ? (raw.aiMode as AiModeId)
        : base.aiMode,
    effortLevel:
      typeof raw.effortLevel === 'string' &&
      VALID_EFFORTS.has(raw.effortLevel as EffortLevel)
        ? (raw.effortLevel as EffortLevel)
        : base.effortLevel,
    extendedThinking:
      typeof raw.extendedThinking === 'boolean' ? raw.extendedThinking : false,
    activeSkillIds: Array.isArray(raw.activeSkillIds)
      ? raw.activeSkillIds
          .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
          .slice(0, 50)
          .map((id) => id.trim().slice(0, 120))
      : [],
    pinned: typeof raw.pinned === 'boolean' ? raw.pinned : false,
    systemPrompt: asString(raw.systemPrompt, base.systemPrompt, 40_000),
    temperature:
      typeof raw.temperature === 'number' && Number.isFinite(raw.temperature)
        ? Math.min(2, Math.max(0, raw.temperature))
        : base.temperature,
    maxTokens:
      typeof raw.maxTokens === 'number' && Number.isFinite(raw.maxTokens)
        ? Math.min(16384, Math.max(64, Math.floor(raw.maxTokens)))
        : base.maxTokens,
    messages,
    createdAt,
    updatedAt,
  };
}

function sanitizePrompt(raw: unknown): PromptTemplate | null {
  if (!isRecord(raw)) return null;
  const title = asString(raw.title, '', 160).trim();
  const prompt = asString(raw.prompt, '', 40_000);
  if (!title || !prompt.trim()) return null;
  return {
    id: asString(raw.id, '', 120).trim() || generateId('tpl'),
    title,
    category:
      typeof raw.category === 'string' &&
      VALID_PROMPT_CATEGORIES.has(raw.category as PromptTemplate['category'])
        ? (raw.category as PromptTemplate['category'])
        : 'Custom',
    description: asString(raw.description, '', 400),
    prompt,
    systemPrompt:
      typeof raw.systemPrompt === 'string' ? raw.systemPrompt.slice(0, 20_000) : undefined,
    isCustom: true,
  };
}

function sanitizeSkill(raw: unknown): HermesSkill | null {
  if (!isRecord(raw)) return null;
  const name = asString(raw.name, '', 160).trim();
  const instructions = asString(raw.instructions, '', 80_000);
  if (!name || !instructions.trim()) return null;
  const rawSlug = asString(raw.slug, '', 120).trim();
  const slug =
    rawSlug ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') ||
    generateId('skill');
  return {
    id: asString(raw.id, '', 120).trim() || generateId('skill'),
    slug,
    name,
    source: asString(raw.source, 'Imported', 120),
    trust:
      typeof raw.trust === 'string' &&
      VALID_SKILL_TRUST.has(raw.trust as SkillTrustLevel)
        ? (raw.trust as SkillTrustLevel)
        : 'Custom',
    category:
      typeof raw.category === 'string' &&
      VALID_SKILL_CATEGORIES.has(raw.category as SkillCategory)
        ? (raw.category as SkillCategory)
        : 'Custom',
    description: asString(raw.description, '', 500),
    instructions,
    installCommand:
      typeof raw.installCommand === 'string'
        ? raw.installCommand.slice(0, 300)
        : undefined,
    marketplaceUrl: asSafeHttpUrl(raw.marketplaceUrl),
    sourceUrl: asSafeHttpUrl(raw.sourceUrl),
    isCustom: true,
  };
}

/**
 * Serializes the workspace snapshot into a versioned JSON backup.
 * Strips inline image `dataUrl` strings and never includes auth tokens or secrets.
 */
export function serializeWorkspaceBackup(snapshot: WorkspaceSnapshot): string {
  const now = Date.now();
  const payload: WorkspaceBackupFile = {
    format: WORKSPACE_BACKUP_FORMAT,
    version: WORKSPACE_BACKUP_VERSION,
    exportedAt: now,
    updatedAt: asTimestamp(snapshot.updatedAt, now),
    conversations: stripTransientAttachmentData(snapshot.conversations),
    customPrompts: snapshot.customPrompts,
    customSkills: snapshot.customSkills,
    installedSkillIds: snapshot.installedSkillIds,
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates and sanitizes an imported JSON workspace backup file.
 */
export function parseWorkspaceBackup(rawText: string): ParseWorkspaceBackupResult {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { ok: false, error: 'Backup file is empty.' };
  }
  if (rawText.length > MAX_BACKUP_BYTES) {
    return { ok: false, error: 'Backup file exceeds the 15 MB limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Choose a Nuvra workspace backup.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  if (
    parsed.format !== undefined &&
    parsed.format !== WORKSPACE_BACKUP_FORMAT
  ) {
    return {
      ok: false,
      error: 'Unsupported backup format. Expected a Nuvra workspace backup file.',
    };
  }

  const hasKnownArray =
    Array.isArray(parsed.conversations) ||
    Array.isArray(parsed.customPrompts) ||
    Array.isArray(parsed.customSkills) ||
    Array.isArray(parsed.installedSkillIds);

  if (!hasKnownArray) {
    return {
      ok: false,
      error: 'Backup file does not contain conversations, prompts, or skills.',
    };
  }

  const now = Date.now();
  const conversations = Array.isArray(parsed.conversations)
    ? parsed.conversations
        .slice(0, MAX_CONVERSATIONS)
        .map((c) => sanitizeConversation(c, now))
        .filter((c): c is Conversation => c !== null)
    : [];

  const customPrompts = Array.isArray(parsed.customPrompts)
    ? parsed.customPrompts
        .slice(0, MAX_ITEMS)
        .map(sanitizePrompt)
        .filter((p): p is PromptTemplate => p !== null)
    : [];

  const customSkills = Array.isArray(parsed.customSkills)
    ? parsed.customSkills
        .slice(0, MAX_ITEMS)
        .map(sanitizeSkill)
        .filter((s): s is HermesSkill => s !== null)
    : [];

  const installedSkillIds = Array.isArray(parsed.installedSkillIds)
    ? Array.from(
        new Set(
          parsed.installedSkillIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .slice(0, MAX_ITEMS)
            .map((id) => id.trim().slice(0, 120))
        )
      )
    : [];

  return {
    ok: true,
    snapshot: {
      conversations,
      customPrompts,
      customSkills,
      installedSkillIds,
      updatedAt: asTimestamp(parsed.updatedAt ?? parsed.exportedAt, now),
    },
    counts: {
      conversations: conversations.length,
      customPrompts: customPrompts.length,
      customSkills: customSkills.length,
      installedSkillIds: installedSkillIds.length,
    },
  };
}

export function downloadWorkspaceBackup(snapshot: WorkspaceSnapshot): void {
  const json = serializeWorkspaceBackup(snapshot);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nuvra-workspace-${dateStamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
