export type AppwriteConnectionMode = 'function-url' | 'appwrite-sdk';

export interface AppwriteConfig {
  mode: AppwriteConnectionMode;
  functionUrl: string;
  endpoint: string;
  projectId: string;
  functionId: string;
  /** Optional shared secret for X-Proxy-Secret; kept strictly in session memory (never saved to localStorage). */
  proxySecret?: string;
}

export type ResponseStyleId =
  | 'normal'
  | 'concise'
  | 'explanatory'
  | 'formal'
  | 'indonesian';

export interface ResponseStyle {
  id: ResponseStyleId;
  name: string;
  description: string;
  instruction: string;
}

export type AiModeId =
  | 'standard'
  | 'self-improve'
  | 'agentic-code'
  | 'architect'
  | 'research';

export interface AiModeOption {
  id: AiModeId;
  name: string;
  shortLabel: string;
  description: string;
  instruction: string;
}

export type EffortLevel = 'low' | 'medium' | 'high' | 'max';

export interface EffortLevelOption {
  id: EffortLevel;
  name: string;
  description: string;
  recommendedMaxTokens: number;
  recommendedTemperature: number;
  instruction: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  category: 'Coding' | 'Writing' | 'Architecture' | 'Custom';
  description: string;
  prompt: string;
  systemPrompt?: string;
  isCustom?: boolean;
}

export type ReasoningMode = 'none' | 'toggle' | 'always';

export type ReasoningProtocol =
  | 'none'
  | 'native'
  | 'enable-thinking'
  | 'thinking'
  | 'reasoning-effort'
  | 'nemotron-system'
  | 'slash-think';

export type CapabilitySource = 'metadata' | 'catalog' | 'heuristic';

export interface ModelCapabilityOverride {
  supportsReasoning?: boolean;
  supportsVision?: boolean;
}

export type ModelCapabilityOverrides = Record<string, ModelCapabilityOverride>;

export interface NvidiaModel {
  id: string;
  name: string;
  provider: string;
  contextWindow: string;
  description: string;
  supportsReasoning?: boolean;
  reasoningMode?: ReasoningMode;
  reasoningProtocol?: ReasoningProtocol;
  supportsVision?: boolean;
  capabilitySource?: CapabilitySource;
  speedTag: string;
}

export interface AttachmentFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  kind?: 'text' | 'image' | 'document' | 'file';
  content: string;
  dataUrl?: string;
  meta?: string;
  remoteUploadId?: string;
  storage?: 'local' | 'cpanel';
}

export interface ArtifactItem {
  id: string;
  title: string;
  language: string;
  content: string;
  previewable: boolean;
  /** False while the code fence is still streaming or was truncated before closing. */
  isComplete?: boolean;
  /** Sibling CSS blocks from the same message auto-inlined into HTML live preview. */
  extraCss?: string[];
  /** Sibling JS blocks from the same message auto-inlined into HTML live preview. */
  extraJs?: string[];
  /** Block index in parseMarkdownBlocks for reliable inline preview matching. */
  blockIndex?: number;
}

export type WebSearchMode = 'auto' | 'on' | 'off';

export type WebSearchSource =
  | 'duckduckgo'
  | 'bing-news'
  | 'google-news'
  | 'wikipedia'
  | 'web';

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  displayUrl?: string;
  publishedAt?: string;
  source: WebSearchSource;
}

export interface MessageVariant {
  content: string;
  reasoning?: string;
  modelId?: string;
  durationMs?: number;
  isError?: boolean;
  streamError?: string;
  webSearchQuery?: string;
  webSearchResults?: WebSearchResult[];
  webSearchWarning?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoning?: string;
  attachments?: AttachmentFile[];
  modelId?: string;
  createdAt: number;
  durationMs?: number;
  sourceMode?: AppwriteConnectionMode;
  isError?: boolean;
  streamError?: string;
  webSearchQuery?: string;
  webSearchResults?: WebSearchResult[];
  webSearchWarning?: string;
  webSearchSearching?: boolean;
  /** Transient live status while automatically reconnecting/continuing an interrupted stream. */
  resumeStatus?: string;
  resumeAttempt?: number;
  variants?: MessageVariant[];
  activeVariantIndex?: number;
}

export type SkillCategory =
  | 'Agentic AI'
  | 'Coding & Workflows'
  | 'DevOps & Infra'
  | 'Security & Review'
  | 'NVIDIA & AI'
  | 'Finance & Business'
  | 'Memory & Docs'
  | 'Research & Strategy'
  | 'Custom';

export type SkillTrustLevel = 'Official' | 'Verified' | 'Community' | 'Custom';

export interface HermesSkill {
  id: string;
  slug: string;
  name: string;
  source: string;
  trust: SkillTrustLevel;
  category: SkillCategory;
  stars?: number;
  description: string;
  instructions: string;
  installCommand?: string;
  marketplaceUrl?: string;
  sourceUrl?: string;
  isCustom?: boolean;
}

export interface ConversationCompaction {
  summary: string;
  compactedUntilMessageId: string;
  compactedMessageCount: number;
  estimatedSavedTokens?: number;
  updatedAt: number;
}

export interface Conversation {
  id: string;
  title: string;
  modelId: string;
  styleId: ResponseStyleId;
  aiMode: AiModeId;
  effortLevel: EffortLevel;
  extendedThinking: boolean;
  webSearchEnabled?: boolean;
  webSearchMode?: WebSearchMode;
  activeSkillIds: string[];
  pinned?: boolean;
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  compaction?: ConversationCompaction;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface StarterPrompt {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  recommendedModelId?: string;
}

export type CpanelSyncMode = 'local-fallback' | 'cpanel-api';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatarColor: string;
  avatarUrl?: string;
  createdAt: number;
}

export interface AuthSession {
  token: string;
  user: UserAccount;
  source: CpanelSyncMode;
  expiresAt?: number;
}

export interface CpanelSyncConfig {
  mode: CpanelSyncMode;
  apiBaseUrl: string;
  autoSync: boolean;
  lastSyncedAt?: number;
}

export type SyncStateStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

export type UserApiKeyProvider = 'nvidia' | 'openai-compatible';

export interface UserApiKeyItem {
  id: string;
  label: string;
  provider: UserApiKeyProvider;
  keyHint: string;
  isActive: boolean;
  priority: number;
  lastUsedAt?: number | null;
  createdAt: number;
}
