import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  Eye,
  LogIn,
  Menu,
  PanelLeft,
  Server,
  X,
} from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AppwriteModal } from './components/AppwriteModal';
import { ArtifactPanel } from './components/ArtifactPanel';
import { AuthModal } from './components/AuthModal';
import { ChatComposer } from './components/ChatComposer';
import { ExportMenu } from './components/ExportMenu';
import { MessageItem } from './components/MessageItem';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { PromptLibraryModal } from './components/PromptLibraryModal';
import { Sidebar } from './components/Sidebar';
import { SkillLibraryModal } from './components/SkillLibraryModal';
import { HERMES_MARKETPLACE_SKILLS } from './data/hermesSkills';
import { AI_MODES, EFFORT_LEVELS, STARTER_PROMPTS } from './data/models';
import {
  fetchAvailableModels,
  runChatCompletion,
  runDuckDuckGoSearch,
} from './services/appwriteClient';
import {
  getLocalActiveApiKeys,
  getUserInitials,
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
} from './types/chat';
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
import { buildSearchQueryFromPrompt } from './utils/webSearch';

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
    if (!authSession) return undefined;
    return {
      authToken: authSession.token,
      clientApiKeys:
        authSession.source === 'local-fallback'
          ? getLocalActiveApiKeys(authSession)
          : undefined,
    };
  }, [authSession, localKeysVersion]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const syncTimerRef = useRef<number | null>(null);
  const dismissedWarningRef = useRef<string | null>(null);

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
      themeMeta.setAttribute('content', theme === 'dark' ? '#111315' : '#F9FAFB');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const scrollToBottom = useCallback(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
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

    const fresh = createConversation({
      modelId: inheritedModelId,
      styleId: activeConversation?.styleId || 'normal',
      aiMode: activeConversation?.aiMode || 'standard',
      effortLevel: inheritedEffort,
      extendedThinking: inheritedThinking,
      webSearchEnabled: Boolean(activeConversation?.webSearchEnabled),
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
      webSearchEnabled: boolean,
      skillsForRun: HermesSkill[],
      existingAssistantToAppend?: ChatMessage
    ) => {
      const assistantMsgId = existingAssistantToAppend?.id || generateId('msg');
      const startedAt = Date.now();
      const latestUserPrompt =
        [...historyForApi].reverse().find((m) => m.role === 'user')?.content || '';
      const initialSearchQuery = webSearchEnabled
        ? buildSearchQueryFromPrompt(latestUserPrompt, historyForApi)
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

      updateConversation(convId, (conv) => ({
        ...conv,
        messages: [...historyForApi, assistantPlaceholder],
        updatedAt: Date.now(),
      }));

      setStreamingMessageId(assistantMsgId);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setTimeout(scrollToBottom, 40);

      let resolvedSearchQuery = initialSearchQuery;
      let resolvedSearchResults = undefined as ChatMessage['webSearchResults'];
      let resolvedSearchWarning = undefined as string | undefined;

      try {
        if (webSearchEnabled && initialSearchQuery) {
          const searchRes = await runDuckDuckGoSearch(appwriteConfig, initialSearchQuery, {
            maxResults: 5,
            signal: controller.signal,
            userAuth: userAuthForProxy,
          });
          resolvedSearchQuery = searchRes.query;
          resolvedSearchResults = searchRes.results;
          resolvedSearchWarning = searchRes.warning;

          updateConversation(convId, (conv) => ({
            ...conv,
            messages: conv.messages.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    webSearchQuery: resolvedSearchQuery,
                    webSearchResults: resolvedSearchResults,
                    webSearchWarning: resolvedSearchWarning,
                    variants: m.variants
                      ? m.variants.map((v, idx) =>
                          idx === m.variants!.length - 1
                            ? {
                                ...v,
                                webSearchQuery: resolvedSearchQuery,
                                webSearchResults: resolvedSearchResults,
                                webSearchWarning: resolvedSearchWarning,
                              }
                            : v
                        )
                      : undefined,
                  }
                : m
            ),
          }));
        }

        const result = await runChatCompletion(
          appwriteConfig,
          historyForApi,
          systemPrompt,
          modelId,
          temperature,
          maxTokens,
          {
            signal: controller.signal,
            onDelta: (fullContent, fullReasoning) => {
              updateConversation(convId, (conv) => ({
                ...conv,
                messages: conv.messages.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: fullContent, reasoning: fullReasoning }
                    : m
                ),
              }));
            },
          },
          {
            styleId,
            extendedThinking,
            activeSkills: skillsForRun,
            aiMode,
            effortLevel,
            modelCapabilities: resolveModelCapabilities(
              models.find((m) => m.id === modelId) ?? modelId,
              undefined,
              modelOverrides[modelId]
            ),
            userAuth: userAuthForProxy,
            webSearchQuery: resolvedSearchQuery || undefined,
            webSearchResults: resolvedSearchResults,
          }
        );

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
              durationMs,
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

        updateConversation(convId, (conv) => ({
          ...conv,
          updatedAt: Date.now(),
          messages: conv.messages.map((m) => {
            if (m.id !== assistantMsgId) return m;
            const content = isAbort ? m.content || 'Generation stopped.' : errText;
            const isError = !isAbort;
            const nextVariants = m.variants
              ? m.variants.map((v, idx) =>
                  idx === m.variants!.length - 1
                    ? {
                        content,
                        reasoning: m.reasoning,
                        modelId,
                        durationMs,
                        isError,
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
              isError,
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
        Boolean(activeConversation.webSearchEnabled),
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
      Boolean(activeConversation.webSearchEnabled),
      activeSkills,
      last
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
        Boolean(activeConversation.webSearchEnabled),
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

  const handleModelsSynced = useCallback((synced: NvidiaModel[]) => {
    setModels(synced);
    saveCachedModels(synced);
  }, []);

  const handleRefreshModels = useCallback(async () => {
    if (appwriteConfig.mode === 'preview') {
      setAppwriteModalOpen(true);
      return;
    }
    setIsRefreshingModels(true);
    const res = await fetchAvailableModels(appwriteConfig, userAuthForProxy);
    if (!res.error && res.fromLive) {
      handleModelsSynced(res.models);
    }
    setIsRefreshingModels(false);
  }, [appwriteConfig, handleModelsSynced, userAuthForProxy]);

  useEffect(() => {
    if (appwriteConfig.mode === 'preview') return;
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
      if (next.mode !== 'preview') {
        fetchAvailableModels(next, userAuthForProxy).then((res) => {
          if (!res.error && res.fromLive) {
            handleModelsSynced(res.models);
          }
        });
      }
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
        maxTokens: Math.max(c.maxTokens, 4096),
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
        maxTokens: nextThinking ? Math.max(c.maxTokens, 4096) : c.maxTokens,
      };
    });
  }, [activeConversation, activeModelCapabilities.reasoningMode, updateConversation]);

  const handleToggleWebSearch = useCallback(() => {
    if (!activeConversation) return;
    updateConversation(activeConversation.id, (c) => ({
      ...c,
      webSearchEnabled: !c.webSearchEnabled,
    }));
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

  const connectionSummary =
    appwriteConfig.mode === 'function-url'
      ? 'Appwrite Function'
      : appwriteConfig.mode === 'appwrite-sdk'
      ? 'Appwrite API'
      : 'Preview mode';

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F9FAFB] text-zinc-900 dark:bg-[#111315] dark:text-zinc-100">
      <Sidebar
        conversations={conversations}
        activeConversationId={activeConversation.id}
        isOpen={sidebarOpen}
        isMobileOpen={mobileMenuOpen}
        theme={theme}
        appwriteConfig={appwriteConfig}
        installedSkillCount={installedSkills.length}
        authSession={authSession}
        syncConfig={cpanelSyncConfig}
        syncStatus={syncStatus}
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
        onOpenAppwriteSettings={() => setAppwriteModalOpen(true)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenAccount={() => setAccountModalOpen(true)}
        onExportBackup={handleExportWorkspaceBackup}
        onImportBackup={handleImportWorkspaceBackup}
      />

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col">
          {/* Top Workspace Bar */}
          <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-zinc-200/70 px-4 dark:border-zinc-800/80">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 md:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Expand sidebar"
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 md:inline-flex dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 shrink-0"
                >
                  <PanelLeft className="h-4 w-4" />
                </button>
              )}

              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                  {isEmpty ? 'New chat' : activeConversation.title}
                </span>
                {activeModel && (
                  <span className="hidden items-center gap-1.5 text-xs text-zinc-500 sm:inline-flex dark:text-zinc-400/90 whitespace-nowrap">
                    <span>· {activeModel.name}</span>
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
                    {activeAiMode && activeAiMode.id !== 'standard'
                      ? <span>· {activeAiMode.shortLabel}</span>
                      : null}
                    {activeEffort && activeEffort.id !== 'medium'
                      ? <span>· {activeEffort.name} effort</span>
                      : null}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#1A1D21] dark:text-zinc-300 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
              >
                <Server className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">{connectionSummary}</span>
                <span className="sm:hidden">Appwrite</span>
              </button>

              {authSession ? (
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(true)}
                  aria-label={`Account settings (${authSession.user.name})`}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-[#1A1D21] dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
                >
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-semibold text-white"
                    style={{ backgroundColor: authSession.user.avatarColor }}
                    aria-hidden="true"
                  >
                    {getUserInitials(authSession.user.name)}
                  </span>
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {authSession.user.name}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign in</span>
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
            <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-10">
              <div className="w-full max-w-3xl space-y-8">
                <div className="text-center space-y-2">
                  <h1 className="font-serif text-3xl font-medium tracking-tight text-zinc-950 sm:text-4xl [text-wrap:balance] dark:text-zinc-50">
                    {getGreeting()}
                  </h1>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Static AI workspace · Appwrite Functions · NVIDIA NIM
                  </p>
                </div>

                <ChatComposer
                  modelId={activeConversation.modelId}
                  models={models}
                  styleId={activeConversation.styleId || 'normal'}
                  aiMode={activeConversation.aiMode || 'standard'}
                  effortLevel={activeConversation.effortLevel || 'medium'}
                  extendedThinking={Boolean(activeConversation.extendedThinking)}
                  webSearchEnabled={Boolean(activeConversation.webSearchEnabled)}
                  installedSkills={installedSkills}
                  activeSkillIds={activeConversation.activeSkillIds || []}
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
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        handleSend(item.prompt, [], item.recommendedModelId)
                      }
                      className="rounded-xl border border-zinc-200/90 bg-white p-3.5 text-left transition-colors hover:border-zinc-300 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-zinc-800 dark:bg-[#17191C] dark:hover:border-zinc-700 dark:hover:bg-[#1D2024]"
                    >
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.title}
                      </div>
                      <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        {item.subtitle}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto px-4 py-6">
                <div className="mx-auto w-full max-w-3xl space-y-7">
                  {activeConversation.messages.map((msg) => (
                    <MessageItem
                      key={msg.id}
                      message={msg}
                      models={models}
                      theme={theme}
                      isStreaming={streamingMessageId === msg.id}
                      isLastAssistant={msg.id === lastAssistantId}
                      onCopy={handleCopyText}
                      onRegenerate={handleRegenerate}
                      onSwitchVariant={handleSwitchVariant}
                      onEditUserMessage={handleEditUserMessage}
                      onOpenArtifact={handleOpenArtifact}
                    />
                  ))}
                  <div ref={threadEndRef} className="h-2" />
                </div>
              </div>

              {/* Pinned Bottom Composer */}
              <div className="shrink-0 bg-gradient-to-t from-[#F9FAFB] via-[#F9FAFB] to-transparent px-4 pt-2 pb-4 dark:from-[#111315] dark:via-[#111315]">
                <div className="mx-auto w-full max-w-3xl">
                  <ChatComposer
                    modelId={activeConversation.modelId}
                    models={models}
                    styleId={activeConversation.styleId || 'normal'}
                    aiMode={activeConversation.aiMode || 'standard'}
                    effortLevel={activeConversation.effortLevel || 'medium'}
                    extendedThinking={Boolean(activeConversation.extendedThinking)}
                    webSearchEnabled={Boolean(activeConversation.webSearchEnabled)}
                    installedSkills={installedSkills}
                    activeSkillIds={activeConversation.activeSkillIds || []}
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
                  <p className="mt-2 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
                    Requests route through your Appwrite Function to NVIDIA NIM. Verify important outputs.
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
        defaultAuthApiUrl={
          cpanelSyncConfig.mode === 'cpanel-api' ? cpanelSyncConfig.apiBaseUrl : ''
        }
        userAuth={userAuthForProxy}
        onSave={handleSaveAppwriteConfig}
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
        onUpdateSyncConfig={handleUpdateSyncConfig}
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
        onClose={() => setAccountModalOpen(false)}
      />

      <OfflineIndicator />
    </div>
  );
}
