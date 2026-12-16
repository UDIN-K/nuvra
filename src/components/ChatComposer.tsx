import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Blocks,
  Brain,
  Check,
  ChevronDown,
  Cpu,
  Feather,
  FileText,
  Gauge,
  Loader2,
  Paperclip,
  RefreshCw,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { AI_MODES, EFFORT_LEVELS, RESPONSE_STYLES } from '../data/models';
import type {
  AiModeId,
  AttachmentFile,
  EffortLevel,
  HermesSkill,
  NvidiaModel,
  ResponseStyleId,
} from '../types/chat';
import { generateId } from '../utils/chatStorage';
import {
  isSupportedDocumentFile,
  MAX_TEXT_FILE_BYTES,
} from '../utils/documentHelpers';
import { extractDocumentAttachment } from '../utils/documentParser';

interface ChatComposerProps {
  modelId: string;
  models: NvidiaModel[];
  styleId: ResponseStyleId;
  aiMode: AiModeId;
  effortLevel: EffortLevel;
  extendedThinking: boolean;
  installedSkills: HermesSkill[];
  activeSkillIds: string[];
  systemPrompt: string;
  temperature: number;
  maxTokens: number;
  isGenerating: boolean;
  isRefreshingModels?: boolean;
  centered?: boolean;
  prefillPrompt?: string;
  onConsumedPrefill?: () => void;
  onChangeModel: (modelId: string) => void;
  onChangeStyle: (styleId: ResponseStyleId) => void;
  onChangeAiMode: (mode: AiModeId) => void;
  onChangeEffortLevel: (effort: EffortLevel) => void;
  onToggleThinking: () => void;
  onToggleActiveSkill: (skillId: string) => void;
  onClearActiveSkills: () => void;
  onOpenSkillLibrary: () => void;
  onRefreshModels?: () => void;
  onChangeParams: (params: {
    systemPrompt: string;
    temperature: number;
    maxTokens: number;
  }) => void;
  onSend: (text: string, attachments: AttachmentFile[]) => void;
  onStop: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  modelId,
  models,
  styleId,
  aiMode,
  effortLevel,
  extendedThinking,
  installedSkills,
  activeSkillIds,
  systemPrompt,
  temperature,
  maxTokens,
  isGenerating,
  isRefreshingModels = false,
  centered = false,
  prefillPrompt,
  onConsumedPrefill,
  onChangeModel,
  onChangeStyle,
  onChangeAiMode,
  onChangeEffortLevel,
  onToggleThinking,
  onToggleActiveSkill,
  onClearActiveSkills,
  onOpenSkillLibrary,
  onRefreshModels,
  onChangeParams,
  onSend,
  onStop,
}) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [openMenu, setOpenMenu] = useState<
    'none' | 'model' | 'style' | 'mode' | 'effort' | 'params' | 'skills'
  >('none');
  const [modelSearch, setModelSearch] = useState('');
  const [skillSearch, setSkillSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefillPrompt) {
      setText(prefillPrompt);
      onConsumedPrefill?.();
      textareaRef.current?.focus();
    }
  }, [prefillPrompt, onConsumedPrefill]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  useEffect(() => {
    if (openMenu === 'none') return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu('none');
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openMenu]);

  const processFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setIsReadingFiles(true);
    setFileError(null);
    const loaded: AttachmentFile[] = [];
    const errors: string[] = [];

    try {
      for (const file of files.slice(0, 4)) {
        const docFormat = isSupportedDocumentFile(file.name, file.type);
        if (docFormat) {
          try {
            const extracted = await extractDocumentAttachment(file);
            loaded.push({
              id: generateId('att'),
              name: file.name,
              size: file.size,
              mimeType: file.type || `application/${docFormat}`,
              kind: 'document',
              content: extracted.content,
              meta: extracted.meta,
            });
          } catch (err) {
            errors.push(
              err instanceof Error ? err.message : `Could not read ${file.name}.`
            );
          }
          continue;
        }

        if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
          if (file.size > MAX_RAW_IMAGE_BYTES) {
            errors.push(`${file.name} exceeds the 4 MB image limit.`);
            continue;
          }
          try {
            const prepared = await compressImageToDataUrl(file);
            loaded.push({
              id: generateId('att'),
              name: file.name,
              size: prepared.byteSize,
              mimeType: prepared.mimeType,
              kind: 'image',
              content: `[Image attached: ${file.name}]`,
              dataUrl: prepared.dataUrl,
              meta: prepared.meta,
            });
          } catch (err) {
            errors.push(
              err instanceof Error ? err.message : `Could not process ${file.name}.`
            );
          }
          continue;
        }

        if (file.size > MAX_TEXT_FILE_BYTES) {
          errors.push(`${file.name} exceeds the 250 KB text file limit.`);
          continue;
        }
        const content = await file.text();
        loaded.push({
          id: generateId('att'),
          name: file.name,
          size: file.size,
          mimeType: file.type || 'text/plain',
          kind: 'text',
          content,
        });
      }

      if (loaded.length > 0) {
        setAttachments((prev) => [...prev, ...loaded].slice(0, 4));
      }
      if (errors.length > 0) {
        setFileError(errors.join(' '));
      }
    } finally {
      setIsReadingFiles(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    await processFiles(files);
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []);
    await processFiles(files);
  };

  const handleSubmit = () => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || isGenerating || isReadingFiles) return;
    onSend(trimmed, attachments);
    setText('');
    setAttachments([]);
    setFileError(null);
    setOpenMenu('none');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const activeModel = models.find((m) => m.id === modelId) || models[0];
  const activeStyle =
    RESPONSE_STYLES.find((s) => s.id === styleId) || RESPONSE_STYLES[0];
  const activeAiMode =
    AI_MODES.find((m) => m.id === aiMode) || AI_MODES[0];
  const activeEffort =
    EFFORT_LEVELS.find((e) => e.id === effortLevel) || EFFORT_LEVELS[1];

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q)
    );
  }, [models, modelSearch]);

  const activeSkills = useMemo(
    () => installedSkills.filter((s) => activeSkillIds.includes(s.id)),
    [installedSkills, activeSkillIds]
  );

  const filteredInstalledSkills = useMemo(() => {
    const q = skillSearch.trim().toLowerCase();
    if (!q) return installedSkills;
    return installedSkills.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.source.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q)
    );
  }, [installedSkills, skillSearch]);

  const canSend =
    (text.trim().length > 0 || attachments.length > 0) &&
    !isGenerating &&
    !isReadingFiles;

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Parameters Popover */}
      {openMenu === 'params' && (
        <div
          role="dialog"
          aria-label="Model parameters"
          className="mb-2.5 rounded-2xl border border-zinc-200 bg-white p-4 shadow-md dark:border-zinc-800 dark:bg-[#1D2024]"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              Inference parameters
            </h3>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Close parameters"
              className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <label
                htmlFor="system-prompt-input"
                className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                System prompt
              </label>
              <textarea
                id="system-prompt-input"
                rows={2}
                value={systemPrompt}
                onChange={(e) =>
                  onChangeParams({
                    systemPrompt: e.target.value,
                    temperature,
                    maxTokens,
                  })
                }
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="temperature-slider"
                    className="font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Temperature
                  </label>
                  <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                    {temperature.toFixed(1)}
                  </span>
                </div>
                <input
                  id="temperature-slider"
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={temperature}
                  onChange={(e) =>
                    onChangeParams({
                      systemPrompt,
                      temperature: parseFloat(e.target.value),
                      maxTokens,
                    })
                  }
                  className="w-full accent-emerald-600"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label
                    htmlFor="max-tokens-select"
                    className="font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    Max tokens
                  </label>
                </div>
                <select
                  id="max-tokens-select"
                  value={maxTokens}
                  onChange={(e) =>
                    onChangeParams({
                      systemPrompt,
                      temperature,
                      maxTokens: Number(e.target.value),
                    })
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-xs tabular-nums text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <option value={1024}>1024</option>
                  <option value={2048}>2048</option>
                  <option value={4096}>4096</option>
                  <option value={8192}>8192</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* AI Mode Popover */}
      {openMenu === 'mode' && (
        <div
          role="dialog"
          aria-label="Choose AI mode"
          className={`absolute left-0 z-30 max-h-72 w-80 max-w-[92vw] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            AI execution mode
          </div>
          <div className="space-y-0.5">
            {AI_MODES.map((mode) => {
              const active = mode.id === aiMode;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    onChangeAiMode(mode.id);
                    setOpenMenu('none');
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-emerald-50/80 text-zinc-950 dark:bg-emerald-950/35 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{mode.name}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {mode.description}
                    </div>
                  </div>
                  {active && (
                    <Check className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Effort Level Popover */}
      {openMenu === 'effort' && (
        <div
          role="dialog"
          aria-label="Choose reasoning effort level"
          className={`absolute left-0 z-30 max-h-72 w-76 max-w-[92vw] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Reasoning effort
          </div>
          <div className="space-y-0.5">
            {EFFORT_LEVELS.map((lvl) => {
              const active = lvl.id === effortLevel;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => {
                    onChangeEffortLevel(lvl.id);
                    setOpenMenu('none');
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-emerald-50/80 text-zinc-950 dark:bg-emerald-950/35 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <span>{lvl.name}</span>
                      <span className="font-mono text-[10px] font-normal text-zinc-400 tabular-nums">
                        · {lvl.recommendedMaxTokens} tok
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {lvl.description}
                    </div>
                  </div>
                  {active && (
                    <Check className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-1.5 border-t border-zinc-200 px-2.5 pt-2 pb-1 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Scales token budget, temperature, and multi-pass reasoning.
          </div>
        </div>
      )}

      {/* Style Popover */}
      {openMenu === 'style' && (
        <div
          role="dialog"
          aria-label="Choose response style"
          className={`absolute left-0 z-30 max-h-72 w-72 max-w-[92vw] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Response style
          </div>
          <div className="space-y-0.5">
            {RESPONSE_STYLES.map((style) => {
              const active = style.id === styleId;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => {
                    onChangeStyle(style.id);
                    setOpenMenu('none');
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{style.name}</div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {style.description}
                    </div>
                  </div>
                  {active && (
                    <Check className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Hermes Skills Popover */}
      {openMenu === 'skills' && (
        <div
          role="dialog"
          aria-label="Toggle active Hermes skills"
          className={`absolute left-0 z-30 w-80 max-w-[92vw] rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Installed Hermes skills
            </span>
            {activeSkills.length > 0 && (
              <button
                type="button"
                onClick={onClearActiveSkills}
                className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              >
                Clear all
              </button>
            )}
          </div>

          {installedSkills.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No skills installed yet. Browse the Hermes Skill Library to install workflows.
            </div>
          ) : (
            <>
              {installedSkills.length > 6 && (
                <div className="p-1 pb-2">
                  <input
                    type="search"
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    placeholder="Filter installed skills..."
                    aria-label="Filter installed skills"
                    className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              )}
              <div className="max-h-60 space-y-0.5 overflow-y-auto">
                {filteredInstalledSkills.length === 0 ? (
                  <div className="px-2.5 py-3 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    No matching installed skills.
                  </div>
                ) : (
                  filteredInstalledSkills.map((skill) => {
                    const active = activeSkillIds.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => onToggleActiveSkill(skill.id)}
                        className={`flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                          active
                            ? 'bg-emerald-50/70 text-zinc-950 dark:bg-emerald-950/30 dark:text-white'
                            : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">{skill.name}</div>
                          <div className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {skill.source} · {skill.category}
                          </div>
                        </div>
                        {active && (
                          <Check className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          <div className="mt-1.5 border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setOpenMenu('none');
                onOpenSkillLibrary();
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-emerald-700 transition-colors hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-800"
            >
              <span>Browse Hermes Marketplace</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>
        </div>
      )}

      {/* Claude-Style Model Picker Popover */}
      {openMenu === 'model' && (
        <div
          role="dialog"
          aria-label="Choose NVIDIA NIM model"
          className={`absolute right-0 z-30 w-80 max-w-[92vw] rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          {models.length > 6 && (
            <div className="p-1 pb-2">
              <input
                type="search"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Filter models..."
                aria-label="Filter models"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          )}

          <div className="max-h-64 space-y-0.5 overflow-y-auto">
            {filteredModels.map((m) => {
              const active = m.id === modelId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onChangeModel(m.id);
                    setOpenMenu('none');
                  }}
                  className={`flex w-full items-start justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <span className="truncate">{m.name}</span>
                      <span className="font-normal text-[11px] text-zinc-400 shrink-0">
                        · {m.contextWindow}
                      </span>
                    </div>
                    <div className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {m.description}
                    </div>
                  </div>
                  {active && (
                    <Check className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {onRefreshModels && (
            <div className="mt-1.5 border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={onRefreshModels}
                disabled={isRefreshingModels}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <span>Sync models from NVIDIA NIM</span>
                <RefreshCw
                  className={`h-3.5 w-3.5 text-zinc-400 ${
                    isRefreshingModels ? 'animate-spin' : ''
                  }`}
                />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Main Composer Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border bg-white p-3 shadow-sm transition-all focus-within:ring-2 focus-within:ring-emerald-600/15 dark:bg-[#1D2024] ${
          isDragging
            ? 'border-emerald-600 ring-2 ring-emerald-600/20'
            : 'border-zinc-200 focus-within:border-zinc-300 dark:border-zinc-800 dark:focus-within:border-zinc-700'
        }`}
      >
        {activeSkills.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {activeSkills.map((skill) => (
              <button
                key={skill.id}
                type="button"
                onClick={() => onToggleActiveSkill(skill.id)}
                aria-label={`Deactivate skill ${skill.name}`}
                title={`Active Hermes skill: ${skill.name} (click to remove)`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50/70 px-2.5 py-1 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100/70 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-300 dark:hover:bg-emerald-950/60 whitespace-nowrap"
              >
                <Blocks className="h-3 w-3 shrink-0" />
                <span>{skill.name}</span>
                <X className="h-3 w-3 opacity-70 shrink-0" />
              </button>
            ))}
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-2">
            {attachments.map((file) => (
              <div
                key={file.id}
                className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                {file.kind === 'image' && file.dataUrl ? (
                  <img
                    src={file.dataUrl}
                    alt={file.name}
                    className="h-6 w-6 rounded object-cover shrink-0"
                  />
                ) : (
                  <FileText
                    className={`h-3.5 w-3.5 shrink-0 ${
                      file.kind === 'document'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-400'
                    }`}
                  />
                )}
                <span className="max-w-[140px] truncate">{file.name}</span>
                {file.meta && (
                  <span className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
                    {file.meta}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((a) => a.id !== file.id))
                  }
                  aria-label={`Remove ${file.name}`}
                  className="ml-0.5 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {isReadingFiles && (
          <div className="mb-2 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span>Extracting document text locally…</span>
          </div>
        )}

        {fileError && (
          <div
            role="alert"
            className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
          >
            <span>{fileError}</span>
            <button
              type="button"
              onClick={() => setFileError(null)}
              aria-label="Dismiss attachment error"
              className="rounded p-0.5 hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={centered ? 3 : 1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="How can I help you today?"
          aria-label="Message prompt"
          className="max-h-[220px] w-full resize-none bg-transparent px-1.5 py-1 text-[15px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 pt-1">
          {/* Left Controls: Attach, Parameters, AI Mode, Effort, Style, Thinking, Skills */}
          <div className="flex flex-wrap items-center gap-0.5 sm:gap-1 min-w-0">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.docx,.pptx,.xlsx,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.css,.html,.csv,.sql,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/png,image/jpeg,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={isReadingFiles}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach PDF, Office document, text file, or image"
              title="Attach PDF, DOCX, XLSX, PPTX, code, or image"
              className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 shrink-0"
            >
              {isReadingFiles ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'params' ? 'none' : 'params'))
              }
              aria-label="Adjust model parameters"
              aria-expanded={openMenu === 'params'}
              title="Adjust model parameters"
              className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 shrink-0 ${
                openMenu === 'params'
                  ? 'bg-zinc-100 text-emerald-600 dark:bg-zinc-800 dark:text-emerald-400'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'mode' ? 'none' : 'mode'))
              }
              aria-label={`AI mode: ${activeAiMode.name}`}
              aria-expanded={openMenu === 'mode'}
              title={`AI mode: ${activeAiMode.name}`}
              className={`inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg px-1.5 sm:px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                aiMode !== 'standard' || openMenu === 'mode'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Cpu className="h-3.5 w-3.5 shrink-0" />
              <span>{activeAiMode.shortLabel}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'effort' ? 'none' : 'effort'))
              }
              aria-label={`Effort level: ${activeEffort.name}`}
              aria-expanded={openMenu === 'effort'}
              title={`Reasoning effort: ${activeEffort.name}`}
              className={`inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg px-1.5 sm:px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                effortLevel !== 'medium' || openMenu === 'effort'
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Gauge className="h-3.5 w-3.5 shrink-0" />
              <span>{activeEffort.name}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'style' ? 'none' : 'style'))
              }
              aria-label={`Response style: ${activeStyle.name}`}
              aria-expanded={openMenu === 'style'}
              className={`inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-lg px-1.5 sm:px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                styleId !== 'normal' || openMenu === 'style'
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Feather className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">{activeStyle.name}</span>
            </button>

            <button
              type="button"
              onClick={onToggleThinking}
              aria-pressed={extendedThinking}
              aria-label="Toggle extended thinking"
              title="Toggle extended thinking"
              className={`inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-lg px-1.5 sm:px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                extendedThinking
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Brain className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Thinking</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'skills' ? 'none' : 'skills'))
              }
              aria-label="Select Hermes skills"
              aria-expanded={openMenu === 'skills'}
              title="Select Hermes skills"
              className={`inline-flex h-7 sm:h-8 items-center gap-1.5 rounded-lg px-1.5 sm:px-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                activeSkills.length > 0 || openMenu === 'skills'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Blocks className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">
                {activeSkills.length > 0
                  ? `Skills (${activeSkills.length})`
                  : 'Skills'}
              </span>
            </button>
          </div>

          {/* Right Controls: Model Picker Popover + Send/Stop */}
          <div className="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-end shrink-0">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'model' ? 'none' : 'model'))
              }
              aria-label="Select NVIDIA NIM model"
              aria-expanded={openMenu === 'model'}
              className="inline-flex h-8 max-w-[165px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white whitespace-nowrap"
            >
              <span className="truncate">{activeModel?.name || modelId}</span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            </button>

            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generating"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-300 shrink-0"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSend}
                aria-label="Send message"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600 shrink-0"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const MAX_RAW_IMAGE_BYTES = 4_000_000;
const SMALL_IMAGE_PASSTHROUGH_BYTES = 300_000;
const MAX_IMAGE_DIMENSION = 1280;
const MAX_ENCODED_DATA_URL_LENGTH = 2_500_000;
const DIRECT_RASTER_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image file.'));
    img.src = src;
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  return Math.max(1, Math.floor((b64.length * 3) / 4));
}

async function compressImageToDataUrl(file: File): Promise<{
  dataUrl: string;
  mimeType: string;
  byteSize: number;
  meta: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const origW = img.naturalWidth || img.width || 1;
    const origH = img.naturalHeight || img.height || 1;
    const maxSide = Math.max(origW, origH);

    if (
      DIRECT_RASTER_MIME_TYPES.has(file.type.toLowerCase()) &&
      file.size <= SMALL_IMAGE_PASSTHROUGH_BYTES &&
      maxSide <= MAX_IMAGE_DIMENSION
    ) {
      const dataUrl = await readFileAsDataUrl(file);
      const kb = Math.max(1, Math.round(file.size / 1024));
      return {
        dataUrl,
        mimeType: file.type.toLowerCase(),
        byteSize: file.size,
        meta: `IMG · ${origW}×${origH} · ${kb} KB`,
      };
    }

    const scale = maxSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxSide : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error(`Browser canvas unavailable to process ${file.name}.`);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    let mimeType = 'image/jpeg';

    if (dataUrl.length > MAX_ENCODED_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    }
    if (dataUrl.length > MAX_ENCODED_DATA_URL_LENGTH) {
      throw new Error(
        `${file.name} is still too large after compression. Try a smaller image.`
      );
    }

    const byteSize = estimateDataUrlBytes(dataUrl);
    const kb = Math.max(1, Math.round(byteSize / 1024));
    return {
      dataUrl,
      mimeType,
      byteSize,
      meta: `IMG · ${targetW}×${targetH} · ${kb} KB`,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
