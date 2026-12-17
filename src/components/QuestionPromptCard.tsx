import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ListChecks,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  formatQuestionAnswersReply,
  hasAnyQuestionAnswer,
  parseQuestionPromptContent,
  type QuestionAnswersMap,
  type QuestionPromptItem,
} from '../utils/questionPrompt';

interface QuestionPromptCardProps {
  rawContent: string;
  isComplete?: boolean;
  isStreaming?: boolean;
  isSubmitted?: boolean;
  onSubmitAnswers?: (formattedReply: string) => void;
}

export const QuestionPromptCard: React.FC<QuestionPromptCardProps> = ({
  rawContent,
  isComplete = true,
  isStreaming = false,
  isSubmitted = false,
  onSubmitAnswers,
}) => {
  const form = useMemo(() => parseQuestionPromptContent(rawContent), [rawContent]);
  const [answers, setAnswers] = useState<QuestionAnswersMap>({});
  const [localSubmitted, setLocalSubmitted] = useState(false);

  const stillStreaming = isStreaming && !isComplete;
  const locked = Boolean(isSubmitted || localSubmitted || isStreaming || !onSubmitAnswers);

  if (stillStreaming || !form) {
    if (stillStreaming) {
      return (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-zinc-200/90 bg-white px-4 py-3.5 text-xs text-zinc-600 shadow-xs dark:border-white/[0.08] dark:bg-[#16181B] dark:text-zinc-300"
        >
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span className="font-medium">Menyiapkan pertanyaan interaktif…</span>
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-zinc-200/90 bg-zinc-50 px-4 py-3 text-xs text-zinc-600 dark:border-white/[0.08] dark:bg-[#16181B] dark:text-zinc-400">
        {rawContent}
      </div>
    );
  }

  const canSubmit = !locked && hasAnyQuestionAnswer(form, answers);
  const hasDraft = !locked && hasAnyQuestionAnswer(form, answers);

  const handleToggleSingle = (q: QuestionPromptItem, option: string) => {
    if (locked) return;
    setAnswers((prev) => {
      const current = prev[q.id] || { selected: [], customText: '' };
      const isSame = current.selected.length === 1 && current.selected[0] === option;
      return {
        ...prev,
        [q.id]: {
          selected: isSame ? [] : [option],
          customText: isSame ? current.customText : '',
        },
      };
    });
  };

  const handleToggleMulti = (q: QuestionPromptItem, option: string) => {
    if (locked) return;
    setAnswers((prev) => {
      const current = prev[q.id] || { selected: [], customText: '' };
      const exists = current.selected.includes(option);
      const nextSelected = exists
        ? current.selected.filter((item) => item !== option)
        : [...current.selected, option];
      return {
        ...prev,
        [q.id]: {
          ...current,
          selected: nextSelected,
        },
      };
    });
  };

  const handleCustomChange = (q: QuestionPromptItem, value: string) => {
    if (locked) return;
    setAnswers((prev) => {
      const current = prev[q.id] || { selected: [], customText: '' };
      return {
        ...prev,
        [q.id]: {
          // For single-choice questions, typing a custom answer clears preset radio selection
          selected: q.type === 'single' && value.trim() ? [] : current.selected,
          customText: value,
        },
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !onSubmitAnswers) return;
    const formatted = formatQuestionAnswersReply(form, answers);
    if (!formatted) return;
    setLocalSubmitted(true);
    onSubmitAnswers(formatted);
  };

  const answeredCount = form.questions.filter((q) => {
    const d = answers[q.id];
    return Boolean(d && (d.selected.length > 0 || d.customText.trim().length > 0));
  }).length;

  return (
    <form
      onSubmit={handleSubmit}
      className="min-w-0 max-w-full overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-xs dark:border-white/[0.09] dark:bg-[#16181B]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2.5 sm:gap-3 border-b border-zinc-200/80 bg-zinc-50/80 px-3 py-2.5 sm:px-4 sm:py-3 dark:border-white/[0.07] dark:bg-white/[0.025]">
        <div className="flex min-w-0 items-start gap-2 sm:gap-2.5">
          <div className="mt-0.5 flex h-6 w-6 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
            <ListChecks className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h4 className="text-[13px] sm:text-sm font-semibold leading-snug text-zinc-950 dark:text-zinc-50">
              {form.title}
            </h4>
            {form.description && (
              <p className="mt-0.5 text-[11px] sm:text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {form.description}
              </p>
            )}
          </div>
        </div>

        {(isSubmitted || localSubmitted) && (
          <span className="nuvra-pop-in inline-flex shrink-0 items-center gap-1 text-[11.5px] sm:text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Terkirim</span>
          </span>
        )}
      </div>

      {/* Questions List */}
      <div className="divide-y divide-zinc-200/75 dark:divide-white/[0.06]">
        {form.questions.map((q, qIdx) => {
          const draft = answers[q.id] || { selected: [], customText: '' };
          return (
            <fieldset key={q.id} disabled={locked} className="px-3 py-3 sm:px-4 sm:py-3.5">
              <legend className="mb-2 sm:mb-2.5 flex w-full items-baseline justify-between gap-2 text-xs sm:text-[13px] font-medium leading-snug text-zinc-900 dark:text-zinc-100">
                <span>
                  <span className="mr-1.5 font-mono text-[11px] sm:text-xs text-zinc-400 dark:text-zinc-500">
                    {qIdx + 1}.
                  </span>
                  {q.question}
                </span>
                {q.type === 'multi' && (
                  <span className="shrink-0 text-[10.5px] sm:text-[11px] font-normal text-zinc-400 dark:text-zinc-500">
                    Bisa pilih &gt;1
                  </span>
                )}
              </legend>

              {q.type !== 'text' && q.options.length > 0 && (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {q.options.map((opt) => {
                    const isSelected = draft.selected.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={locked}
                        aria-pressed={isSelected}
                        onClick={() =>
                          q.type === 'multi'
                            ? handleToggleMulti(q, opt)
                            : handleToggleSingle(q, opt)
                        }
                        className={`group flex min-h-[36px] sm:min-h-[40px] w-full items-center gap-2 sm:gap-2.5 rounded-lg border px-2.5 py-1.5 sm:px-3 sm:py-2 text-left text-xs sm:text-[13px] leading-snug transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:cursor-default disabled:active:scale-100 ${
                          isSelected
                            ? 'border-emerald-600/60 bg-emerald-50/75 font-medium text-emerald-950 dark:border-emerald-500/50 dark:bg-emerald-500/12 dark:text-emerald-100'
                            : 'border-zinc-200/90 bg-zinc-50/50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100/70 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-zinc-300 dark:hover:border-white/[0.16] dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 shrink-0 items-center justify-center border transition-colors ${
                            q.type === 'single' ? 'rounded-full' : 'rounded-[4px]'
                          } ${
                            isSelected
                              ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                              : 'border-zinc-300 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                          }`}
                        >
                          {isSelected &&
                            (q.type === 'single' ? (
                              <span className="nuvra-pop-in h-1.5 w-1.5 rounded-full bg-white" />
                            ) : (
                              <Check className="nuvra-pop-in h-3 w-3 stroke-[2.5]" />
                            ))}
                        </span>
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {(q.type === 'text' || q.allowCustom) && (
                <div className={q.type !== 'text' && q.options.length > 0 ? 'mt-2' : ''}>
                  <input
                    type="text"
                    disabled={locked}
                    value={draft.customText}
                    onChange={(e) => handleCustomChange(q, e.target.value)}
                    placeholder={
                      q.placeholder ||
                      (q.type === 'text' ? 'Tulis jawabanmu di sini…' : 'Atau tulis jawaban lain…')
                    }
                    aria-label={q.question}
                    className="min-h-[36px] sm:min-h-[40px] w-full rounded-lg border border-zinc-200/90 bg-white px-3 py-1.5 sm:py-2 text-xs sm:text-[13px] text-zinc-900 placeholder:text-zinc-400 focus-visible:border-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/25 disabled:bg-zinc-50 disabled:text-zinc-500 dark:border-white/[0.09] dark:bg-zinc-900/70 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:disabled:bg-zinc-900/40"
                  />
                </div>
              )}
            </fieldset>
          );
        })}
      </div>

      {/* Footer Submit Bar */}
      {!isSubmitted && !localSubmitted && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 bg-zinc-50/60 px-3 py-2 sm:px-4 sm:py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
          <span
            className={`text-[11.5px] sm:text-xs tabular-nums ${
              answeredCount === form.questions.length && form.questions.length > 0
                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            {answeredCount}/{form.questions.length} terjawab
            {answeredCount === form.questions.length && form.questions.length > 0
              ? ' · Siap dikirim'
              : ''}
          </span>

          <div className="flex items-center gap-2">
            {hasDraft && (
              <button
                type="button"
                onClick={() => setAnswers({})}
                className="inline-flex min-h-[34px] sm:min-h-[38px] items-center gap-1.5 rounded-lg border border-zinc-200/90 bg-white px-2.5 sm:px-3 py-1.5 text-[11.5px] sm:text-xs font-medium text-zinc-600 transition-[background-color,color,transform] duration-150 hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:bg-white/[0.07]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex min-h-[34px] sm:min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 sm:px-3.5 py-1.5 text-[11.5px] sm:text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-emerald-700 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{form.submitLabel || 'Kirim Jawaban'}</span>
            </button>
          </div>
        </div>
      )}
    </form>
  );
};
