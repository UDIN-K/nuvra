import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import { NVIDIA_MODELS } from '../data/models';
import type {
  AiModeId,
  ArtifactItem,
  AttachmentFile,
  ChatMessage,
  EffortLevel,
  NvidiaModel,
} from '../types/chat';
import {
  EXPRESSION_ROTATE_INTERVAL_MS,
  selectAssistantExpression,
  type AssistantExpressionPhase,
} from '../utils/assistantExpressions';
import {
  extractTablesFromMarkdown,
  stripInlineMarkdown,
  type ExportFormat,
} from '../utils/documentHelpers';
import { extractArtifacts, parseThinkTags } from '../utils/messageParser';
import { getWebSearchSourceLabel, sanitizeWebUrl } from '../utils/webSearch';
import { ExportMenu } from './ExportMenu';
import { MarkdownRenderer } from './MarkdownRenderer';
import { NuvraMark } from './NuvraMark';

interface MessageItemProps {
  message: ChatMessage;
  models?: NvidiaModel[];
  theme?: 'light' | 'dark';
  aiMode?: AiModeId;
  effortLevel?: EffortLevel;
  userPrompt?: string;
  isStreaming: boolean;
  isLastAssistant: boolean;
  hasFollowingUserMessage?: boolean;
  onCopy: (text: string) => void;
  onRegenerate: () => void;
  onRetryFaster?: () => void;
  onContinueFromThought?: () => void;
  onSwitchVariant: (messageId: string, nextIndex: number) => void;
  onEditUserMessage: (messageId: string, newText: string) => void;
  onOpenArtifact: (artifact: ArtifactItem) => void;
  onSubmitQuestionAnswers?: (formattedReply: string) => void;
  onDownloadAttachment?: (attachment: AttachmentFile) => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  models = NVIDIA_MODELS,
  theme = 'light',
  aiMode = 'standard',
  effortLevel = 'medium',
  userPrompt,
  isStreaming,
  isLastAssistant,
  hasFollowingUserMessage = false,
  onCopy,
  onRegenerate,
  onRetryFaster,
  onContinueFromThought,
  onSwitchVariant,
  onEditUserMessage,
  onOpenArtifact,
  onSubmitQuestionAnswers,
  onDownloadAttachment,
}) => {
  const [copied, setCopied] = useState(false);
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);

  const safeWebSources = useMemo(
    () =>
      (message.webSearchResults || [])
        .map((item) => {
          const safeUrl = sanitizeWebUrl(item.url);
          return safeUrl ? { ...item, url: safeUrl } : null;
        })
        .filter((item): item is NonNullable<typeof item> => item !== null),
    [message.webSearchResults]
  );

  const parsedThink = useMemo(() => parseThinkTags(message.content), [message.content]);
  const combinedReasoning = message.reasoning || parsedThink.reasoning;
  const answerContent = message.isError ? '' : parsedThink.answer;
  const displayError = message.streamError || (message.isError ? message.content : '');
  const isResuming = Boolean(isStreaming && message.resumeStatus);
  const isSearchingLive = Boolean(
    isStreaming &&
      (message.webSearchSearching ||
        (message.webSearchQuery &&
          message.webSearchResults === undefined &&
          !message.webSearchWarning))
  );
  const isActivelyThinking = Boolean(
    isStreaming &&
      !isResuming &&
      !message.webSearchSearching &&
      (parsedThink.isThinking ||
        (Boolean(combinedReasoning.trim()) && !answerContent.trim()))
  );
  const isWaitingForFirstToken = Boolean(
    isStreaming &&
      !answerContent &&
      !displayError &&
      !isSearchingLive &&
      !isResuming &&
      !isActivelyThinking
  );

  const liveExpressionPhase: AssistantExpressionPhase | null = isResuming
    ? 'resuming'
    : isSearchingLive
    ? 'searching'
    : isActivelyThinking
    ? 'thinking'
    : isWaitingForFirstToken
    ? 'generating'
    : null;

  const [expressionTick, setExpressionTick] = useState(0);

  useEffect(() => {
    setExpressionTick(0);
    if (!liveExpressionPhase || liveExpressionPhase === 'resuming') return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setExpressionTick((t) => t + 1);
    }, EXPRESSION_ROTATE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [liveExpressionPhase, message.id]);

  const liveExpression = useMemo(
    () =>
      liveExpressionPhase
        ? selectAssistantExpression({
            phase: liveExpressionPhase,
            aiMode,
            effortLevel,
            seed: message.id,
            tick: expressionTick,
            userPrompt,
            reasoningText: combinedReasoning,
            resumeAttempt: message.resumeAttempt,
            resumeStatus: message.resumeStatus,
          })
        : null,
    [
      liveExpressionPhase,
      aiMode,
      effortLevel,
      message.id,
      expressionTick,
      userPrompt,
      combinedReasoning,
      message.resumeAttempt,
      message.resumeStatus,
    ]
  );
  const hasTimeoutOrStreamError = Boolean(
    displayError &&
      /timed?\s*out|timeout|stream|interrupted|dropped|gateway|504|502|524|ended before/i.test(
        displayError
      )
  );
  const canContinueFromThought = Boolean(
    onContinueFromThought &&
      (combinedReasoning.trim() || (!message.isError && answerContent.trim()))
  );
  const reasoningWordCount = useMemo(
    () =>
      combinedReasoning.trim()
        ? combinedReasoning.trim().split(/\s+/).length
        : 0,
    [combinedReasoning]
  );

  const artifacts = useMemo(
    () =>
      message.role === 'assistant'
        ? extractArtifacts(answerContent, message.id)
        : [],
    [answerContent, message.id, message.role]
  );

  const modelLabel = useMemo(() => {
    if (!message.modelId) return '';
    return models.find((m) => m.id === message.modelId)?.name || message.modelId;
  }, [message.modelId, models]);

  const exportTitle = useMemo(() => {
    const hMatch = answerContent.match(/^#{1,3}\s+(.+)$/m);
    if (hMatch?.[1]) return stripInlineMarkdown(hMatch[1]).slice(0, 70);
    const firstLine = answerContent
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('```'));
    return firstLine ? stripInlineMarkdown(firstLine).slice(0, 60) : 'Nuvra Response';
  }, [answerContent]);

  const exportFormats = useMemo<ExportFormat[]>(() => {
    if (message.role !== 'assistant' || !answerContent) return ['pdf', 'docx', 'md'];
    const looksLikeSlides =
      /```(?:slides|slide)\b/i.test(answerContent) ||
      (answerContent.match(/\n---\n/g)?.length || 0) >= 2;
    const hasTables = extractTablesFromMarkdown(answerContent).length > 0;
    if (looksLikeSlides) return ['pptx', 'pdf', 'docx', 'xlsx', 'csv', 'md'];
    if (hasTables) return ['pdf', 'xlsx', 'csv', 'docx', 'pptx', 'md'];
    return ['pdf', 'docx', 'pptx', 'xlsx', 'csv', 'md'];
  }, [answerContent, message.role]);

  const variantCount = message.variants?.length || 0;
  const activeVariantIdx = message.activeVariantIndex ?? 0;

  const handleCopyClick = () => {
    onCopy(answerContent || message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (message.role === 'user') {
    return (
      <div className="nuvra-msg-in group flex min-w-0 justify-end">
        <div
          className={`min-w-0 ${
            isEditing ? 'w-full max-w-[94%] sm:max-w-[78%]' : 'max-w-[88%] sm:max-w-[78%]'
          }`}
        >
          {isEditing ? (
            <div className="rounded-2xl border border-zinc-300 bg-white p-3 dark:border-white/[0.1] dark:bg-[#1A1D21]">
              <textarea
                rows={3}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                aria-label="Edit message"
                className="w-full resize-y bg-transparent text-[13.5px] sm:text-[15px] leading-relaxed text-zinc-900 focus:outline-none dark:text-zinc-100"
              />
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setEditDraft(message.content);
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (editDraft.trim()) {
                      onEditUserMessage(message.id, editDraft.trim());
                      setIsEditing(false);
                    }
                  }}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Save &amp; Send
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="rounded-[18px] sm:rounded-[20px] rounded-br-[6px] bg-[#EFEFF2] px-3.5 py-2 sm:px-4 sm:py-2.5 text-[13.5px] sm:text-[15px] leading-[1.55] sm:leading-[1.6] text-zinc-900 dark:bg-[#1E2127] dark:text-zinc-100">
                {message.attachments && message.attachments.length > 0 && (
                  <div className="mb-2.5 flex flex-wrap gap-2">
                    {message.attachments.map((att) =>
                      att.kind === 'image' && att.dataUrl ? (
                        <div key={att.id} className="relative">
                          <img
                            src={att.dataUrl}
                            alt={att.name}
                            className="h-20 w-20 rounded-lg border border-zinc-200 object-cover dark:border-zinc-700"
                          />
                          {att.remoteUploadId && onDownloadAttachment && (
                            <button
                              type="button"
                              onClick={() => onDownloadAttachment(att)}
                              aria-label={`Download ${att.name}`}
                              title={`Download original ${att.name} from cPanel`}
                              className="absolute right-1 bottom-1 inline-flex h-6 w-6 items-center justify-center rounded-md bg-zinc-900/75 text-white backdrop-blur-xs transition-colors hover:bg-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ) : att.kind === 'image' ? (
                        <span
                          key={att.id}
                          title={
                            att.remoteUploadId
                              ? 'Original image is stored on cPanel. Download to view full resolution.'
                              : 'Image preview is kept in session memory and omitted after page reload to save browser storage.'
                          }
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white/70 px-2 py-0.5 text-xs text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-900/60 dark:text-zinc-300"
                        >
                          <ImageIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="min-w-0 max-w-[160px] truncate">{att.name}</span>
                          {att.storage === 'cpanel' && (
                            <Cloud
                              className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-label="Stored on cPanel"
                            />
                          )}
                          <span className="shrink-0 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                            {att.remoteUploadId
                              ? att.meta || 'Image · cPanel'
                              : att.meta
                                ? `${att.meta} · session only`
                                : 'Image · session only'}
                          </span>
                          {att.remoteUploadId && onDownloadAttachment && (
                            <button
                              type="button"
                              onClick={() => onDownloadAttachment(att)}
                              aria-label={`Download ${att.name}`}
                              title={`Download ${att.name} from cPanel`}
                              className="ml-0.5 shrink-0 rounded p-0.5 text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-emerald-400"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      ) : (
                        <span
                          key={att.id}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-zinc-200/80 bg-white/70 px-2 py-0.5 text-xs text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-900/60 dark:text-zinc-300"
                        >
                          <FileText className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span className="min-w-0 max-w-[180px] truncate">{att.name}</span>
                          {att.storage === 'cpanel' && (
                            <Cloud
                              className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                              aria-label="Stored on cPanel"
                            />
                          )}
                          {att.meta && (
                            <span className="shrink-0 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                              {att.meta}
                            </span>
                          )}
                          {att.remoteUploadId && onDownloadAttachment && (
                            <button
                              type="button"
                              onClick={() => onDownloadAttachment(att)}
                              aria-label={`Download ${att.name}`}
                              title={`Download ${att.name} from cPanel`}
                              className="ml-0.5 shrink-0 rounded p-0.5 text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-emerald-400"
                            >
                              <Download className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      )
                    )}
                  </div>
                )}
                {message.content && (
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere] break-words">
                    {message.content}
                  </p>
                )}
              </div>
              <div className="flex justify-end opacity-75 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditDraft(message.content);
                    setIsEditing(true);
                  }}
                  aria-label="Edit prompt"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-zinc-100"
                >
                  <Pencil className="h-3 w-3" />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <article className="nuvra-msg-in group min-w-0 w-full space-y-3">
      {/* Assistant header label */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="inline-flex items-center gap-1.5">
          <NuvraMark size="xs" />
          <span className="font-serif text-sm font-medium text-zinc-900 dark:text-zinc-100">
            Nuvra
          </span>
        </span>
        {modelLabel && (
          <>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
              ·
            </span>
            <span>{modelLabel}</span>
          </>
        )}
        {typeof message.durationMs === 'number' && !isStreaming && (
          <>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {(message.durationMs / 1000).toFixed(1)}s
            </span>
          </>
        )}
      </div>

      {/* Live Web Search Status & Sources */}
      {(message.webSearchQuery ||
        message.webSearchSearching ||
        safeWebSources.length > 0 ||
        message.webSearchWarning) && (
        <div className="nuvra-chip-in overflow-hidden rounded-xl border border-zinc-200/80 bg-white/80 transition-colors dark:border-white/[0.08] dark:bg-white/[0.025]">
          {isStreaming &&
          (message.webSearchSearching ||
            (message.webSearchQuery &&
              message.webSearchResults === undefined &&
              !message.webSearchWarning)) ? (
            <div className="relative">
              <div className="flex items-center gap-2 px-3.5 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">
                <span className="relative flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                </span>
                <span className="nuvra-text-shimmer min-w-0 truncate font-medium">
                  {liveExpressionPhase === 'searching' && liveExpression
                    ? liveExpression.text
                    : 'searching the web'}{' '}
                  for &ldquo;{message.webSearchQuery || '…'}&rdquo;
                </span>
                {liveExpressionPhase === 'searching' && liveExpression && (
                  <span
                    key={liveExpression.face}
                    aria-hidden="true"
                    className="nuvra-status-swap shrink-0 whitespace-nowrap font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    {liveExpression.face}
                  </span>
                )}
              </div>
              <div className="h-[2px] w-full overflow-hidden bg-emerald-500/15 dark:bg-emerald-400/10">
                <div className="nuvra-scan-bar" />
              </div>
            </div>
          ) : safeWebSources.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setSourcesOpen((o) => !o)}
                aria-expanded={sourcesOpen}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:text-white"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-200 ${
                      sourcesOpen ? 'rotate-90 text-zinc-600 dark:text-zinc-200' : ''
                    }`}
                  />
                  <Globe className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">
                    Web Search · {safeWebSources.length} source
                    {safeWebSources.length === 1 ? '' : 's'}
                  </span>
                </span>
                {message.webSearchQuery && (
                  <span className="hidden sm:inline max-w-[240px] truncate text-[11px] font-normal text-zinc-400">
                    {message.webSearchQuery}
                  </span>
                )}
              </button>
              {sourcesOpen && (
                <div className="nuvra-accordion-in space-y-2 border-t border-zinc-200/75 bg-zinc-50/60 px-3.5 py-3 dark:border-white/[0.07] dark:bg-black/20">
                  {safeWebSources.map((src, idx) => (
                    <a
                      key={`${src.url}-${idx}`}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-lg border border-zinc-200/80 bg-white px-3 py-2 transition-[transform,border-color,background-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-emerald-500/60 hover:bg-emerald-50/30 hover:shadow-xs dark:border-white/[0.07] dark:bg-[#141619] dark:hover:border-emerald-500/50 dark:hover:bg-emerald-950/20"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          [{idx + 1}] {src.title}
                        </span>
                        <ExternalLink className="h-3 w-3 shrink-0 text-zinc-400" />
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
                        <span className="truncate font-mono text-emerald-700 dark:text-emerald-400">
                          {src.displayUrl || src.url}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getWebSearchSourceLabel(src.source)}</span>
                        {src.publishedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{src.publishedAt}</span>
                          </>
                        )}
                      </div>
                      {src.snippet && (
                        <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                          {src.snippet}
                        </p>
                      )}
                    </a>
                  ))}
                  {message.webSearchWarning && (
                    <p className="pt-0.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300/90">
                      {message.webSearchWarning}
                    </p>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-start gap-2 px-3.5 py-2 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
              <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span>
                {message.webSearchWarning || 'No matching web results found.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Reasoning Trace */}
      {combinedReasoning && (
        <div className="nuvra-chip-in overflow-hidden rounded-xl border border-zinc-200/80 bg-white/80 transition-colors dark:border-white/[0.08] dark:bg-white/[0.025]">
          <button
            type="button"
            onClick={() => setThinkingOpen((o) => !o)}
            aria-expanded={thinkingOpen}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium text-zinc-700 transition-colors hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:text-white"
          >
            <span className="flex min-w-0 items-center gap-2">
              <ChevronRight
                className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                  thinkingOpen ? 'rotate-90 text-zinc-600 dark:text-zinc-200' : ''
                }`}
              />
              <Brain
                className={`h-3.5 w-3.5 shrink-0 ${
                  isActivelyThinking
                    ? 'nuvra-brain-breathe text-emerald-600 dark:text-emerald-400'
                    : isResuming && !answerContent.trim()
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
                aria-hidden="true"
              />
              {isActivelyThinking && liveExpression ? (
                <span
                  key={`${liveExpression.text}|${liveExpression.face}`}
                  data-testid="thinking-live-status"
                  className="nuvra-status-swap inline-flex min-w-0 items-baseline gap-1.5"
                >
                  <span className="nuvra-text-shimmer truncate font-medium">
                    {liveExpression.text}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`shrink-0 whitespace-nowrap font-mono text-[11px] font-medium tracking-tight ${
                      effortLevel === 'max'
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {liveExpression.face}
                  </span>
                </span>
              ) : (
                <span>
                  {isResuming && !answerContent.trim()
                    ? 'Thinking paused · saved'
                    : 'Thought process'}
                </span>
              )}
            </span>
            <span className="shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-zinc-400">
              {reasoningWordCount} words
            </span>
          </button>
          {isActivelyThinking && !thinkingOpen && (
            <div className="h-[2px] w-full overflow-hidden bg-emerald-500/15 dark:bg-emerald-400/10">
              <div className="nuvra-scan-bar" />
            </div>
          )}
          {thinkingOpen && (
            <div className="nuvra-accordion-in max-h-96 overflow-y-auto border-t border-zinc-200/75 bg-zinc-50/70 px-3.5 py-3 text-xs leading-relaxed text-zinc-600 whitespace-pre-wrap [overflow-wrap:anywhere] dark:border-white/[0.07] dark:bg-black/20 dark:text-zinc-400">
              {combinedReasoning}
            </div>
          )}
        </div>
      )}

      {/* Markdown Response (including partial content preserved before stream error) */}
      {!message.isError && answerContent ? (
        <MarkdownRenderer
          content={answerContent}
          artifacts={artifacts}
          isStreaming={isStreaming}
          theme={theme}
          onOpenArtifact={onOpenArtifact}
          questionFormSubmitted={hasFollowingUserMessage}
          onSubmitQuestionAnswers={onSubmitQuestionAnswers}
        />
      ) : isWaitingForFirstToken && liveExpression ? (
        <div
          role="status"
          aria-live="off"
          data-testid="assistant-live-status"
          className="nuvra-chip-in inline-flex items-center gap-2.5 py-1 text-sm text-zinc-500 dark:text-zinc-400"
        >
          <span className="sr-only">Generating response</span>
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            <span className="nuvra-typing-dot nuvra-dot-delay-1 h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span className="nuvra-typing-dot nuvra-dot-delay-2 h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            <span className="nuvra-typing-dot nuvra-dot-delay-3 h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          </span>
          <span
            key={`${liveExpression.text}|${liveExpression.face}`}
            className="nuvra-status-swap inline-flex items-baseline gap-1.5"
          >
            <span className="nuvra-text-shimmer font-medium">
              {liveExpression.text}
            </span>
            <span
              aria-hidden="true"
              className={`shrink-0 whitespace-nowrap font-mono text-[13px] font-medium tracking-tight ${
                effortLevel === 'max'
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {liveExpression.face}
            </span>
          </span>
        </div>
      ) : null}

      {/* Live Auto-Reconnect / Chunk Continuation Banner */}
      {isResuming && (
        <div
          role="status"
          aria-live="polite"
          data-testid="stream-resume-banner"
          className="nuvra-chip-in overflow-hidden rounded-xl border border-amber-200/90 bg-amber-50/75 dark:border-amber-400/20 dark:bg-amber-950/30"
        >
          <div className="flex items-start gap-2 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <RefreshCw
              className="mt-[1px] h-3.5 w-3.5 shrink-0 animate-spin text-amber-700 dark:text-amber-300"
              aria-hidden="true"
            />
            <span className="nuvra-text-shimmer-amber min-w-0 font-medium leading-snug">
              {message.resumeStatus}
            </span>
            {liveExpressionPhase === 'resuming' && liveExpression && (
              <span
                data-testid="resume-status-face"
                aria-hidden="true"
                className="ml-auto shrink-0 whitespace-nowrap font-mono text-[11px] font-medium text-amber-800 dark:text-amber-300"
              >
                {liveExpression.face}
              </span>
            )}
          </div>
          <div className="h-[2px] w-full overflow-hidden bg-amber-500/15 dark:bg-amber-400/10">
            <div className="nuvra-scan-bar nuvra-scan-bar-amber" />
          </div>
        </div>
      )}

      {/* Error / Partial Timeout Banner with Recovery Controls */}
      {displayError && (
        <div
          role="alert"
          className="nuvra-chip-in rounded-xl border border-red-200 bg-red-50/75 px-4 py-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="font-medium [overflow-wrap:anywhere]">{displayError}</p>
              {hasTimeoutOrStreamError && (
                <p className="text-xs leading-relaxed text-red-700/90 dark:text-red-300/90">
                  {combinedReasoning.trim()
                    ? message.resumeAttempt && message.resumeAttempt > 0
                      ? `Auto-resume tried ${message.resumeAttempt} time${message.resumeAttempt === 1 ? '' : 's'} but the stream still timed out. All saved reasoning is preserved above.`
                      : 'The model spent too long thinking and hit the proxy timeout, but your partial reasoning is preserved above.'
                    : 'The AI provider took too long before completing the response. Try lowering Effort or disabling Thinking for faster replies.'}
                </p>
              )}
              {isLastAssistant && !isStreaming && (canContinueFromThought || onRetryFaster) && (
                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  {canContinueFromThought && (
                    <button
                      type="button"
                      onClick={onContinueFromThought}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" />
                      <span>Finish answer from thinking</span>
                    </button>
                  )}
                  {onRetryFaster && (
                    <button
                      type="button"
                      onClick={onRetryFaster}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-red-900/60 dark:bg-[#1A1D21] dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Zap className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <span>Retry faster</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Artifact Launcher Cards (only for non-previewable code blocks; previewable ones render inline above) */}
      {!isStreaming && artifacts.some((a) => !a.previewable) && (
        <div className="flex flex-wrap gap-2.5 pt-1">
          {artifacts
            .filter((a) => !a.previewable)
            .map((artifact) => (
              <button
                key={artifact.id}
                type="button"
                onClick={() => onOpenArtifact(artifact)}
                title={`Buka kode ${artifact.title} di panel samping`}
                className="flex items-center gap-3 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-2.5 text-left transition-[transform,border-color,background-color,box-shadow] duration-150 hover:-translate-y-0.5 hover:border-emerald-600/50 hover:bg-zinc-50 hover:shadow-xs active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-white/[0.08] dark:bg-[#1A1D21] dark:hover:border-emerald-500/50 dark:hover:bg-white/[0.05]"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 shrink-0">
                  <Code2 className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {artifact.title}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Buka pratinjau kode ·{' '}
                    <span className="font-mono uppercase">{artifact.language}</span>
                  </div>
                </div>
              </button>
            ))}
        </div>
      )}

      {/* Assistant Actions + Variant Navigator */}
      {!isStreaming && (answerContent || displayError || variantCount > 1) && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          {variantCount > 1 && (
            <div className="mr-1 flex items-center gap-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              <button
                type="button"
                disabled={activeVariantIdx <= 0}
                onClick={() => onSwitchVariant(message.id, activeVariantIdx - 1)}
                aria-label="Previous response version"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-zinc-200/70 disabled:opacity-35 dark:hover:bg-zinc-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-[11px] tabular-nums">
                {activeVariantIdx + 1}/{variantCount}
              </span>
              <button
                type="button"
                disabled={activeVariantIdx >= variantCount - 1}
                onClick={() => onSwitchVariant(message.id, activeVariantIdx + 1)}
                aria-label="Next response version"
                className="inline-flex h-6 w-6 items-center justify-center rounded-md hover:bg-zinc-200/70 disabled:opacity-35 dark:hover:bg-zinc-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {answerContent && (
            <>
              <button
                type="button"
                onClick={handleCopyClick}
                aria-label="Copy response"
                title="Salin jawaban ke clipboard"
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-zinc-100"
              >
                {copied ? (
                  <>
                    <Check className="nuvra-pop-in h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>

              <ExportMenu
                formats={exportFormats}
                direction="up"
                align="left"
                ariaLabel="Export this response as PDF, Word, Excel, or PowerPoint"
                getPayload={() => {
                  const primaryDoc =
                    artifacts.length === 1 &&
                    ['document', 'markdown', 'md', 'slides', 'slide', 'csv', 'flashcards'].includes(
                      artifacts[0].language
                    )
                      ? artifacts[0]
                      : null;
                  return {
                    title: primaryDoc ? primaryDoc.title : exportTitle,
                    subtitle: modelLabel
                      ? `Generated by ${modelLabel} · Nuvra Studio`
                      : 'Nuvra Studio',
                    markdown: primaryDoc ? primaryDoc.content : answerContent,
                    rawContent: primaryDoc ? primaryDoc.content : undefined,
                    rawLanguage: primaryDoc ? primaryDoc.language : undefined,
                  };
                }}
              />
            </>
          )}

          {isLastAssistant && (
            <button
              type="button"
              onClick={onRegenerate}
              aria-label="Regenerate response"
              title="Buat ulang variasi jawaban baru dari AI"
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-[background-color,color,transform] duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-white/[0.07] dark:hover:text-zinc-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}
    </article>
  );
};
