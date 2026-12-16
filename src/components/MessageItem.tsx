import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  FileText,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { NVIDIA_MODELS } from '../data/models';
import type { ArtifactItem, ChatMessage, NvidiaModel } from '../types/chat';
import { extractArtifacts, parseThinkTags } from '../utils/messageParser';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MessageItemProps {
  message: ChatMessage;
  models?: NvidiaModel[];
  isStreaming: boolean;
  isLastAssistant: boolean;
  onCopy: (text: string) => void;
  onRegenerate: () => void;
  onSwitchVariant: (messageId: string, nextIndex: number) => void;
  onEditUserMessage: (messageId: string, newText: string) => void;
  onOpenArtifact: (artifact: ArtifactItem) => void;
}

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  models = NVIDIA_MODELS,
  isStreaming,
  isLastAssistant,
  onCopy,
  onRegenerate,
  onSwitchVariant,
  onEditUserMessage,
  onOpenArtifact,
}) => {
  const [copied, setCopied] = useState(false);
  const [thinkingOpen, setThinkingOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(message.content);

  const parsedThink = useMemo(() => parseThinkTags(message.content), [message.content]);
  const combinedReasoning = message.reasoning || parsedThink.reasoning;
  const answerContent = parsedThink.answer;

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

  const variantCount = message.variants?.length || 0;
  const activeVariantIdx = message.activeVariantIndex ?? 0;

  const handleCopyClick = () => {
    onCopy(answerContent || message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (message.role === 'user') {
    return (
      <div className="group flex justify-end">
        <div className="max-w-[85%] sm:max-w-[78%]">
          {isEditing ? (
            <div className="rounded-2xl border border-zinc-300 bg-white p-3 dark:border-zinc-700 dark:bg-[#1D2024]">
              <textarea
                rows={3}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                aria-label="Edit message"
                className="w-full min-w-[260px] resize-y bg-transparent text-[15px] leading-relaxed text-zinc-900 focus:outline-none dark:text-zinc-100"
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
            <div className="space-y-1.5">
              <div className="rounded-2xl bg-[#EEF0F3] px-4 py-3 text-[15px] leading-relaxed text-zinc-900 dark:bg-[#1E2126] dark:text-zinc-100">
                {message.attachments && message.attachments.length > 0 && (
                  <div className="mb-2.5 flex flex-wrap gap-2">
                    {message.attachments.map((att) =>
                      att.kind === 'image' && att.dataUrl ? (
                        <img
                          key={att.id}
                          src={att.dataUrl}
                          alt={att.name}
                          className="h-20 w-20 rounded-lg border border-zinc-200 object-cover dark:border-zinc-700"
                        />
                      ) : (
                        <span
                          key={att.id}
                          className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>{att.name}</span>
                        </span>
                      )
                    )}
                  </div>
                )}
                {message.content && (
                  <p className="whitespace-pre-wrap break-words">{message.content}</p>
                )}
              </div>
              <div className="flex justify-end opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                <button
                  type="button"
                  onClick={() => {
                    setEditDraft(message.content);
                    setIsEditing(true);
                  }}
                  aria-label="Edit prompt"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
    <article className="group space-y-3">
      {/* Assistant header label */}
      <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="font-serif text-sm font-medium text-zinc-900 dark:text-zinc-100">
          Nuvra
        </span>
        {modelLabel && (
          <>
            <span aria-hidden="true">·</span>
            <span>{modelLabel}</span>
          </>
        )}
        {typeof message.durationMs === 'number' && !isStreaming && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {(message.durationMs / 1000).toFixed(1)}s
            </span>
          </>
        )}
      </div>

      {/* Collapsible Reasoning Trace */}
      {combinedReasoning && (
        <div className="rounded-xl border border-zinc-200/90 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/50">
          <button
            type="button"
            onClick={() => setThinkingOpen((o) => !o)}
            aria-expanded={thinkingOpen}
            className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-zinc-700 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:text-white"
          >
            <span className="flex items-center gap-2">
              {thinkingOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span>
                {parsedThink.isThinking && isStreaming
                  ? 'Thinking…'
                  : 'Thought process'}
              </span>
            </span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              {combinedReasoning.split(/\s+/).length} words
            </span>
          </button>
          {thinkingOpen && (
            <div className="border-t border-zinc-200/80 px-3.5 py-3 text-xs leading-relaxed text-zinc-600 whitespace-pre-wrap dark:border-zinc-800 dark:text-zinc-400">
              {combinedReasoning}
            </div>
          )}
        </div>
      )}

      {/* Error State or Markdown Response */}
      {message.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {message.content}
        </div>
      ) : answerContent ? (
        <MarkdownRenderer
          content={answerContent}
          artifacts={artifacts}
          onOpenArtifact={onOpenArtifact}
        />
      ) : isStreaming ? (
        <div className="py-1 text-sm text-zinc-500 dark:text-zinc-400">
          Generating response…
        </div>
      ) : null}

      {/* Artifact Launcher Cards */}
      {artifacts.length > 0 && !isStreaming && (
        <div className="flex flex-wrap gap-2.5 pt-1">
          {artifacts.map((artifact) => (
            <button
              key={artifact.id}
              type="button"
              onClick={() => onOpenArtifact(artifact)}
              className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-emerald-600/50 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-zinc-800 dark:bg-[#1D2024] dark:hover:border-emerald-500/50 dark:hover:bg-zinc-800/80"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 shrink-0">
                <Code2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  {artifact.title}
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {artifact.previewable ? 'Click to preview' : 'Open code artifact'} ·{' '}
                  <span className="font-mono uppercase">{artifact.language}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Assistant Actions + Variant Navigator */}
      {!isStreaming && answerContent && (
        <div className="flex items-center gap-1 pt-0.5">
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

          <button
            type="button"
            onClick={handleCopyClick}
            aria-label="Copy response"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>

          {isLastAssistant && (
            <button
              type="button"
              onClick={onRegenerate}
              aria-label="Regenerate response"
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
