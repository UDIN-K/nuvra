import React, { useState } from 'react';
import { Check, Copy, PanelRightOpen } from 'lucide-react';
import type { ArtifactItem } from '../types/chat';
import { parseMarkdownBlocks } from '../utils/messageParser';

interface MarkdownRendererProps {
  content: string;
  artifacts?: ArtifactItem[];
  onOpenArtifact?: (artifact: ArtifactItem) => void;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  artifacts = [],
  onOpenArtifact,
}) => {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-3.5 text-[15px] leading-[1.7] text-zinc-800 dark:text-zinc-200">
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'text-xl font-semibold tracking-tight mt-5 mb-2'
              : block.level === 2
              ? 'text-lg font-semibold tracking-tight mt-4 mb-1.5'
              : 'text-base font-semibold mt-3 mb-1';
          return (
            <div key={idx} className={`${sizeClass} text-zinc-950 dark:text-zinc-50`}>
              {renderInline(block.text)}
            </div>
          );
        }

        if (block.type === 'paragraph') {
          return (
            <p key={idx} className="whitespace-pre-wrap break-words">
              {renderInline(block.text)}
            </p>
          );
        }

        if (block.type === 'blockquote') {
          return (
            <blockquote
              key={idx}
              className="rounded-xl border border-zinc-200/90 bg-zinc-100/70 px-4 py-3 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300"
            >
              {renderInline(block.text)}
            </blockquote>
          );
        }

        if (block.type === 'hr') {
          return (
            <hr
              key={idx}
              className="my-4 border-zinc-200 dark:border-zinc-800"
            />
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={idx} className="list-disc space-y-1.5 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="break-words">
                  {renderInline(item)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={idx} className="list-decimal space-y-1.5 pl-5">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="break-words">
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
              className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800"
            >
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-zinc-100/80 dark:bg-zinc-900/80">
                  <tr>
                    {block.headers.map((head, hIdx) => (
                      <th
                        key={hIdx}
                        className="border-b border-zinc-200 px-3.5 py-2.5 font-semibold text-zinc-900 dark:border-zinc-800 dark:text-zinc-100"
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
                        <td key={cIdx} className="px-3.5 py-2.5 text-zinc-700 dark:text-zinc-300">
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
          const matchingArtifact = artifacts.find(
            (a) => a.content.trim() === block.code.trim()
          );
          return (
            <CodeBlock
              key={idx}
              language={block.language}
              code={block.code}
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

interface CodeBlockProps {
  language: string;
  code: string;
  artifact?: ArtifactItem;
  onOpenArtifact?: (artifact: ArtifactItem) => void;
}

const CodeBlock: React.FC<CodeBlockProps> = ({
  language,
  code,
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
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 text-zinc-100 dark:border-zinc-800">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3.5 py-2 text-xs text-zinc-400">
        <span className="font-mono lowercase">{language || 'text'}</span>
        <div className="flex items-center gap-2">
          {artifact && onOpenArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact(artifact)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-emerald-400 transition-colors hover:bg-zinc-800 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap shrink-0"
            >
              <PanelRightOpen className="h-3.5 w-3.5" />
              <span>{artifact.previewable ? 'Preview' : 'Open artifact'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${language || 'code'} snippet`}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 whitespace-nowrap shrink-0"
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
      <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed text-zinc-100">
        <code>{code}</code>
      </pre>
    </div>
  );
};

function renderInline(text: string): React.ReactNode[] {
  // Tokenize inline markdown: `code`, **bold**, *italic*, [label](url)
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded-md bg-zinc-200/75 px-1.5 py-0.5 font-mono text-[13px] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-zinc-950 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2].trim();
      const safeHref = /^https?:\/\//i.test(href) ? href : '#';
      return (
        <a
          key={idx}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-emerald-700 underline decoration-emerald-700/40 underline-offset-2 hover:decoration-emerald-700 dark:text-emerald-400 dark:decoration-emerald-400/40"
        >
          {label}
        </a>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}
