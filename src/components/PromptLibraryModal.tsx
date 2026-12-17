import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { PROMPT_TEMPLATES } from '../data/models';
import type { PromptTemplate } from '../types/chat';
import { generateId } from '../utils/chatStorage';

interface PromptLibraryModalProps {
  isOpen: boolean;
  customPrompts: PromptTemplate[];
  onSaveCustomPrompts: (prompts: PromptTemplate[]) => void;
  onUseTemplate: (template: PromptTemplate) => void;
  onClose: () => void;
}

export const PromptLibraryModal: React.FC<PromptLibraryModalProps> = ({
  isOpen,
  customPrompts,
  onSaveCustomPrompts,
  onUseTemplate,
  onClose,
}) => {
  const [category, setCategory] = useState<'All' | PromptTemplate['category']>('All');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newSystem, setNewSystem] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const allTemplates = useMemo(
    () => [...customPrompts, ...PROMPT_TEMPLATES],
    [customPrompts]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTemplates.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q)
      );
    });
  }, [allTemplates, category, query]);

  if (!isOpen) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newPrompt.trim()) {
      setFormError('Title and prompt template text are required.');
      return;
    }

    const created: PromptTemplate = {
      id: generateId('tpl'),
      title: newTitle.trim(),
      category: 'Custom',
      description: newDesc.trim() || 'Custom saved prompt template',
      prompt: newPrompt.trim(),
      systemPrompt: newSystem.trim() || undefined,
      isCustom: true,
    };

    onSaveCustomPrompts([created, ...customPrompts]);
    setNewTitle('');
    setNewDesc('');
    setNewPrompt('');
    setNewSystem('');
    setFormError('');
    setCreating(false);
  };

  const handleDeleteCustom = (id: string) => {
    onSaveCustomPrompts(customPrompts.filter((p) => p.id !== id));
  };

  return (
    <div
      className="nuvra-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-library-title"
    >
      <div className="nuvra-modal-in flex max-h-[94dvh] sm:max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#17191C]">
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-zinc-300/80 dark:bg-zinc-700/80 sm:hidden"
        />
        {/* Header */}
        <div className="shrink-0 border-b border-zinc-200 px-4 py-3 sm:px-6 sm:py-4 dark:border-zinc-800">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <h2
                id="prompt-library-title"
                className="text-[15px] sm:text-base font-semibold text-zinc-950 dark:text-zinc-50"
              >
                Template Prompt Siap Pakai
              </h2>
              <p className="mt-0.5 line-clamp-2 sm:line-clamp-none text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
                Pilih contoh perintah siap pakai agar AI langsung paham tugasmu tanpa perlu ngetik dari nol.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreating((c) => !c);
                  setFormError('');
                }}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{creating ? 'Back to library' : 'New prompt'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close prompt library"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreating((c) => !c);
              setFormError('');
            }}
            className="mt-2.5 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 active:scale-[0.99] sm:hidden"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creating ? 'Kembali ke daftar template' : 'Buat template prompt baru'}</span>
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {creating ? (
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label
                  htmlFor="tpl-title"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Prompt title
                </label>
                <input
                  id="tpl-title"
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. SQL Query Optimizer"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="tpl-desc"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Short description
                </label>
                <input
                  id="tpl-desc"
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional summary of what this prompt does"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="tpl-prompt"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Starter prompt text
                </label>
                <textarea
                  id="tpl-prompt"
                  rows={4}
                  value={newPrompt}
                  onChange={(e) => setNewPrompt(e.target.value)}
                  placeholder="Paste the starter prompt text that will fill the composer..."
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="tpl-system"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Custom system instruction (optional)
                </label>
                <textarea
                  id="tpl-system"
                  rows={2}
                  value={newSystem}
                  onChange={(e) => setNewSystem(e.target.value)}
                  placeholder="Optional role instruction applied to the chat"
                  className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                >
                  Save Prompt
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              {/* Filter bar */}
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-lg bg-zinc-100 p-1 sm:overflow-visible dark:bg-zinc-800/80">
                  {(['All', 'Coding', 'Architecture', 'Writing', 'Custom'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`min-h-[30px] sm:min-h-0 rounded-md px-2.5 py-1 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                          category === cat
                            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-900 dark:text-white'
                            : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white'
                        }`}
                      >
                        {cat}
                      </button>
                    )
                  )}
                </div>

                <div className="relative sm:w-52">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter templates"
                    aria-label="Filter prompt templates"
                    className="min-h-[36px] sm:min-h-0 w-full rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-3 text-[13px] sm:text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-8 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400">
                  No prompt templates match your filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {filtered.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-zinc-50/50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/40"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            {tpl.title}
                          </h3>
                          <span className="text-[11px] text-zinc-400 shrink-0">
                            {tpl.category}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                          {tpl.description}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                        <button
                          type="button"
                          onClick={() => {
                            onUseTemplate(tpl);
                            onClose();
                          }}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                        >
                          Use prompt &rarr;
                        </button>
                        {tpl.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCustom(tpl.id)}
                            aria-label={`Delete '${tpl.title}'`}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-red-600 dark:hover:bg-zinc-800 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
