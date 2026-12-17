import React, { useEffect, useMemo, useState } from 'react';
import {
  Braces,
  Check,
  Code2,
  Copy,
  Eye,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Maximize2,
  PanelRightOpen,
  Presentation,
  RotateCw,
} from 'lucide-react';
import type { ArtifactItem } from '../types/chat';
import {
  normalizeArtifactLanguage,
  parseMarkdownBlocks,
  tokenizeInlineMarkdown,
  VISUAL_PREVIEW_LANGUAGES,
} from '../utils/messageParser';
import { ArtifactPreviewFrame } from './ArtifactPreviewFrame';
import { HighlightedCode } from './HighlightedCode';
import { MathFormula } from './MathFormula';
import { QuestionPromptCard } from './QuestionPromptCard';

interface MarkdownRendererProps {
  content: string;
  artifacts?: ArtifactItem[];
  onOpenArtifact?: (artifact: ArtifactItem) => void;
  onSubmitQuestionAnswers?: (formattedReply: string) => void;
  questionFormSubmitted?: boolean;
  isStreaming?: boolean;
  theme?: 'light' | 'dark';
  /** Prevents nested inline artifact frames when rendering a document/markdown artifact preview. */
  disableInlineArtifacts?: boolean;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  artifacts = [],
  onOpenArtifact,
  onSubmitQuestionAnswers,
  questionFormSubmitted = false,
  isStreaming = false,
  theme = 'light',
  disableInlineArtifacts = false,
}) => {
  const blocks = useMemo(() => parseMarkdownBlocks(content), [content]);

  return (
    <div className="min-w-0 w-full space-y-3 sm:space-y-3.5 text-[13.5px] sm:text-[15px] leading-[1.6] sm:leading-[1.7] text-zinc-800 dark:text-zinc-200">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'text-[17px] sm:text-xl font-semibold tracking-tight mt-4 sm:mt-5 mb-1.5 sm:mb-2'
              : block.level === 2
              ? 'text-[15.5px] sm:text-lg font-semibold tracking-tight mt-3.5 sm:mt-4 mb-1 sm:mb-1.5'
              : 'text-sm sm:text-base font-semibold mt-2.5 sm:mt-3 mb-1';
          return (
            <div key={idx} className={`${sizeClass} [overflow-wrap:anywhere] break-words text-zinc-950 dark:text-zinc-50`}>
              {renderInline(block.text)}
            </div>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={idx} className="whitespace-pre-wrap [overflow-wrap:anywhere] break-words">
              {renderInline(block.text)}
            </p>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              className="rounded-xl border border-zinc-200/80 bg-zinc-100/60 px-3 py-2 sm:px-4 sm:py-3 text-[13px] sm:text-sm leading-relaxed [overflow-wrap:anywhere] break-words text-zinc-700 dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-zinc-300"
            >
              {renderInline(block.text)}
            </blockquote>
          );
        }

        if (block.type === 'math') {
          return <MathFormula key={idx} tex={block.content} displayMode />;
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={idx}
              className="my-3.5 sm:my-4 border-zinc-200 dark:border-zinc-800"
            />
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1 sm:space-y-1.5 pl-4 sm:pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="[overflow-wrap:anywhere] break-words">
                  {renderInline(item)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal space-y-1 sm:space-y-1.5 pl-4 sm:pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="[overflow-wrap:anywhere] break-words">
                  {renderInline(item)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'table') {
          return (
            <div
              key={idx}
              className="max-w-full overflow-x-auto rounded-xl border border-zinc-200/85 bg-white/60 dark:border-white/[0.08] dark:bg-white/[0.015]"
            >
              <table className="w-full border-collapse text-left text-xs sm:text-sm tabular-nums">
                <thead className="bg-zinc-100/75 dark:bg-white/[0.04]">
                  <tr>
                    {block.headers.map((head, hIdx) => (
                      <th
                        key={hIdx}
                        className="border-b border-zinc-200 px-2.5 py-2 sm:px-3.5 sm:py-2.5 font-semibold text-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
                      >
                        {renderInline(head)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40"
                    >
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-zinc-700 dark:text-zinc-300">
                          {renderInline(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        if (block.type === 'code') {
          const normalizedLang = normalizeArtifactLanguage(block.language, block.code);
          if (!disableInlineArtifacts && normalizedLang === 'questions') {
            return (
              <QuestionPromptCard
                key={idx}
                rawContent={block.code}
                isComplete={block.isComplete !== false}
                isStreaming={isStreaming}
                isSubmitted={questionFormSubmitted}
                onSubmitAnswers={onSubmitQuestionAnswers}
              />
            );
          }

          const matchingArtifact = disableInlineArtifacts
            ? undefined
            : artifacts.find((a) => a.blockIndex === idx) ||
              artifacts.find((a) => a.content.trim() === block.code.trim());

          if (!disableInlineArtifacts && matchingArtifact?.previewable) {
            return (
              <InlineArtifactCard
                key={matchingArtifact.id}
                artifact={matchingArtifact}
                isStreaming={isStreaming}
                theme={theme}
                onOpenArtifact={onOpenArtifact}
              />
            );
          }

          return (
            <CodeBlock
              key={idx}
              language={block.language}
              code={block.code}
              isStreaming={isStreaming && block.isComplete === false}
              artifact={matchingArtifact}
              onOpenArtifact={onOpenArtifact}
            />
          );
        }

        return null;
      })}
    </div>
  );
};

function getArtifactIcon(lang: string): React.FC<{ className?: string }> {
  if (lang === 'html' || lang === 'htm') return Globe;
  if (lang === 'svg') return ImageIcon;
  if (lang === 'mermaid') return GitBranch;
  if (lang === 'slides' || lang === 'slide') return Presentation;
  if (lang === 'flashcards') return Layers;
  if (lang === 'csv') return FileSpreadsheet;
  if (lang === 'json') return Braces;
  if (lang === 'document' || lang === 'markdown' || lang === 'md') return FileText;
  return Code2;
}

interface InlineArtifactCardProps {
  artifact: ArtifactItem;
  isStreaming: boolean;
  theme: 'light' | 'dark';
  onOpenArtifact?: (artifact: ArtifactItem) => void;
}

const InlineArtifactCard: React.FC<InlineArtifactCardProps> = ({
  artifact,
  isStreaming,
  theme,
  onOpenArtifact,
}) => {
  const isVisual = VISUAL_PREVIEW_LANGUAGES.has(artifact.language);
  const stillStreamingThisBlock = isStreaming && artifact.isComplete === false;
  const isTruncated = !isStreaming && artifact.isComplete === false;

  const [tab, setTab] = useState<'preview' | 'code'>(
    stillStreamingThisBlock ? 'code' : 'preview'
  );
  const [userToggled, setUserToggled] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Flip automatically from Code -> Preview once a streaming fence completes (unless user clicked manually)
  useEffect(() => {
    if (userToggled) return;
    setTab(stillStreamingThisBlock ? 'code' : 'preview');
  }, [stillStreamingThisBlock, userToggled]);

  const Icon = getArtifactIcon(artifact.language);
  const lineCount = artifact.content ? artifact.content.split('\n').length : 0;
  const hasBundled = Boolean(artifact.extraCss?.length || artifact.extraJs?.length);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-[#16181B]">
      {/* Artifact Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50/90 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/80">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
            <Icon className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {artifact.title}
              </span>
              <span className="shrink-0 font-mono text-[10px] uppercase text-zinc-500 dark:text-zinc-400">
                {artifact.language}
                {hasBundled ? ' +CSS/JS' : ''}
              </span>
              {stillStreamingThisBlock && (
                <span className="shrink-0 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                  Generating…
                </span>
              )}
              {isTruncated && (
                <span className="shrink-0 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                  Truncated
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <div className="flex items-center rounded-lg bg-zinc-200/75 p-0.5 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => {
                setUserToggled(true);
                setTab('preview');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                tab === 'preview'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>Preview</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUserToggled(true);
                setTab('code');
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                tab === 'code'
                  ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-white'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>Code</span>
            </button>
          </div>

          {tab === 'preview' && isVisual && (
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              aria-label="Reload preview"
              title="Reload preview"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            >
              <RotateCw className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${artifact.language} code`}
            title="Copy code"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
          </button>

          {onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact(artifact)}
              aria-label={`Expand ${artifact.title}`}
              title="Open in side panel"
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-emerald-700 transition-colors hover:bg-emerald-600/10 dark:text-emerald-400 dark:hover:bg-emerald-500/15 whitespace-nowrap"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Expand</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {tab === 'preview' ? (
        <ArtifactPreviewFrame
          artifact={artifact}
          mode="inline"
          theme={theme}
          reloadKey={reloadKey}
          renderMarkdown={(md) => (
            <MarkdownRenderer content={md} disableInlineArtifacts theme={theme} />
          )}
        />
      ) : (
        <div className="bg-zinc-950">
          <pre className="max-h-[380px] overflow-auto p-3.5 font-mono text-[13px] leading-relaxed text-zinc-100">
            <HighlightedCode
              code={artifact.content}
              language={artifact.language}
              isStreaming={stillStreamingThisBlock}
            />
          </pre>
          <div className="flex items-center justify-between border-t border-zinc-800/80 px-3.5 py-1 text-[10px] font-mono text-zinc-500">
            <span>{lineCount} lines</span>
            {stillStreamingThisBlock && <span>Preview will open automatically when finished</span>}
          </div>
        </div>
      )}
    </div>
  );
};

interface CodeBlockProps {
  language: string;
  code: string;
  isStreaming?: boolean;
  artifact?: ArtifactItem;
  onOpenArtifact?: (artifact: ArtifactItem) => void;
}

const CodeBlock: React.FC<CodeBlockProps> = ({
  language,
  code,
  isStreaming = false,
  artifact,
  onOpenArtifact,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-zinc-200/90 bg-[#111317] text-zinc-100 shadow-[0_2px_8px_-4px_rgba(0,0,0,0.12)] dark:border-white/[0.08] dark:shadow-none">
      <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#171A20] px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs text-zinc-400">
        <span className="font-mono lowercase">{language || 'text'}</span>
        <div className="flex items-center gap-2">
          {artifact && onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact(artifact)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] sm:text-xs font-medium text-emerald-400 transition-colors hover:bg-zinc-800 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap shrink-0"
            >
              <PanelRightOpen className="h-3.5 w-3.5" />
              <span>{artifact.previewable ? 'Preview' : 'Open artifact'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${language || 'code'} snippet`}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] sm:text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-3 sm:p-3.5 font-mono text-[12px] sm:text-[13px] leading-relaxed text-zinc-100">
        <HighlightedCode code={code} language={language} isStreaming={isStreaming} />
      </pre>
    </div>
  );
};

function renderInline(text: string): React.ReactNode[] {
  const tokens = tokenizeInlineMarkdown(text);

  return tokens.map((tok, idx) => {
    if (tok.type === 'code') {
      return (
        <code
          key={idx}
          className="[overflow-wrap:anywhere] break-words rounded-[5px] border border-zinc-200/75 bg-zinc-100/90 px-1.5 py-[1px] font-mono text-[0.85em] text-zinc-900 dark:border-white/[0.08] dark:bg-white/[0.07] dark:text-zinc-100"
        >
          {tok.text}
        </code>
      );
    }

    if (tok.type === 'math') {
      return <MathFormula key={idx} tex={tok.text} displayMode={tok.display} />;
    }

    if (tok.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-zinc-950 dark:text-white">
          {tok.text}
        </strong>
      );
    }

    if (tok.type === 'strike') {
      return (
        <del key={idx} className="text-zinc-500 line-through dark:text-zinc-400">
          {tok.text}
        </del>
      );
    }

    if (tok.type === 'italic') {
      return (
        <em key={idx} className="italic">
          {tok.text}
        </em>
      );
    }

    if (tok.type === 'link') {
      const safeHref = /^https?:\/\//i.test(tok.href) ? tok.href : '#';
      return (
        <a
          key={idx}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="[overflow-wrap:anywhere] break-words font-medium text-emerald-700 underline decoration-emerald-700/40 underline-offset-2 hover:decoration-emerald-700 dark:text-emerald-400 dark:decoration-emerald-400/40"
        >
          {tok.label}
        </a>
      );
    }

    return <React.Fragment key={idx}>{tok.text}</React.Fragment>;
  });
}
