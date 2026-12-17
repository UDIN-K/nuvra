import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUpRight,
  Brain,
  Check,
  Eye,
  Layers,
  LayoutTemplate,
  LogIn,
  Menu,
  Network,
  PanelLeft,
  PenLine,
  Scale,
  Settings,
  X,
  Zap,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AppwriteModal } from './components/AppwriteModal';
import { ArtifactPanel } from './components/ArtifactPanel';
import { AuthModal } from './components/AuthModal';
import { ChatComposer } from './components/ChatComposer';
import { ExportMenu } from './components/ExportMenu';
import { MessageItem } from './components/MessageItem';
import { NuvraMark } from './components/NuvraMark';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PromptLibraryModal } from './components/PromptLibraryModal';
import { Sidebar } from './components/Sidebar';
import { SkillLibraryModal } from './components/SkillLibraryModal';
import { UserAvatar } from './components/UserAvatar';
import { HERMES_MARKETPLACE_SKILLS } from './data/hermesSkills';
import { AI_MODES, EFFORT_LEVELS, STARTER_PROMPTS } from './data/models';
import {
  buildProxyUserAuth,
  StreamCompletionError,
  fetchAvailableModels,
  runChatCompletion,
  runWebSearch,
} from './services/appwriteClient';
import {
  canUploadToCpanel,
  downloadUserUpload,
  getLocalActiveApiKeys,
  logoutUser,
  mergeWorkspaceSnapshots,
  pullWorkspaceSync,
  pushWorkspaceSync,
} from './services/cpanelSyncClient';
import type {
  AiModeId,
  AppwriteConfig,
  ArtifactItem,
  AttachmentFile,
  AuthSession,
  ChatMessage,
  Conversation,
  CpanelSyncConfig,
  EffortLevel,
  HermesSkill,
  MessageVariant,
  ModelCapabilityOverride,
  ModelCapabilityOverrides,
  NvidiaModel,
  PromptTemplate,
  ResponseStyleId,
  SyncStateStatus,
  WebSearchMode,
  WebSearchResult,
} from './types/chat';
import {
  MAX_AUTO_RESUME_ATTEMPTS,
  MAX_REASONING_CARRY_CHARS,
  buildAutoResumePlan,
  classifyStreamInterruption,
  detectIncompleteCompletion,
  mergeResumedOutput,
  sleepAbortable,
  splitStreamOutput,
  trimWithHeadTail,
} from './utils/streamRecovery';
import {
  createConversation,
  deriveChatTitle,
  exportConversationToMarkdown,
  generateId,
  loadAppwriteConfig,
  loadAuthSession,
  loadCachedModels,
  loadConversations,
  loadCpanelSyncConfig,
  loadCustomPrompts,
  loadCustomSkills,
  loadInstalledSkillIds,
  loadModelCapabilityOverrides,
  resetCpanelSyncConfig,
  saveAppwriteConfig,
  saveAuthSession,
  saveCachedModels,
  saveConversations,
  saveCpanelSyncConfig,
  saveCustomPrompts,
  saveCustomSkills,
  saveInstalledSkillIds,
  saveModelCapabilityOverrides,
  stripTransientAttachmentData,
  THEME_STORAGE_KEY,
  type SaveConversationsResult,
} from './utils/chatStorage';
import {
  isContextOverflowError,
  prepareApiHistoryWithCompaction,
} from './utils/contextCompaction';
import { extractArtifacts, parseThinkTags } from './utils/messageParser';
import {
  computeModelSwitchPatch,
  resolveModelCapabilities,
} from './utils/modelCapabilities';
import {
  downloadWorkspaceBackup,
  MAX_BACKUP_BYTES,
  parseWorkspaceBackup,
} from './utils/workspaceBackup';
import {
  buildSearchQueryFromPrompt,
  buildWebSearchToolInstruction,
  cycleWebSearchMode,
  decideAutoWebSearch,
  extractModelSearchRequest,
  isPotentialSearchTagPrefix,
  resolveWebSearchMode,
  stripModelSearchTags,
} from './utils/webSearch';

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage error
  }
  return 'light';
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const loaded = loadConversations();
    return loaded.length > 0 ? loaded : [createConversation()];
  });
  const [activeId, setActiveId] = useState<string>(() => {
    const loaded = loadConversations();
    return loaded[0]?.id || '';
  });

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [appwriteConfig, setAppwriteConfig] = useState<AppwriteConfig>(loadAppwriteConfig);
  const [models, setModels] = useState<NvidiaModel[]>(loadCachedModels);
  const [modelOverrides, setModelOverrides] = useState<ModelCapabilityOverrides>(
    loadModelCapabilityOverrides
  );
  const [modelSwitchNotice, setModelSwitchNotice] = useState<string | null>(null);
  const [customPrompts, setCustomPrompts] = useState<PromptTemplate[]>(loadCustomPrompts);
  const [installedSkillIds, setInstalledSkillIds] = useState<string[]>(loadInstalledSkillIds);
  const [customSkills, setCustomSkills] = useState<HermesSkill[]>(loadCustomSkills);
  const [isRefreshingModels, setIsRefreshingModels] = useState(false);
  const [appwriteModalOpen, setAppwriteModalOpen] = useState(false);
  const [promptLibraryOpen, setPromptLibraryOpen] = useState(false);
  const [skillLibraryOpen, setSkillLibraryOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSession | null>(loadAuthSession);
  const [localKeysVersion, setLocalKeysVersion] = useState(0);
  const [cpanelSyncConfig, setCpanelSyncConfig] =
    useState<CpanelSyncConfig>(loadCpanelSyncConfig);
  const [syncStatus, setSyncStatus] = useState<SyncStateStatus>(() =>
    loadAuthSession() ? 'synced' : 'idle'
  );
  const [prefillPrompt, setPrefillPrompt] = useState<string | undefined>(undefined);
  const [activeArtifact, setActiveArtifact] = useState<ArtifactItem | null>(null);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [backupNotice, setBackupNotice] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const userAuthForProxy = useMemo(() => {
    void localKeysVersion;
    return buildProxyUserAuth(
      authSession,
      authSession?.source === 'local-fallback'
        ? getLocalActiveApiKeys(authSession)
        : []
    );
  }, [authSession, localKeysVersion]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const threadScrollRef = useRef<HTMLDivElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const syncTimerRef = useRef<number | null>(null);
  const dismissedWarningRef = useRef<string | null>(null);
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  const activeConversation = useMemo(() => {
    return conversations.find((c) => c.id === activeId) || conversations[0];
  }, [conversations, activeId]);

  const allSkills = useMemo(
    () => [...customSkills, ...HERMES_MARKETPLACE_SKILLS],
    [customSkills]
  );

  const installedSkills = useMemo(
    () => allSkills.filter((s) => installedSkillIds.includes(s.id)),
    [allSkills, installedSkillIds]
  );

  const activeSkills = useMemo(() => {
    const activeIds = activeConversation?.activeSkillIds || [];
    return allSkills.filter((s) => activeIds.includes(s.id));
  }, [allSkills, activeConversation?.activeSkillIds]);

  useEffect(() => {
    if (!activeId && activeConversation) {
      setActiveId(activeConversation.id);
    }
  }, [activeId, activeConversation]);

  const handleSaveConversationsResult = useCallback((res: SaveConversationsResult) => {
    if (res.ok && !res.trimmed) {
      dismissedWarningRef.current = null;
      setStorageWarning((prev) => (prev === null ? prev : null));
      return;
    }
    const nextMsg = res.trimmed
      ? 'Browser storage is nearly full — older attachment text was trimmed to keep your chats saved.'
      : res.error || 'Could not save chat history to browser storage.';
    if (dismissedWarningRef.current !== nextMsg) {
      setStorageWarning((prev) => (prev === nextMsg ? prev : nextMsg));
    }
  }, []);

  useEffect(() => {
    handleSaveConversationsResult(saveConversations(conversations));
  }, [conversations, handleSaveConversationsResult]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'dark' ? '#0E1012' : '#FAFAFA');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const container = threadScrollRef.current;
    if (container) {
      if (behavior === 'smooth') {
        container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
      } else {
        container.scrollTop = container.scrollHeight;
      }
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
      return;
    }
    threadEndRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  const handleThreadScroll = useCallback(() => {
    const el = threadScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 96;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && el.scrollHeight > el.clientHeight + 120);
  }, []);

  const handleOpenArtifact = useCallback((artifact: ArtifactItem) => {
    setActiveArtifact(artifact);
    if (typeof window !== 'undefined' && window.innerWidth >= 1024 && window.innerWidth < 1380) {
      setSidebarOpen(false);
    }
  }, []);

  const updateConversation = useCallback(
    (convId: string, updater: (prev: Conversation) => Conversation) => {
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? updater(c) : c))
      );
    },
    []
  );

  const handleNewChat = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setStreamingMessageId(null);
    }
    setActiveArtifact(null);

    const existingEmpty = conversations.find((c) => c.messages.length === 0);
    if (existingEmpty) {
      setActiveId(existingEmpty.id);
      return;
    }

    const inheritedModelId = activeConversation?.modelId;
    const inheritedEffort = activeConversation?.effortLevel || 'medium';
    const inheritedModel = inheritedModelId
      ? models.find((m) => m.id === inheritedModelId) ?? inheritedModelId
      : undefined;
    const inheritedCaps = resolveModelCapabilities(
      inheritedModel,
      undefined,
      inheritedModelId ? modelOverrides[inheritedModelId] : undefined
    );
    const inheritedThinking =
      inheritedCaps.reasoningMode === 'always'
        ? true
        : inheritedCaps.reasoningMode === 'none'
        ? false
        : Boolean(activeConversation?.extendedThinking);

    const inheritedWebMode = resolveWebSearchMode(activeConversation);
    const fresh = createConversation({
      modelId: inheritedModelId,
      styleId: activeConversation?.styleId || 'normal',
      aiMode: activeConversation?.aiMode || 'standard',
      effortLevel: inheritedEffort,
      extendedThinking: inheritedThinking,
      webSearchMode: inheritedWebMode,
      webSearchEnabled: inheritedWebMode !== 'off',
      maxTokens: activeConversation?.maxTokens || 2048,
      activeSkillIds: activeConversation?.activeSkillIds || [],
    });
    setConversations((prev) => [fresh, ...prev]);
    setActiveId(fresh.id);
  }, [
    conversations,
    models,
    modelOverrides,
    activeConversation?.modelId,
    activeConversation?.styleId,
    activeConversation?.aiMode,
    activeConversation?.effortLevel,
    activeConversation?.extendedThinking,
    activeConversation?.webSearchMode,
    activeConversation?.webSearchEnabled,
    activeConversation?.maxTokens,
    activeConversation?.activeSkillIds,
  ]);

  const handleSelectConversation = useCallback((id: string) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setStreamingMessageId(null);
    }
    setActiveArtifact(null);
    setActiveId(id);
  }, []);

  const handleDeleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (remaining.length === 0) {
          const fresh = createConversation();
          setActiveId(fresh.id);
          return [fresh];
        }
        if (id === activeConversation?.id) {
          setActiveId(remaining[0].id);
          setActiveArtifact(null);
        }
        return remaining;
      });
    },
    [activeConversation?.id]
  );

  const handleRenameConversation = useCallback(
    (id: string, title: string) => {
      updateConversation(id, (c) => ({ ...c, title }));
    },
    [updateConversation]
  );

  const handleTogglePinConversation = useCallback(
    (id: string) => {
      updateConversation(id, (c) => ({ ...c, pinned: !c.pinned }));
    },
    [updateConversation]
  );

  const executeCompletion = useCallback(
    async (
      convId: string,
      historyForApi: ChatMessage[],
      systemPrompt: string,
      modelId: string,
      temperature: number,
      maxTokens: number,
      styleId: ResponseStyleId,
      aiMode: AiModeId,
      effortLevel: EffortLevel,
      extendedThinking: boolean,
      webSearchMode: WebSearchMode,
      skillsForRun: HermesSkill[],
      existingAssistantToAppend?: ChatMessage,
      uiHistoryPrefix?: ChatMessage[]
    ) => {
      const assistantMsgId = existingAssistantToAppend?.id || generateId('msg');
      const startedAt = Date.now();
      const visibleHistory = uiHistoryPrefix ?? historyForApi;
      const latestUserPrompt =
        [...visibleHistory].reverse().find((m) => m.role === 'user')?.content || '';
      const shouldPreSearch =
        webSearchMode === 'on' ||
        (webSearchMode === 'auto' &&
          decideAutoWebSearch(latestUserPrompt, {
            aiMode,
            recentMessages: visibleHistory,
          }));
      const initialSearchQuery = shouldPreSearch
        ? buildSearchQueryFromPrompt(latestUserPrompt, visibleHistory)
        : '';

      const priorVariants: MessageVariant[] = existingAssistantToAppend
        ? existingAssistantToAppend.variants && existingAssistantToAppend.variants.length > 0
          ? existingAssistantToAppend.variants
          : [
              {
                content: existingAssistantToAppend.content,
                reasoning: existingAssistantToAppend.reasoning,
                modelId: existingAssistantToAppend.modelId,
                durationMs: existingAssistantToAppend.durationMs,
                isError: existingAssistantToAppend.isError,
                streamError: existingAssistantToAppend.streamError,
                webSearchQuery: existingAssistantToAppend.webSearchQuery,
                webSearchResults: existingAssistantToAppend.webSearchResults,
                webSearchWarning: existingAssistantToAppend.webSearchWarning,
              },
            ]
        : [];

      const assistantPlaceholder: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        reasoning: '',
        modelId,
        createdAt: startedAt,
        sourceMode: appwriteConfig.mode,
        webSearchQuery: initialSearchQuery || undefined,
        webSearchSearching: Boolean(shouldPreSearch && initialSearchQuery),
        variants: priorVariants.length > 0
          ? [
              ...priorVariants,
              {
                content: '',
                reasoning: '',
                modelId,
                webSearchQuery: initialSearchQuery || undefined,
              },
            ]
          : undefined,
        activeVariantIndex: priorVariants.length > 0 ? priorVariants.length : undefined,
      };

      const targetConv = conversationsRef.current.find((c) => c.id === convId);
      const targetModelContextWindow = models.find((m) => m.id === modelId)?.contextWindow;
      const initialCompaction = prepareApiHistoryWithCompaction({
        messages: historyForApi,
        systemPrompt,
        modelContextWindow: targetModelContextWindow,
        maxOutputTokens: maxTokens,
        existingCompaction: targetConv?.compaction,
      });
      let compactedHistoryForApi = initialCompaction.apiMessages;
      let compactedSystemPrompt = initialCompaction.effectiveSystemPrompt;
      let activeCompactionState = initialCompaction.updatedCompaction;

      updateConversation(convId, (conv) => ({
        ...conv,
        ...(initialCompaction.didCompact && initialCompaction.updatedCompaction
          ? { compaction: initialCompaction.updatedCompaction }
          : {}),
        messages: [...visibleHistory, assistantPlaceholder],
        updatedAt: Date.now(),
      }));

      setStreamingMessageId(assistantMsgId);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      isNearBottomRef.current = true;
      requestAnimationFrame(() => scrollToBottom('auto'));

      const maxSearchRounds = webSearchMode === 'off' ? 0 : 3;
      const accumulatedResults: WebSearchResult[] = [];
      const seenResultUrls = new Set<string>();
      const seenResultTitles = new Set<string>();
      const searchedQueries: string[] = [];
      const searchedNormalized = new Set<string>();
      let searchesPerformed = 0;
      let resolvedSearchQuery = initialSearchQuery;
      let resolvedSearchResults = undefined as ChatMessage['webSearchResults'];
      let resolvedSearchWarning = undefined as string | undefined;
      let latestContent = '';
      let latestReasoning = '';
      let totalResumeAttempts = 0;

      const patchAssistantMessage = (
        patch: Partial<ChatMessage>,
        syncVariantSearch = false
      ) => {
        updateConversation(convId, (conv) => ({
          ...conv,
          messages: conv.messages.map((m) => {
            if (m.id !== assistantMsgId) return m;
            const nextVariants =
              syncVariantSearch && m.variants
                ? m.variants.map((v, idx) =>
                    idx === m.variants!.length - 1
                      ? {
                          ...v,
                          webSearchQuery:
                            'webSearchQuery' in patch ? patch.webSearchQuery : v.webSearchQuery,
                          webSearchResults:
                            'webSearchResults' in patch
                              ? patch.webSearchResults
                              : v.webSearchResults,
                          webSearchWarning:
                            'webSearchWarning' in patch
                              ? patch.webSearchWarning
                              : v.webSearchWarning,
                        }
                      : v
                  )
                : m.variants;
            return { ...m, ...patch, variants: nextVariants };
          }),
        }));
      };

      const performWebSearch = async (rawQuery: string) => {
        const cleanQuery = rawQuery.replace(/\s+/g, ' ').trim();
        if (cleanQuery.length < 2) return;
        const norm = cleanQuery.toLowerCase();
        searchedNormalized.add(norm);
        searchesPerformed += 1;

        patchAssistantMessage({
          webSearchSearching: true,
          webSearchQuery: cleanQuery,
          webSearchWarning: undefined,
        });

        const searchRes = await runWebSearch(appwriteConfig, cleanQuery, {
          maxResults: 5,
          signal: controller.signal,
          userAuth: userAuthForProxy,
        });

        const usedQuery = searchRes.query || cleanQuery;
        if (!searchedQueries.includes(usedQuery)) {
          searchedQueries.push(usedQuery);
        }

        for (const item of searchRes.results) {
          if (accumulatedResults.length >= 8) break;
          const titleKey = item.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
            .slice(0, 64);
          if (seenResultUrls.has(item.url) || (titleKey && seenResultTitles.has(titleKey))) {
            continue;
          }
          seenResultUrls.add(item.url);
          if (titleKey) seenResultTitles.add(titleKey);
          accumulatedResults.push(item);
        }

        resolvedSearchQuery = searchedQueries.join(' · ');
        resolvedSearchResults = [...accumulatedResults];
        resolvedSearchWarning =
          searchRes.warning && (accumulatedResults.length === 0 || searchRes.provider === 'browser-fallback')
            ? searchRes.warning
            : undefined;

        patchAssistantMessage(
          {
            webSearchSearching: false,
            webSearchQuery: resolvedSearchQuery,
            webSearchResults: resolvedSearchResults,
            webSearchWarning: resolvedSearchWarning,
          },
          true
        );
      };

      try {
        if (shouldPreSearch && initialSearchQuery) {
          await performWebSearch(initialSearchQuery);
        }

        const resolvedCaps = resolveModelCapabilities(
          models.find((m) => m.id === modelId) ?? modelId,
          undefined,
          modelOverrides[modelId]
        );

        let finalContent = '';
        let finalReasoning = '';

        for (let round = 0; round <= maxSearchRounds; round += 1) {
          const canRequestMoreSearch =
            webSearchMode !== 'off' && searchesPerformed < maxSearchRounds;
          const toolInstruction = canRequestMoreSearch
            ? buildWebSearchToolInstruction({
                remainingSearches: maxSearchRounds - searchesPerformed,
                hasExistingResults: accumulatedResults.length > 0,
              })
            : webSearchMode !== 'off' && searchesPerformed > 0
            ? `Today's date is ${new Date()
                .toISOString()
                .slice(0, 10)}. You have completed your web search for this turn. Write your final answer directly without emitting <web_search> tags.`
            : undefined;

          let baseReasoning = '';
          let baseAnswer = '';
          let resumeAttempt = 0;
          let stalledCount = 0;
          let didOverflowCompactRetry = false;
          let currentMessages = compactedHistoryForApi;
          let currentSystemPrompt = compactedSystemPrompt;
          let currentEffort = effortLevel;
          let currentThinking = extendedThinking;
          let showingResumeBanner = false;
          let roundResult = { content: '', reasoning: '' };

          while (true) {
            let attemptRawContent = '';
            let attemptRawReasoning = '';
            try {
              const res = await runChatCompletion(
                appwriteConfig,
                currentMessages,
                currentSystemPrompt,
                modelId,
                temperature,
                maxTokens,
                {
                  signal: controller.signal,
                  onDelta: (rawContent, rawReasoning) => {
                    attemptRawContent = rawContent;
                    attemptRawReasoning = rawReasoning;
                    const split = splitStreamOutput(rawContent, rawReasoning);
                    const merged = mergeResumedOutput(
                      baseReasoning,
                      baseAnswer,
                      split.reasoning,
                      split.answer
                    );
                    latestContent = merged.answer;
                    latestReasoning = merged.reasoning;
                    const suppressContent =
                      resumeAttempt === 0 &&
                      canRequestMoreSearch &&
                      isPotentialSearchTagPrefix(merged.answer);
                    const patch: Partial<ChatMessage> = {
                      ...(suppressContent ? {} : { content: merged.answer }),
                      reasoning: merged.reasoning,
                    };
                    if (showingResumeBanner) {
                      showingResumeBanner = false;
                      patch.resumeStatus = undefined;
                    }
                    patchAssistantMessage(patch);
                    if (!suppressContent && isNearBottomRef.current) {
                      requestAnimationFrame(() => {
                        const el = threadScrollRef.current;
                        if (el && isNearBottomRef.current) {
                          el.scrollTop = el.scrollHeight;
                        }
                      });
                    }
                  },
                },
                {
                  styleId,
                  extendedThinking: currentThinking,
                  activeSkills: skillsForRun,
                  aiMode,
                  effortLevel: currentEffort,
                  modelCapabilities: resolvedCaps,
                  userAuth: userAuthForProxy,
                  webSearchToolInstruction: toolInstruction,
                  webSearchQuery: resolvedSearchQuery || undefined,
                  webSearchResults: resolvedSearchResults,
                  webSearchWarning: resolvedSearchWarning,
                }
              );

              const split = splitStreamOutput(res.content, res.reasoning);
              const merged = mergeResumedOutput(
                baseReasoning,
                baseAnswer,
                split.reasoning,
                split.answer
              );
              latestContent = merged.answer;
              latestReasoning = merged.reasoning;
              const chunkAddedChars =
                Math.max(0, merged.reasoning.length - baseReasoning.length) +
                Math.max(0, merged.answer.length - baseAnswer.length);

              const maybeSearch = canRequestMoreSearch
                ? extractModelSearchRequest(merged.answer)
                : null;
              const incompleteReason = detectIncompleteCompletion({
                mergedReasoning: merged.reasoning,
                mergedAnswer: merged.answer,
                hasUnclosedThink: split.hasUnclosedThink,
                finishReason: res.finishReason,
                hasSearchRequest: Boolean(maybeSearch),
                attempt: resumeAttempt,
                maxAttempts: MAX_AUTO_RESUME_ATTEMPTS,
                chunkAddedChars,
              });

              if (incompleteReason) {
                resumeAttempt += 1;
                totalResumeAttempts += 1;
                stalledCount = 0;
                baseReasoning = merged.reasoning;
                baseAnswer = merged.answer;
                const plan = buildAutoResumePlan({
                  baseMessages: compactedHistoryForApi,
                  baseSystemPrompt: compactedSystemPrompt,
                  baseEffort: effortLevel,
                  baseExtendedThinking: extendedThinking,
                  reasoningMode: resolvedCaps.reasoningMode,
                  accumulatedReasoning: baseReasoning,
                  accumulatedAnswer: baseAnswer,
                  attempt: resumeAttempt,
                  maxAttempts: MAX_AUTO_RESUME_ATTEMPTS,
                  reason: incompleteReason,
                });
                currentMessages = plan.messages;
                currentSystemPrompt = plan.systemPrompt;
                currentEffort = plan.effortLevel;
                currentThinking = plan.extendedThinking;
                showingResumeBanner = true;
                patchAssistantMessage({
                  content: baseAnswer,
                  reasoning: baseReasoning,
                  resumeStatus: plan.statusLabel,
                  resumeAttempt: totalResumeAttempts,
                  streamError: undefined,
                });
                await sleepAbortable(plan.delayMs, controller.signal);
                continue;
              }

              roundResult = { content: merged.answer, reasoning: merged.reasoning };
              break;
            } catch (attemptErr) {
              if ((attemptErr as Error)?.name === 'AbortError' || controller.signal.aborted) {
                throw attemptErr;
              }
              const rawPartialContent =
                attemptErr instanceof StreamCompletionError
                  ? attemptErr.partialContent || attemptRawContent
                  : attemptRawContent;
              const rawPartialReasoning =
                attemptErr instanceof StreamCompletionError
                  ? attemptErr.partialReasoning || attemptRawReasoning
                  : attemptRawReasoning;
              const split = splitStreamOutput(rawPartialContent, rawPartialReasoning);
              const merged = mergeResumedOutput(
                baseReasoning,
                baseAnswer,
                split.reasoning,
                split.answer
              );
              const chunkAddedChars =
                Math.max(0, merged.reasoning.length - baseReasoning.length) +
                Math.max(0, merged.answer.length - baseAnswer.length);
              latestContent = merged.answer;
              latestReasoning = merged.reasoning;

              if (
                isContextOverflowError(attemptErr) &&
                !didOverflowCompactRetry &&
                !merged.answer.trim()
              ) {
                const forcedCompaction = prepareApiHistoryWithCompaction({
                  messages: historyForApi,
                  systemPrompt,
                  modelContextWindow: targetModelContextWindow,
                  maxOutputTokens: maxTokens,
                  existingCompaction: activeCompactionState,
                  forceCompact: true,
                });
                if (forcedCompaction.didCompact && forcedCompaction.updatedCompaction) {
                  didOverflowCompactRetry = true;
                  activeCompactionState = forcedCompaction.updatedCompaction;
                  compactedHistoryForApi = forcedCompaction.apiMessages;
                  compactedSystemPrompt = forcedCompaction.effectiveSystemPrompt;
                  currentMessages = compactedHistoryForApi;
                  currentSystemPrompt = compactedSystemPrompt;
                  showingResumeBanner = true;
                  updateConversation(convId, (c) => ({
                    ...c,
                    compaction: forcedCompaction.updatedCompaction,
                  }));
                  patchAssistantMessage({
                    resumeStatus: 'Context compacted · continuing…',
                    streamError: undefined,
                  });
                  await sleepAbortable(300, controller.signal);
                  continue;
                }
              }

              const decision = classifyStreamInterruption(attemptErr, {
                hasPartial: Boolean(merged.reasoning.trim() || merged.answer.trim()),
                attempt: resumeAttempt,
                maxAttempts: MAX_AUTO_RESUME_ATTEMPTS,
                stalledCount,
                chunkAddedChars,
              });

              if (!decision.shouldRetry) {
                const msg =
                  attemptErr instanceof Error
                    ? attemptErr.message
                    : 'Failed to reach Appwrite / NVIDIA NIM endpoint.';
                throw new StreamCompletionError(
                  msg,
                  merged.answer,
                  merged.reasoning,
                  attemptErr instanceof StreamCompletionError ? attemptErr.isTimeout : undefined,
                  attemptErr instanceof StreamCompletionError ? attemptErr.statusCode : undefined,
                  attemptErr instanceof StreamCompletionError ? attemptErr.isTruncated : false
                );
              }

              resumeAttempt += 1;
              totalResumeAttempts += 1;
              stalledCount = chunkAddedChars > 0 ? 0 : stalledCount + 1;
              baseReasoning = merged.reasoning;
              baseAnswer = merged.answer;
              const plan = buildAutoResumePlan({
                baseMessages: compactedHistoryForApi,
                baseSystemPrompt: compactedSystemPrompt,
                baseEffort: effortLevel,
                baseExtendedThinking: extendedThinking,
                reasoningMode: resolvedCaps.reasoningMode,
                accumulatedReasoning: baseReasoning,
                accumulatedAnswer: baseAnswer,
                attempt: resumeAttempt,
                maxAttempts: MAX_AUTO_RESUME_ATTEMPTS,
                reason: decision.reason,
              });
              currentMessages = plan.messages;
              currentSystemPrompt = plan.systemPrompt;
              currentEffort = plan.effortLevel;
              currentThinking = plan.extendedThinking;
              showingResumeBanner = true;
              patchAssistantMessage({
                content: baseAnswer,
                reasoning: baseReasoning,
                resumeStatus: plan.statusLabel,
                resumeAttempt: totalResumeAttempts,
                streamError: undefined,
              });
              await sleepAbortable(plan.delayMs, controller.signal);
            }
          }

          const requestedQuery = canRequestMoreSearch
            ? extractModelSearchRequest(roundResult.content)
            : null;
          if (requestedQuery) {
            const norm = requestedQuery.toLowerCase().replace(/\s+/g, ' ').trim();
            if (!searchedNormalized.has(norm)) {
              latestContent = '';
              patchAssistantMessage({
                content: '',
                reasoning: roundResult.reasoning,
              });
              await performWebSearch(requestedQuery);
              continue;
            }
            // Model repeated an already-executed query: stop allowing searches and ask once for the final answer.
            searchesPerformed = maxSearchRounds;
            latestContent = '';
            patchAssistantMessage({
              content: '',
              reasoning: roundResult.reasoning,
            });
            continue;
          }

          finalContent = stripModelSearchTags(roundResult.content);
          finalReasoning = roundResult.reasoning;
          break;
        }

        const result = { content: finalContent, reasoning: finalReasoning };
        const durationMs = Date.now() - startedAt;
        updateConversation(convId, (conv) => ({
          ...conv,
          updatedAt: Date.now(),
          messages: conv.messages.map((m) => {
            if (m.id !== assistantMsgId) return m;
            const nextVariants = m.variants
              ? m.variants.map((v, idx) =>
                  idx === m.variants!.length - 1
                    ? {
                        content: result.content,
                        reasoning: result.reasoning,
                        modelId,
                        durationMs,
                        isError: false,
                        streamError: undefined,
                        webSearchQuery: resolvedSearchQuery || undefined,
                        webSearchResults: resolvedSearchResults,
                        webSearchWarning: resolvedSearchWarning,
                      }
                    : v
                )
              : undefined;
            return {
              ...m,
              content: result.content,
              reasoning: result.reasoning,
              isError: false,
              streamError: undefined,
              resumeStatus: undefined,
              resumeAttempt: totalResumeAttempts || undefined,
              durationMs,
              webSearchSearching: false,
              webSearchQuery: resolvedSearchQuery || undefined,
              webSearchResults: resolvedSearchResults,
              webSearchWarning: resolvedSearchWarning,
              variants: nextVariants,
            };
          }),
        }));

        const parsedAnswer = parseThinkTags(result.content).answer;
        const artifacts = extractArtifacts(parsedAnswer, assistantMsgId);
        const firstPreviewable = artifacts.find((a) => a.previewable);
        if (firstPreviewable && window.innerWidth >= 1024) {
          handleOpenArtifact(firstPreviewable);
        }
      } catch (err) {
        const isAbort = (err as Error)?.name === 'AbortError';
        const errText =
          err instanceof Error
            ? err.message
            : 'Failed to reach Appwrite / NVIDIA NIM endpoint.';
        const durationMs = Date.now() - startedAt;
        const partialContent =
          err instanceof StreamCompletionError
            ? err.partialContent || latestContent
            : latestContent;
        const partialReasoning =
          err instanceof StreamCompletionError
            ? err.partialReasoning || latestReasoning
            : latestReasoning;

        updateConversation(convId, (conv) => ({
          ...conv,
          updatedAt: Date.now(),
          messages: conv.messages.map((m) => {
            if (m.id !== assistantMsgId) return m;
            const savedReasoning = partialReasoning || m.reasoning || '';
            const savedPartialContent = partialContent || m.content || '';
            const hasPartial = Boolean(
              savedPartialContent.trim() || savedReasoning.trim()
            );

            if (isAbort) {
              const content = savedPartialContent || 'Generation stopped.';
              const nextVariants = m.variants
                ? m.variants.map((v, idx) =>
                    idx === m.variants!.length - 1
                      ? {
                          content,
                          reasoning: savedReasoning || undefined,
                          modelId,
                          durationMs,
                          isError: false,
                          streamError: undefined,
                          webSearchQuery: m.webSearchQuery,
                          webSearchResults: m.webSearchResults,
                          webSearchWarning: m.webSearchWarning,
                        }
                      : v
                  )
                : undefined;
              return {
                ...m,
                content,
                reasoning: savedReasoning || undefined,
                isError: false,
                streamError: undefined,
                resumeStatus: undefined,
                resumeAttempt: totalResumeAttempts || undefined,
                webSearchSearching: false,
                durationMs,
                variants: nextVariants,
              };
            }

            if (hasPartial) {
              const nextVariants = m.variants
                ? m.variants.map((v, idx) =>
                    idx === m.variants!.length - 1
                      ? {
                          content: savedPartialContent,
                          reasoning: savedReasoning || undefined,
                          modelId,
                          durationMs,
                          isError: false,
                          streamError: errText,
                          webSearchQuery: m.webSearchQuery,
                          webSearchResults: m.webSearchResults,
                          webSearchWarning: m.webSearchWarning,
                        }
                      : v
                  )
                : undefined;
              return {
                ...m,
                content: savedPartialContent,
                reasoning: savedReasoning || undefined,
                isError: false,
                streamError: errText,
                resumeStatus: undefined,
                resumeAttempt: totalResumeAttempts || undefined,
                webSearchSearching: false,
                durationMs,
                variants: nextVariants,
              };
            }

            const nextVariants = m.variants
              ? m.variants.map((v, idx) =>
                  idx === m.variants!.length - 1
                    ? {
                        content: errText,
                        reasoning: savedReasoning || undefined,
                        modelId,
                        durationMs,
                        isError: true,
                        streamError: undefined,
                        webSearchQuery: m.webSearchQuery,
                        webSearchResults: m.webSearchResults,
                        webSearchWarning: m.webSearchWarning,
                      }
                    : v
                )
              : undefined;
            return {
              ...m,
              content: errText,
              isError: true,
              streamError: undefined,
              resumeStatus: undefined,
              resumeAttempt: totalResumeAttempts || undefined,
              webSearchSearching: false,
              durationMs,
              variants: nextVariants,
            };
          }),
        }));
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setStreamingMessageId(null);
      }
    },
    [
      appwriteConfig,
      handleOpenArtifact,
      modelOverrides,
      models,
      scrollToBottom,
      updateConversation,
      userAuthForProxy,
    ]
  );

  const handleSend = useCallback(
    (text: string, attachments: AttachmentFile[], overrideModelId?: string) => {
      if (!activeConversation || streamingMessageId) return;

      const effectiveModelId = overrideModelId || activeConversation.modelId;
      const switchedModel = effectiveModelId !== activeConversation.modelId;
      const switchPatch = switchedModel
        ? computeModelSwitchPatch(
            activeConversation,
            models.find((m) => m.id === effectiveModelId) ?? effectiveModelId,
            modelOverrides[effectiveModelId]
          )
        : null;
      const effectiveMaxTokens = switchPatch
        ? switchPatch.maxTokens
        : activeConversation.maxTokens;
      const effectiveThinking = switchPatch
        ? switchPatch.extendedThinking
        : Boolean(activeConversation.extendedThinking);

      const userMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'user',
        content: text,
        attachments: attachments.length > 0 ? attachments : undefined,
        createdAt: Date.now(),
      };

      const isFirstMessage = activeConversation.messages.length === 0;
      const nextTitle = isFirstMessage
        ? deriveChatTitle(text || attachments[0]?.name || 'New chat')
        : activeConversation.title;

      const updatedHistory = [...activeConversation.messages, userMsg];

      updateConversation(activeConversation.id, (conv) => ({
        ...conv,
        title: nextTitle,
        modelId: effectiveModelId,
        maxTokens: effectiveMaxTokens,
        extendedThinking: effectiveThinking,
        messages: updatedHistory,
        updatedAt: Date.now(),
      }));

      void executeCompletion(
        activeConversation.id,
        updatedHistory,
        activeConversation.systemPrompt,
        effectiveModelId,
        activeConversation.temperature,
        effectiveMaxTokens,
        activeConversation.styleId || 'normal',
        activeConversation.aiMode || 'standard',
        activeConversation.effortLevel || 'medium',
        effectiveThinking,
        resolveWebSearchMode(activeConversation),
        activeSkills
      );
    },
    [
      activeConversation,
      streamingMessageId,
      activeSkills,
      models,
      modelOverrides,
      updateConversation,
      executeCompletion,
    ]
  );

  const handleRegenerate = useCallback(() => {
    if (!activeConversation || streamingMessageId) return;
    const msgs = [...activeConversation.messages];
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== 'assistant') return;

    const historyWithoutLast = msgs.slice(0, -1);
    if (historyWithoutLast.length === 0) return;

    void executeCompletion(
      activeConversation.id,
      historyWithoutLast,
      activeConversation.systemPrompt,
      activeConversation.modelId,
      activeConversation.temperature,
      activeConversation.maxTokens,
      activeConversation.styleId || 'normal',
      activeConversation.aiMode || 'standard',
      activeConversation.effortLevel || 'medium',
      Boolean(activeConversation.extendedThinking),
      resolveWebSearchMode(activeConversation),
      activeSkills,
      last
    );
  }, [activeConversation, streamingMessageId, activeSkills, executeCompletion]);

  const handleRetryFaster = useCallback(() => {
    if (!activeConversation || streamingMessageId) return;
    const msgs = [...activeConversation.messages];
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== 'assistant') return;

    const historyWithoutLast = msgs.slice(0, -1);
    if (historyWithoutLast.length === 0) return;

    const fasterPrompt = [
      activeConversation.systemPrompt,
      'IMPORTANT: Keep internal reasoning very brief and answer directly without long thinking loops.',
    ]
      .filter(Boolean)
      .join('\n\n');

    void executeCompletion(
      activeConversation.id,
      historyWithoutLast,
      fasterPrompt,
      activeConversation.modelId,
      activeConversation.temperature,
      activeConversation.maxTokens,
      activeConversation.styleId || 'normal',
      activeConversation.aiMode || 'standard',
      'low',
      false,
      resolveWebSearchMode(activeConversation),
      activeSkills,
      last
    );
  }, [activeConversation, streamingMessageId, activeSkills, executeCompletion]);

  const handleContinueFromThought = useCallback(() => {
    if (!activeConversation || streamingMessageId) return;
    const msgs = [...activeConversation.messages];
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== 'assistant') return;

    const historyWithoutLast = msgs.slice(0, -1);
    if (historyWithoutLast.length === 0) return;

    const parsed = parseThinkTags(last.content);
    const fullThought = (last.reasoning || parsed.reasoning || '').trim();
    const partialAnswer = !last.isError ? parsed.answer.trim() : '';
    const tailThought = fullThought
      ? trimWithHeadTail(fullThought, MAX_REASONING_CARRY_CHARS)
      : '';

    const continuationDigest = [
      tailThought ? `Preliminary reasoning notes:\n${tailThought}` : '',
      partialAnswer ? `Partial draft already started:\n${partialAnswer}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const apiMessages: ChatMessage[] = continuationDigest
      ? [
          ...historyWithoutLast,
          {
            id: generateId('ctx'),
            role: 'assistant',
            content: continuationDigest,
            createdAt: Date.now(),
          },
          {
            id: generateId('usr'),
            role: 'user',
            content:
              'Using the preliminary notes above, write only the final answer cleanly in Markdown now without repeating long internal reasoning.',
            createdAt: Date.now(),
          },
        ]
      : historyWithoutLast;

    const directPrompt = [
      activeConversation.systemPrompt,
      'IMPORTANT: Preliminary reasoning is already complete. Skip extended thinking and immediately provide a clean, complete final response.',
    ]
      .filter(Boolean)
      .join('\n\n');

    void executeCompletion(
      activeConversation.id,
      apiMessages,
      directPrompt,
      activeConversation.modelId,
      activeConversation.temperature,
      activeConversation.maxTokens,
      activeConversation.styleId || 'normal',
      activeConversation.aiMode || 'standard',
      'low',
      false,
      'off',
      activeSkills,
      last,
      historyWithoutLast
    );
  }, [activeConversation, streamingMessageId, activeSkills, executeCompletion]);

  const handleSwitchVariant = useCallback(
    (messageId: string, nextIndex: number) => {
      if (!activeConversation) return;
      updateConversation(activeConversation.id, (conv) => ({
        ...conv,
        messages: conv.messages.map((m) => {
          if (m.id !== messageId || !m.variants || !m.variants[nextIndex]) {
            return m;
          }
          const v = m.variants[nextIndex];
          return {
            ...m,
            content: v.content,
            reasoning: v.reasoning,
            modelId: v.modelId ?? m.modelId,
            durationMs: v.durationMs ?? m.durationMs,
            isError: v.isError,
            streamError: v.streamError,
            webSearchQuery: v.webSearchQuery,
            webSearchResults: v.webSearchResults,
            webSearchWarning: v.webSearchWarning,
            activeVariantIndex: nextIndex,
          };
        }),
      }));
    },
    [activeConversation, updateConversation]
  );

  const handleEditUserMessage = useCallback(
    (messageId: string, newText: string) => {
      if (!activeConversation || streamingMessageId) return;
      const idx = activeConversation.messages.findIndex((m) => m.id === messageId);
      if (idx === -1) return;

      const truncated = activeConversation.messages.slice(0, idx + 1).map((m, i) =>
        i === idx ? { ...m, content: newText } : m
      );

      updateConversation(activeConversation.id, (conv) => ({
        ...conv,
        compaction: undefined,
      }));

      void executeCompletion(
        activeConversation.id,
        truncated,
        activeConversation.systemPrompt,
        activeConversation.modelId,
        activeConversation.temperature,
        activeConversation.maxTokens,
        activeConversation.styleId || 'normal',
        activeConversation.aiMode || 'standard',
        activeConversation.effortLevel || 'medium',
        Boolean(activeConversation.extendedThinking),
        resolveWebSearchMode(activeConversation),
        activeSkills
      );
    },
    [activeConversation, streamingMessageId, activeSkills, executeCompletion]
  );

  const handleStop = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const handleCopyText = useCallback((text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
  }, []);

  const handleDownloadAttachment = useCallback(
    async (attachment: AttachmentFile) => {
      if (!attachment.remoteUploadId || !authSession) return;
      const res = await downloadUserUpload(
        cpanelSyncConfig,
        authSession,
        attachment.remoteUploadId,
        attachment.name
      );
      if (!res.ok) {
        setBackupNotice({
          ok: false,
          message: res.error || `Could not download ${attachment.name}.`,
        });
      }
    },
    [cpanelSyncConfig, authSession]
  );

  const handleModelsSynced = useCallback((synced: NvidiaModel[]) => {
    setModels(synced);
    saveCachedModels(synced);
  }, []);

  const handleRefreshModels = useCallback(async () => {
    setIsRefreshingModels(true);
    const res = await fetchAvailableModels(appwriteConfig, userAuthForProxy);
    if (!res.error && res.fromLive) {
      handleModelsSynced(res.models);
    }
    setIsRefreshingModels(false);
  }, [appwriteConfig, handleModelsSynced, userAuthForProxy]);

  useEffect(() => {
    let cancelled = false;
    fetchAvailableModels(appwriteConfig, userAuthForProxy).then((res) => {
      if (!cancelled && !res.error && res.fromLive) {
        handleModelsSynced(res.models);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [appwriteConfig, handleModelsSynced, userAuthForProxy]);

  const handleSaveAppwriteConfig = useCallback(
    (next: AppwriteConfig) => {
      setAppwriteConfig(next);
      saveAppwriteConfig(next);
      fetchAvailableModels(next, userAuthForProxy).then((res) => {
        if (!res.error && res.fromLive) {
          handleModelsSynced(res.models);
        }
      });
    },
    [handleModelsSynced, userAuthForProxy]
  );

  const handleSaveCustomPrompts = useCallback((next: PromptTemplate[]) => {
    setCustomPrompts(next);
    saveCustomPrompts(next);
  }, []);

  const handleUsePromptTemplate = useCallback(
    (tpl: PromptTemplate) => {
      if (!activeConversation) return;
      if (tpl.systemPrompt) {
        updateConversation(activeConversation.id, (c) => ({
          ...c,
          systemPrompt: tpl.systemPrompt!,
        }));
      }
      setPrefillPrompt(tpl.prompt);
    },
    [activeConversation, updateConversation]
  );

  const handleToggleInstallSkill = useCallback(
    (skillId: string) => {
      setInstalledSkillIds((prev) => {
        const exists = prev.includes(skillId);
        const next = exists ? prev.filter((id) => id !== skillId) : [...prev, skillId];
        saveInstalledSkillIds(next);
        if (exists && activeConversation) {
          updateConversation(activeConversation.id, (c) => ({
            ...c,
            activeSkillIds: (c.activeSkillIds || []).filter((id) => id !== skillId),
          }));
        }
        return next;
      });
    },
    [activeConversation, updateConversation]
  );

  const handleInstallMultipleSkills = useCallback((skillIds: string[]) => {
    setInstalledSkillIds((prev) => {
      const next = Array.from(new Set([...prev, ...skillIds]));
      saveInstalledSkillIds(next);
      return next;
    });
  }, []);

  const handleToggleActiveSkill = useCallback(
    (skillId: string) => {
      if (!activeConversation) return;
      updateConversation(activeConversation.id, (c) => {
        const current = c.activeSkillIds || [];
        const next = current.includes(skillId)
          ? current.filter((id) => id !== skillId)
          : [...current, skillId];
        return { ...c, activeSkillIds: next };
      });
    },
    [activeConversation, updateConversation]
  );

  const handleClearActiveSkills = useCallback(() => {
    if (!activeConversation) return;
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      activeSkillIds: [],
    }));
  }, [activeConversation, updateConversation]);

  const handleImportCustomSkill = useCallback(
    (skill: HermesSkill) => {
      setCustomSkills((prev) => {
        const next = [skill, ...prev];
        saveCustomSkills(next);
        return next;
      });
      setInstalledSkillIds((prev) => {
        if (prev.includes(skill.id)) return prev;
        const next = [skill.id, ...prev];
        saveInstalledSkillIds(next);
        return next;
      });
    },
    []
  );

  const handleDeleteCustomSkill = useCallback(
    (skillId: string) => {
      setCustomSkills((prev) => {
        const next = prev.filter((s) => s.id !== skillId);
        saveCustomSkills(next);
        return next;
      });
      setInstalledSkillIds((prev) => {
        const next = prev.filter((id) => id !== skillId);
        saveInstalledSkillIds(next);
        return next;
      });
      if (activeConversation) {
        updateConversation(activeConversation.id, (c) => ({
          ...c,
          activeSkillIds: (c.activeSkillIds || []).filter((id) => id !== skillId),
        }));
      }
    },
    [activeConversation, updateConversation]
  );

  const handleUpdateSyncConfig = useCallback((next: CpanelSyncConfig) => {
    setCpanelSyncConfig(next);
    saveCpanelSyncConfig(next);
  }, []);

  const handleResetSyncConfig = useCallback(() => {
    const next = resetCpanelSyncConfig();
    setCpanelSyncConfig(next);
    return next;
  }, []);

  const handleUpdateSession = useCallback((next: AuthSession) => {
    setAuthSession(next);
    saveAuthSession(next);
  }, []);

  const applyMergedSnapshot = useCallback(
    (merged: {
      conversations: Conversation[];
      customPrompts: PromptTemplate[];
      customSkills: HermesSkill[];
      installedSkillIds: string[];
    }) => {
      if (merged.conversations.length > 0) {
        setConversations(merged.conversations);
        handleSaveConversationsResult(saveConversations(merged.conversations));
      }
      setCustomPrompts(merged.customPrompts);
      saveCustomPrompts(merged.customPrompts);
      setCustomSkills(merged.customSkills);
      saveCustomSkills(merged.customSkills);
      setInstalledSkillIds(merged.installedSkillIds);
      saveInstalledSkillIds(merged.installedSkillIds);
    },
    [handleSaveConversationsResult]
  );

  useEffect(() => {
    if (!backupNotice?.ok) return;
    const timer = window.setTimeout(() => setBackupNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [backupNotice]);

  const handleExportWorkspaceBackup = useCallback(() => {
    downloadWorkspaceBackup({
      conversations,
      customPrompts,
      customSkills,
      installedSkillIds,
      updatedAt: Date.now(),
    });
    setBackupNotice({
      ok: true,
      message:
        'Workspace backup exported as JSON (image previews and secrets are excluded).',
    });
  }, [conversations, customPrompts, customSkills, installedSkillIds]);

  const handleImportWorkspaceBackup = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      if (file.size > MAX_BACKUP_BYTES) {
        const res = {
          ok: false,
          message: 'Backup file exceeds the 15 MB limit.',
        };
        setBackupNotice(res);
        return res;
      }
      try {
        const raw = await file.text();
        const parsed = parseWorkspaceBackup(raw);
        if (!parsed.ok) {
          const res = { ok: false, message: parsed.error };
          setBackupNotice(res);
          return res;
        }
        const merged = mergeWorkspaceSnapshots(
          {
            conversations,
            customPrompts,
            customSkills,
            installedSkillIds,
            updatedAt: Date.now(),
          },
          parsed.snapshot
        );
        applyMergedSnapshot(merged);
        if (
          activeConversation &&
          activeConversation.messages.length === 0 &&
          parsed.snapshot.conversations.length > 0
        ) {
          setActiveId(parsed.snapshot.conversations[0].id);
        }
        const { counts } = parsed;
        const message = `Imported ${counts.conversations} chat${counts.conversations === 1 ? '' : 's'}, ${counts.customPrompts} prompt${counts.customPrompts === 1 ? '' : 's'}, and ${counts.customSkills} custom skill${counts.customSkills === 1 ? '' : 's'}.`;
        const res = { ok: true, message };
        setBackupNotice(res);
        return res;
      } catch {
        const res = {
          ok: false,
          message: 'Could not read the selected backup file.',
        };
        setBackupNotice(res);
        return res;
      }
    },
    [
      activeConversation,
      applyMergedSnapshot,
      conversations,
      customPrompts,
      customSkills,
      installedSkillIds,
    ]
  );

  const handlePushSync = useCallback(
    async (configOverride?: CpanelSyncConfig) => {
      if (!authSession) return;
      const cfg = configOverride || cpanelSyncConfig;
      setSyncStatus('syncing');
      const res = await pushWorkspaceSync(cfg, authSession, {
        conversations: stripTransientAttachmentData(conversations),
        customPrompts,
        customSkills,
        installedSkillIds,
        updatedAt: Date.now(),
      });
      if (res.ok) {
        setSyncStatus('synced');
        const nextCfg = { ...cfg, lastSyncedAt: res.syncedAt || Date.now() };
        setCpanelSyncConfig(nextCfg);
        saveCpanelSyncConfig(nextCfg);
      } else {
        setSyncStatus('error');
      }
    },
    [
      authSession,
      cpanelSyncConfig,
      conversations,
      customPrompts,
      customSkills,
      installedSkillIds,
    ]
  );

  const handlePullSync = useCallback(
    async (configOverride?: CpanelSyncConfig) => {
      if (!authSession) return;
      const cfg = configOverride || cpanelSyncConfig;
      setSyncStatus('syncing');
      const pulled = await pullWorkspaceSync(cfg, authSession);
      if (!pulled.ok) {
        setSyncStatus('error');
        return;
      }
      if (pulled.snapshot) {
        const merged = mergeWorkspaceSnapshots(
          {
            conversations,
            customPrompts,
            customSkills,
            installedSkillIds,
            updatedAt: Date.now(),
          },
          pulled.snapshot
        );
        applyMergedSnapshot(merged);
      }
      setSyncStatus('synced');
      const nextCfg = { ...cfg, lastSyncedAt: Date.now() };
      setCpanelSyncConfig(nextCfg);
      saveCpanelSyncConfig(nextCfg);
    },
    [
      authSession,
      cpanelSyncConfig,
      conversations,
      customPrompts,
      customSkills,
      installedSkillIds,
      applyMergedSnapshot,
    ]
  );

  const handleAuthSuccess = useCallback(
    async (session: AuthSession) => {
      setAuthSession(session);
      saveAuthSession(session);
      setSyncStatus('syncing');
      const pulled = await pullWorkspaceSync(cpanelSyncConfig, session);
      if (pulled.ok && pulled.snapshot) {
        const merged = mergeWorkspaceSnapshots(
          {
            conversations,
            customPrompts,
            customSkills,
            installedSkillIds,
            updatedAt: Date.now(),
          },
          pulled.snapshot
        );
        applyMergedSnapshot(merged);
        await pushWorkspaceSync(cpanelSyncConfig, session, {
          ...merged,
          conversations: stripTransientAttachmentData(merged.conversations),
        });
      } else {
        await pushWorkspaceSync(cpanelSyncConfig, session, {
          conversations: stripTransientAttachmentData(conversations),
          customPrompts,
          customSkills,
          installedSkillIds,
          updatedAt: Date.now(),
        });
      }
      setSyncStatus('synced');
      const nextCfg = { ...cpanelSyncConfig, lastSyncedAt: Date.now() };
      setCpanelSyncConfig(nextCfg);
      saveCpanelSyncConfig(nextCfg);
    },
    [
      cpanelSyncConfig,
      conversations,
      customPrompts,
      customSkills,
      installedSkillIds,
      applyMergedSnapshot,
    ]
  );

  const handleSignOut = useCallback(async () => {
    await logoutUser(cpanelSyncConfig, authSession);
    setAuthSession(null);
    saveAuthSession(null);
    setSyncStatus('idle');
  }, [cpanelSyncConfig, authSession]);

  useEffect(() => {
    if (!authSession || !cpanelSyncConfig.autoSync || streamingMessageId) return;
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      void pushWorkspaceSync(cpanelSyncConfig, authSession, {
        conversations: stripTransientAttachmentData(conversations),
        customPrompts,
        customSkills,
        installedSkillIds,
        updatedAt: Date.now(),
      }).then((res) => {
        if (res.ok) {
          setSyncStatus('synced');
        }
      });
    }, 900);

    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, [
    authSession,
    cpanelSyncConfig,
    streamingMessageId,
    conversations,
    customPrompts,
    customSkills,
    installedSkillIds,
  ]);

  const totalMessageCount = useMemo(
    () => conversations.reduce((sum, c) => sum + c.messages.length, 0),
    [conversations]
  );

  const handleChangeAiMode = useCallback(
    (aiMode: AiModeId) => {
      if (!activeConversation) return;
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        aiMode,
      }));
    },
    [activeConversation, updateConversation]
  );

  const activeModel = useMemo(
    () =>
      activeConversation
        ? models.find((m) => m.id === activeConversation.modelId)
        : undefined,
    [activeConversation, models]
  );

  const activeModelCapabilities = useMemo(
    () =>
      resolveModelCapabilities(
        activeModel ?? activeConversation?.modelId,
        undefined,
        activeConversation ? modelOverrides[activeConversation.modelId] : undefined
      ),
    [activeConversation, activeModel, modelOverrides]
  );

  useEffect(() => {
    if (!activeConversation) return;
    if (
      activeModelCapabilities.reasoningMode === 'always' &&
      !activeConversation.extendedThinking
    ) {
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        extendedThinking: true,
        maxTokens: Math.max(
          c.maxTokens,
          c.effortLevel === 'max' ? 16384 : c.effortLevel === 'high' ? 8192 : 4096
        ),
      }));
    } else if (
      activeModelCapabilities.reasoningMode === 'none' &&
      activeConversation.extendedThinking
    ) {
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        extendedThinking: false,
      }));
    }
  }, [activeConversation, activeModelCapabilities.reasoningMode, updateConversation]);

  useEffect(() => {
    if (!modelSwitchNotice) return;
    const timer = window.setTimeout(() => setModelSwitchNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [modelSwitchNotice]);

  const handleChangeModel = useCallback(
    (nextModelId: string) => {
      if (!activeConversation || nextModelId === activeConversation.modelId) return;
      const targetModel = models.find((m) => m.id === nextModelId);
      const patch = computeModelSwitchPatch(
        activeConversation,
        targetModel ?? nextModelId,
        modelOverrides[nextModelId]
      );
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        modelId: nextModelId,
        extendedThinking: patch.extendedThinking,
        maxTokens: patch.maxTokens,
      }));
      setModelSwitchNotice(`${targetModel?.name || nextModelId} · ${patch.summary}`);
    },
    [activeConversation, modelOverrides, models, updateConversation]
  );

  const handleUpdateModelOverride = useCallback(
    (targetModelId: string, nextOverride: ModelCapabilityOverride | null) => {
      setModelOverrides((prev) => {
        const next = { ...prev };
        if (
          !nextOverride ||
          (nextOverride.supportsReasoning === undefined &&
            nextOverride.supportsVision === undefined)
        ) {
          delete next[targetModelId];
        } else {
          next[targetModelId] = nextOverride;
        }
        saveModelCapabilityOverrides(next);
        return next;
      });
      if (activeConversation && activeConversation.modelId === targetModelId) {
        const targetModel = models.find((m) => m.id === targetModelId);
        const patch = computeModelSwitchPatch(
          activeConversation,
          targetModel ?? targetModelId,
          nextOverride ?? undefined
        );
        updateConversation(activeConversation.id, (c) => ({
          ...c,
          extendedThinking: patch.extendedThinking,
          maxTokens: patch.maxTokens,
        }));
      }
    },
    [activeConversation, models, updateConversation]
  );

  const handleToggleThinking = useCallback(() => {
    if (!activeConversation) return;
    if (activeModelCapabilities.reasoningMode !== 'toggle') return;
    updateConversation(activeConversation.id, (c) => {
      const nextThinking = !c.extendedThinking;
      return {
        ...c,
        extendedThinking: nextThinking,
        maxTokens: nextThinking
          ? Math.max(
              c.maxTokens,
              c.effortLevel === 'max' ? 16384 : c.effortLevel === 'high' ? 8192 : 4096
            )
          : c.maxTokens,
      };
    });
  }, [activeConversation, activeModelCapabilities.reasoningMode, updateConversation]);

  const handleToggleWebSearch = useCallback(() => {
    if (!activeConversation) return;
    updateConversation(activeConversation.id, (c) => {
      const nextMode = cycleWebSearchMode(resolveWebSearchMode(c));
      return {
        ...c,
        webSearchMode: nextMode,
        webSearchEnabled: nextMode !== 'off',
      };
    });
  }, [activeConversation, updateConversation]);

  const handleChangeEffortLevel = useCallback(
    (effortLevel: EffortLevel) => {
      if (!activeConversation) return;
      const preset = EFFORT_LEVELS.find((e) => e.id === effortLevel);
      const reasoningMode = activeModelCapabilities.reasoningMode;
      updateConversation(activeConversation.id, (c) => ({
        ...c,
        effortLevel,
        maxTokens: preset ? preset.recommendedMaxTokens : c.maxTokens,
        temperature: preset ? preset.recommendedTemperature : c.temperature,
        extendedThinking:
          reasoningMode === 'always'
            ? true
            : reasoningMode === 'none'
            ? false
            : effortLevel === 'high' || effortLevel === 'max'
            ? true
            : effortLevel === 'low'
            ? false
            : c.extendedThinking,
      }));
    },
    [activeConversation, activeModelCapabilities.reasoningMode, updateConversation]
  );

  if (!activeConversation) return null;

  const isEmpty = activeConversation.messages.length === 0;
  const activeAiMode = AI_MODES.find(
    (m) => m.id === (activeConversation.aiMode || 'standard')
  );
  const activeEffort = EFFORT_LEVELS.find(
    (e) => e.id === (activeConversation.effortLevel || 'medium')
  );

  const lastAssistantId = [...activeConversation.messages]
    .reverse()
    .find((m) => m.role === 'assistant')?.id;

  return (
    <div className="flex h-dvh w-full overflow-hidden overscroll-none bg-[#FAFAFA] text-zinc-900 dark:bg-[#0E1012] dark:text-zinc-100">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversation.id}
        isOpen={sidebarOpen}
        isMobileOpen={mobileMenuOpen}
        theme={theme}
        installedSkillCount={installedSkills.length}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        onRenameConversation={handleRenameConversation}
        onTogglePinConversation={handleTogglePinConversation}
        onOpenPromptLibrary={() => setPromptLibraryOpen(true)}
        onOpenSkillLibrary={() => setSkillLibraryOpen(true)}
        onToggleCollapse={() => setSidebarOpen((o) => !o)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onExportBackup={handleExportWorkspaceBackup}
        onImportBackup={handleImportWorkspaceBackup}
      />

      {/* Main Workspace */}
      <div className="flex min-w-0 min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden">
          {/* Top Workspace Bar */}
          <header
            className={`z-10 flex h-12 sm:h-14 shrink-0 items-center justify-between gap-2 sm:gap-4 px-2.5 sm:px-5 transition-colors duration-200 ${
              isEmpty
                ? 'border-b border-transparent bg-transparent'
                : 'border-b border-zinc-200/70 bg-[#FAFAFA]/80 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#0E1012]/80'
            }`}
          >
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 md:hidden dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100 shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Expand sidebar"
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-200/60 hover:text-zinc-900 md:inline-flex dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100 shrink-0"
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
              )}

              {isEmpty ? (
                <span
                  className={`font-serif text-[15px] sm:text-[16px] font-medium tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap ${
                    sidebarOpen ? 'md:hidden' : 'inline-flex items-center gap-2'
                  }`}
                >
                  {!sidebarOpen && <NuvraMark size="xs" className="hidden md:inline-flex" />}
                  Nuvra
                </span>
              ) : (
                <div className="flex min-w-0 items-center gap-2 text-[13px] sm:text-sm">
                  <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                    {activeConversation.title}
                  </span>
                  {activeModel && (
                    <span className="hidden items-center gap-1.5 text-xs text-zinc-500 sm:inline-flex dark:text-zinc-400 whitespace-nowrap">
                      <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
                        ·
                      </span>
                      <span>{activeModel.name}</span>
                    {activeModelCapabilities.supportsReasoning && (
                      <span
                        title={
                          activeModelCapabilities.reasoningMode === 'always'
                            ? 'Reasoning always enabled'
                            : 'Supports toggleable reasoning'
                        }
                        className="inline-flex items-center text-emerald-600 dark:text-emerald-400"
                      >
                        <Brain className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                    {activeModelCapabilities.supportsVision && (
                      <span
                        title="Supports vision / image input"
                        className="inline-flex items-center text-sky-600 dark:text-sky-400"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                      </span>
                    )}
                    {activeAiMode && activeAiMode.id !== 'standard' ? (
                      <span
                        key={activeAiMode.id}
                        className={`nuvra-pop-in font-medium ${
                          activeAiMode.id === 'agentic-code'
                            ? 'text-indigo-700 dark:text-indigo-300'
                            : activeAiMode.id === 'architect'
                            ? 'text-teal-700 dark:text-teal-300'
                            : activeAiMode.id === 'research'
                            ? 'text-sky-700 dark:text-sky-300'
                            : 'text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        · {activeAiMode.shortLabel}
                      </span>
                    ) : null}
                    {activeEffort && activeEffort.id !== 'medium' ? (
                      <span
                        key={activeEffort.id}
                        className={`nuvra-pop-in inline-flex items-center gap-1 ${
                          activeEffort.id === 'max'
                            ? 'font-semibold text-amber-700 dark:text-amber-300'
                            : activeEffort.id === 'high'
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : ''
                        }`}
                      >
                        <span>·</span>
                        <span>{activeEffort.name} effort</span>
                        {activeEffort.id === 'max' && (
                          <Zap className="h-3 w-3 fill-current" aria-hidden="true" />
                        )}
                      </span>
                    ) : null}
                  </span>
                )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!isEmpty && (
                <ExportMenu
                  formats={['pdf', 'docx', 'pptx', 'xlsx', 'md']}
                  align="right"
                  variant="header"
                  hideLabelOnMobile
                  ariaLabel="Export conversation as PDF, Word, PowerPoint, Excel, or Markdown"
                  getPayload={() => ({
                    title: activeConversation.title || 'Nuvra Conversation',
                    subtitle: activeModel
                      ? `Conversation · ${activeModel.name} · Nuvra Studio`
                      : 'Conversation · Nuvra Studio',
                    markdown: exportConversationToMarkdown(activeConversation),
                  })}
                />
              )}

              <PWAInstallButton />

              <button
                type="button"
                onClick={() => setAppwriteModalOpen(true)}
                aria-label="Pengaturan koneksi server AI"
                title="Pengaturan Koneksi Server AI (opsional untuk pengguna lanjutan)"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-200/60 hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100 shrink-0"
              >
                <Settings className="h-4 w-4" />
              </button>

              {authSession ? (
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(true)}
                  aria-label={`Pengaturan profil & akun (${authSession.user.name})`}
                  title="Profil, Foto, Backup Chat & Kunci API"
                  className="inline-flex h-8 items-center gap-2 rounded-lg border border-zinc-200/90 bg-white px-2 text-xs font-medium text-zinc-800 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-[background-color,border-color,transform] duration-150 hover:border-zinc-300 hover:bg-zinc-50 active:scale-[0.98] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-zinc-200 dark:shadow-none dark:hover:border-white/[0.14] dark:hover:bg-white/[0.08] whitespace-nowrap shrink-0"
                >
                  <UserAvatar
                    name={authSession.user.name}
                    avatarColor={authSession.user.avatarColor}
                    avatarUrl={authSession.user.avatarUrl}
                    sizeClassName="h-5 w-5"
                    textClassName="text-[10px]"
                    roundedClassName="rounded-md"
                  />
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {authSession.user.name}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  title="Masuk atau buat akun untuk foto profil & simpan riwayat chat"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 sm:px-3 text-xs font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-[background-color,transform] duration-150 hover:bg-zinc-800 active:scale-[0.98] dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white whitespace-nowrap shrink-0"
                >
                  <LogIn className="hidden h-3.5 w-3.5 sm:block" />
                  <span>Masuk</span>
                </button>
              )}
            </div>
          </header>

          {storageWarning && (
            <div
              role="status"
              className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/35 dark:text-amber-200"
            >
              <div className="flex min-w-0 items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="truncate">{storageWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissedWarningRef.current = storageWarning;
                  setStorageWarning(null);
                }}
                aria-label="Dismiss storage warning"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/50"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {backupNotice && (
            <div
              role={backupNotice.ok ? 'status' : 'alert'}
              className={`flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2 text-xs ${
                backupNotice.ok
                  ? 'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/35 dark:text-emerald-200'
                  : 'border-red-200 bg-red-50/90 text-red-900 dark:border-red-900/50 dark:bg-red-950/35 dark:text-red-200'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                {backupNotice.ok ? (
                  <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                )}
                <span className="truncate">{backupNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setBackupNotice(null)}
                aria-label="Dismiss backup notice"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Chat Viewport */}
          {isEmpty ? (
            <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto overflow-x-hidden overscroll-contain px-3 pt-3 pb-6 sm:px-6 sm:py-10">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 z-0 transition-opacity duration-700 ${
                  activeConversation.effortLevel === 'max'
                    ? 'opacity-100 bg-[radial-gradient(ellipse_50%_38%_at_50%_42%,rgba(217,119,6,0.08),rgba(16,185,129,0.04)_52%,transparent_76%)] dark:bg-[radial-gradient(ellipse_50%_38%_at_50%_42%,rgba(251,191,36,0.07),rgba(16,185,129,0.035)_52%,transparent_76%)]'
                    : activeConversation.effortLevel === 'high'
                    ? 'opacity-100 bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(16,185,129,0.06),transparent_72%)] dark:bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(52,211,153,0.055),transparent_72%)]'
                    : activeConversation.aiMode === 'agentic-code'
                    ? 'opacity-100 bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(99,102,241,0.06),transparent_72%)] dark:bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(129,140,248,0.06),transparent_72%)]'
                    : activeConversation.aiMode === 'research'
                    ? 'opacity-100 bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(14,165,233,0.06),transparent_72%)] dark:bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(56,189,248,0.06),transparent_72%)]'
                    : activeConversation.aiMode === 'architect'
                    ? 'opacity-100 bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(20,184,166,0.06),transparent_72%)] dark:bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(45,212,191,0.06),transparent_72%)]'
                    : activeConversation.aiMode === 'self-improve'
                    ? 'opacity-100 bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(16,185,129,0.06),transparent_72%)] dark:bg-[radial-gradient(ellipse_46%_34%_at_50%_42%,rgba(52,211,153,0.055),transparent_72%)]'
                    : 'opacity-0'
                }`}
              />
              <div className="relative z-10 my-auto w-full max-w-[740px] space-y-4 sm:space-y-7">
                <div className="nuvra-fade-up flex flex-col items-center text-center">
                  <NuvraMark size="md" className="mb-2.5 sm:mb-4" />
                  <h1 className="font-serif text-[24px] font-medium leading-[1.15] tracking-[-0.025em] text-zinc-950 sm:text-[40px] [text-wrap:balance] dark:text-zinc-50">
                    {getGreeting()}
                  </h1>
                  <p className="mt-1.5 sm:mt-2 max-w-lg text-xs leading-relaxed text-zinc-500 sm:text-sm dark:text-zinc-400">
                    Tanya apa saja — tulis dokumen, analisis file/foto, cari info terbaru otomatis di web, atau buat flashcard hafalan.
                  </p>
                </div>

                <ChatComposer
                  modelId={activeConversation.modelId}
                  models={models}
                  cpanelSyncConfig={cpanelSyncConfig}
                  authSession={authSession}
                  styleId={activeConversation.styleId || 'normal'}
                  aiMode={activeConversation.aiMode || 'standard'}
                  effortLevel={activeConversation.effortLevel || 'medium'}
                  extendedThinking={Boolean(activeConversation.extendedThinking)}
                  webSearchMode={resolveWebSearchMode(activeConversation)}
                  installedSkills={installedSkills}
                  activeSkillIds={activeConversation.activeSkillIds || []}
                  customPrompts={customPrompts}
                  systemPrompt={activeConversation.systemPrompt}
                  temperature={activeConversation.temperature}
                  maxTokens={activeConversation.maxTokens}
                  isGenerating={Boolean(streamingMessageId)}
                  isRefreshingModels={isRefreshingModels}
                  centered
                  prefillPrompt={prefillPrompt}
                  onConsumedPrefill={() => setPrefillPrompt(undefined)}
                  modelCapabilities={activeModelCapabilities}
                  modelOverride={modelOverrides[activeConversation.modelId]}
                  modelOverrides={modelOverrides}
                  modelNotice={modelSwitchNotice}
                  onDismissModelNotice={() => setModelSwitchNotice(null)}
                  onChangeModelOverride={handleUpdateModelOverride}
                  onChangeModel={handleChangeModel}
                  onChangeStyle={(styleId) =>
                    updateConversation(activeConversation.id, (c) => ({
                      ...c,
                      styleId,
                    }))
                  }
                  onChangeAiMode={handleChangeAiMode}
                  onChangeEffortLevel={handleChangeEffortLevel}
                  onToggleThinking={handleToggleThinking}
                  onToggleWebSearch={handleToggleWebSearch}
                  onToggleActiveSkill={handleToggleActiveSkill}
                  onClearActiveSkills={handleClearActiveSkills}
                  onOpenSkillLibrary={() => setSkillLibraryOpen(true)}
                  onOpenPromptLibrary={() => setPromptLibraryOpen(true)}
                  onRefreshModels={handleRefreshModels}
                  onChangeParams={(params) =>
                    updateConversation(activeConversation.id, (c) => ({
                      ...c,
                      ...params,
                    }))
                  }
                  onSend={(t, a) => handleSend(t, a)}
                  onStop={handleStop}
                />

                {/* Starter Prompts */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
                  {STARTER_PROMPTS.map((item, idx) => {
                    const StarterIcon =
                      item.id === 'interactive-ui'
                        ? LayoutTemplate
                        : item.id === 'study-flashcards'
                        ? Layers
                        : item.id === 'daily-writing-id'
                        ? PenLine
                        : item.id === 'reasoning-trace'
                        ? Scale
                        : Network;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() =>
                          handleSend(item.prompt, [], item.recommendedModelId)
                        }
                        className={`nuvra-fade-up nuvra-stagger-${Math.min(
                          idx + 1,
                          4
                        )} group flex h-full flex-col justify-start rounded-xl border border-zinc-200/80 bg-white/85 p-3 text-left transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:border-zinc-300 hover:bg-white hover:shadow-[0_4px_16px_-6px_rgba(0,0,0,0.07)] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.025] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.045] dark:hover:shadow-none`}
                      >
                        <div className="flex w-full items-start justify-between gap-2.5 sm:gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <StarterIcon
                              className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-colors group-hover:text-emerald-600 dark:text-zinc-500 dark:group-hover:text-emerald-400"
                              aria-hidden="true"
                            />
                            <span className="text-xs sm:text-[13px] font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                              {item.title}
                            </span>
                          </div>
                          <ArrowUpRight
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 opacity-0 -translate-x-0.5 translate-y-0.5 transition-[opacity,transform,color] duration-200 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:text-zinc-700 group-hover:opacity-100 dark:group-hover:text-zinc-200"
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-1 sm:mt-1.5 pl-5.5 text-[11px] sm:text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                          {item.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <div
                  ref={threadScrollRef}
                  onScroll={handleThreadScroll}
                  className="h-full overflow-y-auto overflow-x-hidden overscroll-contain px-3 pt-4 pb-5 sm:px-6 sm:pt-7 sm:pb-8"
                >
                  <div className="mx-auto w-full min-w-0 max-w-[740px] space-y-5 sm:space-y-8">
                    {activeConversation.messages.map((msg, msgIdx) => {
                      const isMsgStreaming = streamingMessageId === msg.id;
                      const prevMsg =
                        isMsgStreaming && msgIdx > 0
                          ? activeConversation.messages[msgIdx - 1]
                          : undefined;
                      const hasFollowingUserMessage = activeConversation.messages
                        .slice(msgIdx + 1)
                        .some((m) => m.role === 'user');
                      return (
                      <MessageItem
                        key={msg.id}
                        message={msg}
                        models={models}
                        theme={theme}
                        aiMode={isMsgStreaming ? activeConversation.aiMode || 'standard' : undefined}
                        effortLevel={isMsgStreaming ? activeConversation.effortLevel || 'medium' : undefined}
                        userPrompt={prevMsg?.role === 'user' ? prevMsg.content : undefined}
                        isStreaming={isMsgStreaming}
                        isLastAssistant={msg.id === lastAssistantId}
                        hasFollowingUserMessage={hasFollowingUserMessage}
                        onCopy={handleCopyText}
                        onRegenerate={handleRegenerate}
                        onRetryFaster={handleRetryFaster}
                        onContinueFromThought={handleContinueFromThought}
                        onSwitchVariant={handleSwitchVariant}
                        onEditUserMessage={handleEditUserMessage}
                        onOpenArtifact={handleOpenArtifact}
                        onSubmitQuestionAnswers={(formattedReply) =>
                          handleSend(formattedReply, [])
                        }
                        onDownloadAttachment={
                          canUploadToCpanel(cpanelSyncConfig, authSession)
                            ? handleDownloadAttachment
                            : undefined
                        }
                      />
                      );
                    })}
                    <div ref={threadEndRef} className="h-2" />
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-14 bg-gradient-to-t from-[#FAFAFA] via-[#FAFAFA]/80 to-transparent dark:from-[#0E1012] dark:via-[#0E1012]/80"
                />

                {showScrollBottom && (
                  <button
                    type="button"
                    onClick={() => scrollToBottom('smooth')}
                    aria-label="Scroll to latest messages"
                    className="nuvra-pop-in absolute bottom-2 left-1/2 z-20 inline-flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full border border-zinc-200/90 bg-white/95 text-zinc-700 shadow-[0_4px_14px_rgba(0,0,0,0.14)] backdrop-blur-md transition-[transform,background-color,color] duration-150 hover:-translate-y-0.5 hover:bg-zinc-50 hover:text-zinc-950 active:scale-95 dark:border-white/[0.14] dark:bg-[#1E2127]/95 dark:text-zinc-200 dark:shadow-[0_6px_20px_rgba(0,0,0,0.72)] dark:hover:bg-[#272B33]"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Pinned Bottom Composer */}
              <div className="shrink-0 bg-[#FAFAFA] px-2.5 pt-1 pb-2 sm:px-6 sm:pt-2 sm:pb-3.5 dark:bg-[#0E1012]">
                <div className="mx-auto w-full min-w-0 max-w-[740px]">
                  <ChatComposer
                    modelId={activeConversation.modelId}
                    models={models}
                    cpanelSyncConfig={cpanelSyncConfig}
                    authSession={authSession}
                    styleId={activeConversation.styleId || 'normal'}
                    aiMode={activeConversation.aiMode || 'standard'}
                    effortLevel={activeConversation.effortLevel || 'medium'}
                    extendedThinking={Boolean(activeConversation.extendedThinking)}
                    webSearchMode={resolveWebSearchMode(activeConversation)}
                    installedSkills={installedSkills}
                    activeSkillIds={activeConversation.activeSkillIds || []}
                    customPrompts={customPrompts}
                    systemPrompt={activeConversation.systemPrompt}
                    temperature={activeConversation.temperature}
                    maxTokens={activeConversation.maxTokens}
                    isGenerating={Boolean(streamingMessageId)}
                    isRefreshingModels={isRefreshingModels}
                    prefillPrompt={prefillPrompt}
                    onConsumedPrefill={() => setPrefillPrompt(undefined)}
                    modelCapabilities={activeModelCapabilities}
                    modelOverride={modelOverrides[activeConversation.modelId]}
                    modelOverrides={modelOverrides}
                    modelNotice={modelSwitchNotice}
                    onDismissModelNotice={() => setModelSwitchNotice(null)}
                    onChangeModelOverride={handleUpdateModelOverride}
                    onChangeModel={handleChangeModel}
                    onChangeStyle={(styleId) =>
                      updateConversation(activeConversation.id, (c) => ({
                        ...c,
                        styleId,
                      }))
                    }
                    onChangeAiMode={handleChangeAiMode}
                    onChangeEffortLevel={handleChangeEffortLevel}
                    onToggleThinking={handleToggleThinking}
                    onToggleWebSearch={handleToggleWebSearch}
                    onToggleActiveSkill={handleToggleActiveSkill}
                    onClearActiveSkills={handleClearActiveSkills}
                    onOpenSkillLibrary={() => setSkillLibraryOpen(true)}
                    onOpenPromptLibrary={() => setPromptLibraryOpen(true)}
                    onRefreshModels={handleRefreshModels}
                    onChangeParams={(params) =>
                      updateConversation(activeConversation.id, (c) => ({
                        ...c,
                        ...params,
                      }))
                    }
                    onSend={(t, a) => handleSend(t, a)}
                    onStop={handleStop}
                  />
                  <p className="mt-2 text-center text-[11px] text-zinc-500 dark:text-zinc-400/80">
                    AI responses may make mistakes. Verify important information.
                  </p>
                </div>
              </div>
            </>
          )}
        </main>

        {/* Artifacts Split Panel */}
        {activeArtifact && (
          <ArtifactPanel
            key={activeArtifact.id}
            artifact={activeArtifact}
            theme={theme}
            onClose={() => setActiveArtifact(null)}
          />
        )}
      </div>

      <AppwriteModal
        isOpen={appwriteModalOpen}
        config={appwriteConfig}
        syncConfig={cpanelSyncConfig}
        defaultAuthApiUrl={
          cpanelSyncConfig.mode === 'cpanel-api' ? cpanelSyncConfig.apiBaseUrl : ''
        }
        userAuth={userAuthForProxy}
        onSave={handleSaveAppwriteConfig}
        onSaveSyncConfig={handleUpdateSyncConfig}
        onResetSyncConfig={handleResetSyncConfig}
        onModelsSynced={handleModelsSynced}
        onClose={() => setAppwriteModalOpen(false)}
      />

      <PromptLibraryModal
        isOpen={promptLibraryOpen}
        customPrompts={customPrompts}
        onSaveCustomPrompts={handleSaveCustomPrompts}
        onUseTemplate={handleUsePromptTemplate}
        onClose={() => setPromptLibraryOpen(false)}
      />

      <SkillLibraryModal
        isOpen={skillLibraryOpen}
        installedSkillIds={installedSkillIds}
        activeSkillIds={activeConversation.activeSkillIds || []}
        customSkills={customSkills}
        onToggleInstallSkill={handleToggleInstallSkill}
        onInstallMultipleSkills={handleInstallMultipleSkills}
        onToggleActiveSkill={handleToggleActiveSkill}
        onImportCustomSkill={handleImportCustomSkill}
        onDeleteCustomSkill={handleDeleteCustomSkill}
        onClose={() => setSkillLibraryOpen(false)}
      />

      <AuthModal
        isOpen={authModalOpen}
        syncConfig={cpanelSyncConfig}
        onAuthSuccess={handleAuthSuccess}
        onClose={() => setAuthModalOpen(false)}
      />

      <AccountModal
        isOpen={accountModalOpen}
        session={authSession}
        syncConfig={cpanelSyncConfig}
        syncStatus={syncStatus}
        stats={{
          conversationCount: conversations.length,
          messageCount: totalMessageCount,
          installedSkillCount: installedSkillIds.length,
          customPromptCount: customPrompts.length,
        }}
        onUpdateSession={handleUpdateSession}
        onUpdateSyncConfig={handleUpdateSyncConfig}
        onPushSync={handlePushSync}
        onPullSync={handlePullSync}
        onExportBackup={handleExportWorkspaceBackup}
        onImportBackup={handleImportWorkspaceBackup}
        onSignOut={handleSignOut}
        onApiKeysChanged={() => setLocalKeysVersion((v) => v + 1)}
        appwriteConfig={appwriteConfig}
        onOpenConnectionSettings={() => {
          setAccountModalOpen(false);
          setAppwriteModalOpen(true);
        }}
        onClose={() => setAccountModalOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
