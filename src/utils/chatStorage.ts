import { DEFAULT_INSTALLED_SKILL_IDS } from '../data/hermesSkills';
import {
  DEFAULT_MODEL_ID,
  DEFAULT_SYSTEM_PROMPT,
  NVIDIA_MODELS,
} from '../data/models';
import type {
  AppwriteConfig,
  AuthSession,
  Conversation,
  CpanelSyncConfig,
  HermesSkill,
  ModelCapabilityOverride,
  ModelCapabilityOverrides,
  NvidiaModel,
  PromptTemplate,
} from '../types/chat';
import { enrichModel } from './modelCapabilities';
import { resolveWebSearchMode } from './webSearch';

export const CONVERSATIONS_STORAGE_KEY = 'nuvra_studio_conversations_v1';
export const APPWRITE_CONFIG_STORAGE_KEY = 'nuvra_studio_appwrite_config_v1';
export const THEME_STORAGE_KEY = 'nuvra_studio_theme_v1';
export const MODELS_STORAGE_KEY = 'nuvra_studio_models_v1';
export const MODEL_OVERRIDES_STORAGE_KEY = 'nuvra_studio_model_overrides_v1';
export const CUSTOM_PROMPTS_STORAGE_KEY = 'nuvra_studio_custom_prompts_v1';
export const INSTALLED_SKILLS_STORAGE_KEY = 'nuvra_studio_installed_skills_v1';
export const CUSTOM_SKILLS_STORAGE_KEY = 'nuvra_studio_custom_skills_v1';
export const AUTH_SESSION_STORAGE_KEY = 'nuvra_studio_auth_session_v1';
export const CPANEL_SYNC_CONFIG_STORAGE_KEY = 'nuvra_studio_cpanel_sync_config_v1';

export function createConversation(
  overrides: Partial<Conversation> = {}
): Conversation {
  const now = Date.now();
  return {
    id: generateId('conv'),
    title: 'New chat',
    modelId: DEFAULT_MODEL_ID,
    styleId: 'normal',
    aiMode: 'standard',
    effortLevel: 'medium',
    extendedThinking: false,
    webSearchEnabled: true,
    webSearchMode: 'auto',
    activeSkillIds: [],
    pinned: false,
    systemPrompt: DEFAULT_SYSTEM_PROMPT,
    temperature: 0.6,
    maxTokens: 2048,
    messages: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function deriveChatTitle(promptText: string): string {
  const clean = promptText.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New chat';
  if (clean.length <= 44) return clean;
  return `${clean.slice(0, 41).trimEnd()}...`;
}

export type DateBucket = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Older';

export interface GroupedConversations {
  label: DateBucket;
  items: Conversation[];
}

export function groupConversationsByDate(
  conversations: Conversation[],
  nowMs = Date.now()
): GroupedConversations[] {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStart = startOfToday.getTime();
  const yesterdayStart = todayStart - 86_400_000;
  const sevenDaysStart = todayStart - 7 * 86_400_000;

  const buckets: Record<DateBucket, Conversation[]> = {
    Today: [],
    Yesterday: [],
    'Previous 7 days': [],
    Older: [],
  };

  const sorted = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const conv of sorted) {
    if (conv.updatedAt >= todayStart) {
      buckets.Today.push(conv);
    } else if (conv.updatedAt >= yesterdayStart) {
      buckets.Yesterday.push(conv);
    } else if (conv.updatedAt >= sevenDaysStart) {
      buckets['Previous 7 days'].push(conv);
    } else {
      buckets.Older.push(conv);
    }
  }

  const order: DateBucket[] = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];
  return order
    .filter((label) => buckets[label].length > 0)
    .map((label) => ({ label, items: buckets[label] }));
}

export function exportConversationToMarkdown(conversation: Conversation): string {
  const lines: string[] = [
    `# ${conversation.title}`,
    '',
    `Model: ${conversation.modelId}`,
    '',
  ];

  for (const msg of conversation.messages) {
    if (msg.role === 'system') continue;
    const speaker = msg.role === 'user' ? 'User' : 'Assistant';
    lines.push(`## ${speaker}`);
    if (msg.reasoning) {
      lines.push('');
      lines.push('<details><summary>Thought process</summary>');
      lines.push('');
      lines.push(msg.reasoning);
      lines.push('');
      lines.push('</details>');
    }
    lines.push('');
    lines.push(msg.content);
    lines.push('');
  }

  return lines.join('\n');
}

export const DEFAULT_APPWRITE_FUNCTION_URL = 'https://api-nuvra.appwrite.network/';

export function getDefaultAppwriteConfig(): AppwriteConfig {
  const env = (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string> }).env) || {};
  const envFunctionUrl = env.VITE_APPWRITE_FUNCTION_URL?.trim() || '';
  const endpoint = env.VITE_APPWRITE_ENDPOINT?.trim() || 'https://cloud.appwrite.io/v1';
  const projectId = env.VITE_APPWRITE_PROJECT_ID?.trim() || '';
  const functionId = env.VITE_APPWRITE_FUNCTION_ID?.trim() || '';

  const useSdkFromEnv = Boolean(!envFunctionUrl && projectId && functionId);
  const mode: AppwriteConfig['mode'] = useSdkFromEnv ? 'appwrite-sdk' : 'function-url';
  const functionUrl = envFunctionUrl || DEFAULT_APPWRITE_FUNCTION_URL;

  return {
    mode,
    functionUrl,
    endpoint,
    projectId,
    functionId,
  };
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((c: Partial<Conversation>) => {
      const webSearchMode = resolveWebSearchMode(c);
      const messages = Array.isArray(c.messages)
        ? c.messages.map((m) =>
            m && (m.webSearchSearching || m.resumeStatus)
              ? { ...m, webSearchSearching: false, resumeStatus: undefined }
              : m
          )
        : [];
      const rawCompaction = c.compaction;
      const validCompaction =
        rawCompaction &&
        typeof rawCompaction === 'object' &&
        typeof rawCompaction.summary === 'string' &&
        rawCompaction.summary.trim().length > 0 &&
        typeof rawCompaction.compactedUntilMessageId === 'string' &&
        rawCompaction.compactedUntilMessageId.trim().length > 0
          ? {
              summary: rawCompaction.summary,
              compactedUntilMessageId: rawCompaction.compactedUntilMessageId,
              compactedMessageCount:
                typeof rawCompaction.compactedMessageCount === 'number'
                  ? rawCompaction.compactedMessageCount
                  : 0,
              estimatedSavedTokens:
                typeof rawCompaction.estimatedSavedTokens === 'number'
                  ? rawCompaction.estimatedSavedTokens
                  : undefined,
              updatedAt:
                typeof rawCompaction.updatedAt === 'number'
                  ? rawCompaction.updatedAt
                  : Date.now(),
            }
          : undefined;
      return {
        ...createConversation(),
        ...c,
        compaction: validCompaction,
        webSearchMode,
        webSearchEnabled: webSearchMode !== 'off',
        activeSkillIds: Array.isArray(c.activeSkillIds) ? c.activeSkillIds : [],
        messages,
      };
    });
  } catch {
    return [];
  }
}

export interface SaveConversationsResult {
  ok: boolean;
  trimmed?: boolean;
  error?: string;
}

const TRIMMED_ATTACHMENT_LIMIT = 400;

/**
 * Returns a shallow-cloned conversations list with heavy inline image `dataUrl`
 * strings removed so `localStorage` and remote workspace snapshots stay compact.
 * In-memory React state retains `dataUrl` thumbnails for the active session.
 */
export function stripTransientAttachmentData(
  conversations: Conversation[]
): Conversation[] {
  return conversations.map((conv) => {
    let convChanged = false;
    const nextMessages = conv.messages.map((msg) => {
      if (!msg.attachments || msg.attachments.length === 0) return msg;
      let msgChanged = false;
      const nextAttachments = msg.attachments.map((att) => {
        if (att.kind === 'image' && att.dataUrl !== undefined) {
          msgChanged = true;
          const { dataUrl: _omit, ...rest } = att;
          return rest;
        }
        return att;
      });
      if (!msgChanged) return msg;
      convChanged = true;
      return { ...msg, attachments: nextAttachments };
    });
    return convChanged ? { ...conv, messages: nextMessages } : conv;
  });
}

function trimOlderAttachmentText(
  conversations: Conversation[],
  preserveCount: number
): { list: Conversation[]; changed: boolean } {
  const newestIds = new Set(
    [...conversations]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, preserveCount)
      .map((c) => c.id)
  );
  let changed = false;
  const list = conversations.map((conv) => {
    if (newestIds.has(conv.id)) return conv;
    return {
      ...conv,
      messages: conv.messages.map((msg) => {
        if (!msg.attachments || msg.attachments.length === 0) return msg;
        return {
          ...msg,
          attachments: msg.attachments.map((att) => {
            if (att.content.length <= TRIMMED_ATTACHMENT_LIMIT) return att;
            changed = true;
            return {
              ...att,
              content: `${att.content.slice(0, TRIMMED_ATTACHMENT_LIMIT)}\n\n[Attachment text trimmed to fit browser storage.]`,
            };
          }),
        };
      }),
    };
  });
  return { list, changed };
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014
  );
}

export function saveConversations(
  conversations: Conversation[]
): SaveConversationsResult {
  const stripped = stripTransientAttachmentData(conversations);
  try {
    localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(stripped));
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      for (const preserveCount of [1, 0]) {
        const { list, changed } = trimOlderAttachmentText(stripped, preserveCount);
        if (!changed) continue;
        try {
          localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(list));
          return { ok: true, trimmed: true };
        } catch {
          // Try next fallback level
        }
      }
      return {
        ok: false,
        error:
          'Browser storage is full. Older or current chats could not be saved locally — delete unused chats or export important ones.',
      };
    }
    return {
      ok: false,
      error: 'Unable to save chat history to browser storage in this window.',
    };
  }
}

export function loadAppwriteConfig(): AppwriteConfig {
  const defaults = getDefaultAppwriteConfig();
  try {
    const raw = localStorage.getItem(APPWRITE_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppwriteConfig> & { mode?: string };
    const { proxySecret: _discarded, mode: rawMode, functionUrl: rawUrl, ...safeParsed } = parsed;
    const validMode: AppwriteConfig['mode'] =
      rawMode === 'appwrite-sdk' ? 'appwrite-sdk' : 'function-url';
    const functionUrl =
      typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl.trim() : defaults.functionUrl;
    return {
      ...defaults,
      ...safeParsed,
      mode: validMode,
      functionUrl,
    };
  } catch {
    return defaults;
  }
}

export function saveAppwriteConfig(config: AppwriteConfig): void {
  try {
    const { proxySecret: _omit, ...persistable } = config;
    localStorage.setItem(
      APPWRITE_CONFIG_STORAGE_KEY,
      JSON.stringify(persistable)
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadCachedModels(): NvidiaModel[] {
  try {
    const raw = localStorage.getItem(MODELS_STORAGE_KEY);
    if (!raw) return NVIDIA_MODELS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return NVIDIA_MODELS;
    const curatedById = new Map(NVIDIA_MODELS.map((m) => [m.id, m]));
    const hydrated: NvidiaModel[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object' || typeof (item as { id?: unknown }).id !== 'string') {
        continue;
      }
      const model = item as NvidiaModel;
      const curated = curatedById.get(model.id);
      if (curated && model.capabilitySource !== 'metadata') {
        hydrated.push({
          ...curated,
          contextWindow:
            model.contextWindow && model.contextWindow !== 'Live'
              ? model.contextWindow
              : curated.contextWindow,
        });
      } else {
        hydrated.push(enrichModel(model));
      }
    }
    return hydrated.length > 0 ? hydrated : NVIDIA_MODELS;
  } catch {
    return NVIDIA_MODELS;
  }
}

export function saveCachedModels(models: NvidiaModel[]): void {
  try {
    localStorage.setItem(MODELS_STORAGE_KEY, JSON.stringify(models));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadModelCapabilityOverrides(): ModelCapabilityOverrides {
  try {
    const raw = localStorage.getItem(MODEL_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: ModelCapabilityOverrides = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!id || !value || typeof value !== 'object' || Array.isArray(value)) continue;
      const entry = value as Record<string, unknown>;
      const override: ModelCapabilityOverride = {};
      if (typeof entry.supportsReasoning === 'boolean') {
        override.supportsReasoning = entry.supportsReasoning;
      }
      if (typeof entry.supportsVision === 'boolean') {
        override.supportsVision = entry.supportsVision;
      }
      if (Object.keys(override).length > 0) {
        clean[id] = override;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveModelCapabilityOverrides(overrides: ModelCapabilityOverrides): void {
  try {
    localStorage.setItem(MODEL_OVERRIDES_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadCustomPrompts(): PromptTemplate[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PROMPTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPrompts(prompts: PromptTemplate[]): void {
  try {
    localStorage.setItem(CUSTOM_PROMPTS_STORAGE_KEY, JSON.stringify(prompts));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadInstalledSkillIds(): string[] {
  try {
    const raw = localStorage.getItem(INSTALLED_SKILLS_STORAGE_KEY);
    if (!raw) return DEFAULT_INSTALLED_SKILL_IDS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_INSTALLED_SKILL_IDS;
  } catch {
    return DEFAULT_INSTALLED_SKILL_IDS;
  }
}

export function saveInstalledSkillIds(ids: string[]): void {
  try {
    localStorage.setItem(INSTALLED_SKILLS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadCustomSkills(): HermesSkill[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SKILLS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomSkills(skills: HermesSkill[]): void {
  try {
    localStorage.setItem(CUSTOM_SKILLS_STORAGE_KEY, JSON.stringify(skills));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export const DEFAULT_CPANEL_API_URL = 'https://api.udink.xyz';

export function getDefaultCpanelSyncConfig(
  envOverride?: Record<string, string | undefined>
): CpanelSyncConfig {
  const env =
    envOverride ??
    ((typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env) ||
      {});
  const apiBaseUrl = env.VITE_CPANEL_API_URL?.trim() || DEFAULT_CPANEL_API_URL;
  return {
    mode: apiBaseUrl ? 'cpanel-api' : 'local-fallback',
    apiBaseUrl,
    autoSync: true,
  };
}

export function loadCpanelSyncConfig(
  envOverride?: Record<string, string | undefined>
): CpanelSyncConfig {
  const defaults = getDefaultCpanelSyncConfig(envOverride);
  try {
    const raw = localStorage.getItem(CPANEL_SYNC_CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CpanelSyncConfig> & { mode?: string };
    const validMode: CpanelSyncConfig['mode'] =
      parsed.mode === 'cpanel-api' || parsed.mode === 'local-fallback'
        ? parsed.mode
        : defaults.mode;
    const parsedUrl =
      typeof parsed.apiBaseUrl === 'string' ? parsed.apiBaseUrl.trim() : '';
    const apiBaseUrl =
      validMode === 'cpanel-api' ? parsedUrl || defaults.apiBaseUrl : parsedUrl;
    const resolvedMode: CpanelSyncConfig['mode'] =
      validMode === 'cpanel-api' && !apiBaseUrl ? 'local-fallback' : validMode;

    return {
      mode: resolvedMode,
      apiBaseUrl,
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : defaults.autoSync,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : undefined,
    };
  } catch {
    return defaults;
  }
}

export function saveCpanelSyncConfig(config: CpanelSyncConfig): void {
  try {
    localStorage.setItem(CPANEL_SYNC_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resetCpanelSyncConfig(
  envOverride?: Record<string, string | undefined>
): CpanelSyncConfig {
  try {
    localStorage.removeItem(CPANEL_SYNC_CONFIG_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
  return getDefaultCpanelSyncConfig(envOverride);
}

export function loadAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed?.token || !parsed?.user?.email) return null;
    if (parsed.expiresAt && parsed.expiresAt < Date.now()) {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      return;
    }
    localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
