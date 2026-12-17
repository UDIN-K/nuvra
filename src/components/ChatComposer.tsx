import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Blocks,
  Brain,
  Check,
  ChevronDown,
  Cpu,
  Eye,
  Feather,
  FileText,
  Gauge,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Paperclip,
  RefreshCw,
  ScanText,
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
  ModelCapabilityOverride,
  ModelCapabilityOverrides,
  NvidiaModel,
  ResponseStyleId,
} from '../types/chat';
import { generateId } from '../utils/chatStorage';
import {
  isSupportedDocumentFile,
  MAX_TEXT_FILE_BYTES,
} from '../utils/documentHelpers';
import { extractDocumentAttachment } from '../utils/documentParser';
import {
  pickRecommendedVisionModel,
  resolveModelCapabilities,
  type ResolvedModelCapabilities,
} from '../utils/modelCapabilities';

interface ChatComposerProps {
  modelId: string;
  models: NvidiaModel[];
  modelCapabilities: ResolvedModelCapabilities;
  modelOverride?: ModelCapabilityOverride;
  modelOverrides?: ModelCapabilityOverrides;
  modelNotice?: string | null;
  styleId: ResponseStyleId;
  aiMode: AiModeId;
  effortLevel: EffortLevel;
  extendedThinking: boolean;
  webSearchEnabled?: boolean;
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
  onDismissModelNotice?: () => void;
  onChangeModelOverride?: (
    modelId: string,
    override: ModelCapabilityOverride | null
  ) => void;
  onChangeModel: (modelId: string) => void;
  onChangeStyle: (styleId: ResponseStyleId) => void;
  onChangeAiMode: (mode: AiModeId) => void;
  onChangeEffortLevel: (effort: EffortLevel) => void;
  onToggleThinking: () => void;
  onToggleWebSearch?: () => void;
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

const BASE_FILE_ACCEPT =
  '.pdf,.docx,.pptx,.xlsx,.txt,.md,.json,.ts,.tsx,.js,.jsx,.py,.css,.html,.csv,.sql,.svg,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';
const IMAGE_FILE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

export const ChatComposer: React.FC<ChatComposerProps> = ({
  modelId,
  models,
  modelCapabilities,
  modelOverride,
  modelOverrides,
  modelNotice,
  styleId,
  aiMode,
  effortLevel,
  extendedThinking,
  webSearchEnabled = false,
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
  onDismissModelNotice,
  onChangeModelOverride,
  onChangeModel,
  onChangeStyle,
  onChangeAiMode,
  onChangeEffortLevel,
  onToggleThinking,
  onToggleWebSearch,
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
  const [modelFilter, setModelFilter] = useState<'all' | 'reasoning' | 'vision'>('all');
  const [editingCapabilities, setEditingCapabilities] = useState(false);
  const [skillSearch, setSkillSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<string | null>(null);
  const [ocrBusyId, setOcrBusyId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isVoiceSupported = Boolean(getSpeechRecognitionCtor());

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
    if (!text) {
      if (el.style.height !== '') {
        el.style.height = '';
      }
      return;
    }
    const minHeight = centered ? 76 : 38;
    const prevHeight = el.style.height;
    el.style.height = `${minHeight}px`;
    const nextHeight = `${Math.max(minHeight, Math.min(el.scrollHeight, 220))}px`;
    if (nextHeight !== prevHeight) {
      el.style.height = nextHeight;
    } else {
      el.style.height = prevHeight;
    }
  }, [text, centered]);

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
            setProcessingStatus(`Reading ${file.name}…`);
            const extracted = await extractDocumentAttachment(file, {
              ocrLang: 'eng+ind',
              onProgress: (status) => setProcessingStatus(`${file.name}: ${status}`),
            });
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
      setProcessingStatus(null);
    }
  };

  const runImageOcr = async (targets: AttachmentFile[], replaceOriginal: boolean) => {
    const valid = targets.filter((t) => t.kind === 'image' && t.dataUrl);
    if (valid.length === 0 || isReadingFiles) return;
    setIsReadingFiles(true);
    setFileError(null);
    const errors: string[] = [];

    try {
      const { recognizeImageText } = await import('../utils/ocrHelper');
      for (const target of valid) {
        setOcrBusyId(target.id);
        setProcessingStatus(`Scanning ${target.name}…`);
        try {
          const extracted = await recognizeImageText(target.dataUrl as string, {
            lang: 'eng+ind',
            label: `OCR ${target.name}`,
            onProgress: (status) => setProcessingStatus(status),
          });
          if (!extracted) {
            errors.push(`No readable text detected in ${target.name}.`);
            continue;
          }
          const words = extracted.split(/\s+/).filter(Boolean).length;
          const ocrAttachment: AttachmentFile = {
            id: replaceOriginal ? target.id : generateId('att'),
            name: replaceOriginal
              ? target.name
              : `${target.name.replace(/\.[^.]+$/, '')}-ocr.txt`,
            size: extracted.length,
            mimeType: 'text/plain',
            kind: 'document',
            content: extracted,
            meta: `IMG · OCR · ${words}w`,
          };
          setAttachments((prev) => {
            if (replaceOriginal) {
              return prev.map((item) => (item.id === target.id ? ocrAttachment : item));
            }
            if (prev.length >= 4) {
              return prev.map((item) => (item.id === target.id ? ocrAttachment : item));
            }
            return [...prev, ocrAttachment];
          });
        } catch (err) {
          errors.push(
            err instanceof Error
              ? `OCR failed for ${target.name}: ${err.message}`
              : `OCR failed for ${target.name}.`
          );
        }
      }
      if (errors.length > 0) {
        setFileError(errors.join(' '));
      }
    } finally {
      setOcrBusyId(null);
      setIsReadingFiles(false);
      setProcessingStatus(null);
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

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, []);

  const stopVoiceInput = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    recognitionRef.current = null;
    setIsListening(false);
    setInterimTranscript('');
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      stopVoiceInput();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setFileError(null);
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang =
      styleId === 'indonesian'
        ? 'id-ID'
        : typeof navigator !== 'undefined' && navigator.language
        ? navigator.language
        : 'en-US';

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += piece;
        } else {
          interimChunk += piece;
        }
      }
      if (finalChunk.trim()) {
        setText((prev) => {
          const needsSpace = prev.length > 0 && !/\s$/.test(prev);
          return `${prev}${needsSpace ? ' ' : ''}${finalChunk.trim()}`;
        });
      }
      setInterimTranscript(interimChunk.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setFileError('Microphone permission was denied. Allow mic access in your browser settings.');
      } else if (event.error === 'audio-capture') {
        setFileError('No microphone was detected on this device.');
      }
      recognitionRef.current = null;
      setIsListening(false);
      setInterimTranscript('');
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setIsListening(false);
      setInterimTranscript('');
    };

    try {
      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      setFileError('Could not start voice input in this browser window.');
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const dt = e.clipboardData;
    if (!dt) return;
    const pastedFiles: File[] = [];

    if (dt.items && dt.items.length > 0) {
      for (const item of Array.from(dt.items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) pastedFiles.push(normalizePastedFile(f));
        }
      }
    } else if (dt.files && dt.files.length > 0) {
      for (const f of Array.from(dt.files)) {
        pastedFiles.push(normalizePastedFile(f));
      }
    }

    if (pastedFiles.length > 0) {
      if (!dt.getData('text/plain')) {
        e.preventDefault();
      }
      void processFiles(pastedFiles);
    }
  };

  const handleSubmit = () => {
    const trimmed = text.trim();
    if ((!trimmed && attachments.length === 0) || isGenerating || isReadingFiles) return;
    if (isListening) stopVoiceInput();
    onSend(trimmed, attachments);
    setText('');
    setAttachments([]);
    setFileError(null);
    setOpenMenu('none');
    if (textareaRef.current) {
      textareaRef.current.style.height = '';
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

  const modelsWithCaps = useMemo(
    () =>
      models.map((m) => ({
        model: m,
        caps: resolveModelCapabilities(m, undefined, modelOverrides?.[m.id]),
      })),
    [models, modelOverrides]
  );

  const capabilityCounts = useMemo(() => {
    let reasoning = 0;
    let vision = 0;
    for (const entry of modelsWithCaps) {
      if (entry.caps.supportsReasoning) reasoning += 1;
      if (entry.caps.supportsVision) vision += 1;
    }
    return { reasoning, vision };
  }, [modelsWithCaps]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return modelsWithCaps.filter(({ model: m, caps }) => {
      if (modelFilter === 'reasoning' && !caps.supportsReasoning) return false;
      if (modelFilter === 'vision' && !caps.supportsVision) return false;
      if (!q) return true;
      if (
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q)
      ) {
        return true;
      }
      if (caps.supportsReasoning && (q === 'reason' || q.includes('reasoning') || q.includes('think'))) {
        return true;
      }
      if (
        caps.supportsVision &&
        (q === 'vision' || q === 'vlm' || q.includes('image') || q.includes('multimodal'))
      ) {
        return true;
      }
      return false;
    });
  }, [modelsWithCaps, modelFilter, modelSearch]);

  const hasImageAttachment = attachments.some((a) => a.kind === 'image');
  const hasUnsupportedImage = hasImageAttachment && !modelCapabilities.supportsVision;
  const recommendedVisionModel = useMemo(
    () =>
      hasUnsupportedImage
        ? pickRecommendedVisionModel(models, modelId, modelOverrides)
        : undefined,
    [hasUnsupportedImage, modelId, modelOverrides, models]
  );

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
    <div ref={containerRef} className="relative w-full min-w-0">
      {/* Parameters Popover */}
      {openMenu === 'params' && (
        <div
          role="dialog"
          aria-label="Model parameters"
          className={`absolute left-0 right-0 z-30 max-h-[min(24rem,52dvh)] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-4 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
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
                  <option value={16384}>16384</option>
                </select>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-2.5 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-zinc-600 dark:text-zinc-400">
                  Capabilities ·{' '}
                  <span className="font-normal text-zinc-500 dark:text-zinc-500">
                    {modelCapabilities.hasOverride
                      ? 'custom'
                      : modelCapabilities.capabilitySource === 'metadata'
                      ? 'from API'
                      : modelCapabilities.capabilitySource === 'catalog'
                      ? 'catalog'
                      : 'auto-detected'}
                  </span>
                </span>
                {onChangeModelOverride && (
                  <div className="flex items-center gap-2">
                    {modelCapabilities.hasOverride && (
                      <button
                        type="button"
                        onClick={() => onChangeModelOverride(modelId, null)}
                        className="text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                      >
                        Reset
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingCapabilities((v) => !v)}
                      className="text-[11px] font-medium text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                    >
                      {editingCapabilities ? 'Done' : 'Override'}
                    </button>
                  </div>
                )}
              </div>

              {editingCapabilities && onChangeModelOverride ? (
                <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-zinc-700 dark:text-zinc-300">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={modelCapabilities.supportsReasoning}
                      onChange={(e) =>
                        onChangeModelOverride(modelId, {
                          ...modelOverride,
                          supportsReasoning: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded accent-emerald-600"
                    />
                    <span>Reasoning / thinking</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={modelCapabilities.supportsVision}
                      onChange={(e) =>
                        onChangeModelOverride(modelId, {
                          ...modelOverride,
                          supportsVision: e.target.checked,
                        })
                      }
                      className="h-3.5 w-3.5 rounded accent-emerald-600"
                    />
                    <span>Vision (image input)</span>
                  </label>
                </div>
              ) : (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Brain className="h-3 w-3" aria-hidden="true" />
                    {modelCapabilities.reasoningMode === 'always'
                      ? 'Reasoning: always on'
                      : modelCapabilities.reasoningMode === 'toggle'
                      ? 'Reasoning: toggleable'
                      : 'Reasoning: off'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    {modelCapabilities.supportsVision
                      ? 'Vision: supported'
                      : 'Vision: text only'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI Mode Popover */}
      {openMenu === 'mode' && (
        <div
          role="dialog"
          aria-label="Choose AI mode"
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(19rem,48dvh)] sm:w-80 overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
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
          aria-label={
            modelCapabilities.supportsReasoning
              ? 'Choose reasoning effort level'
              : 'Choose output depth level'
          }
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(19rem,48dvh)] sm:w-80 overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            {modelCapabilities.supportsReasoning ? 'Reasoning effort' : 'Output depth'}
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
            {modelCapabilities.supportsReasoning
              ? 'Scales token budget, temperature, and reasoning depth.'
              : 'Scales token budget and temperature for this model.'}
          </div>
        </div>
      )}

      {/* Style Popover */}
      {openMenu === 'style' && (
        <div
          role="dialog"
          aria-label="Choose response style"
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(19rem,48dvh)] sm:w-72 overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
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
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(22rem,52dvh)] overflow-y-auto sm:w-80 rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          <div className="flex items-center justify-between px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Installed skills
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
              No skills installed yet. Browse the Skill Library to add workflows.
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
              <span>Browse Skill Library</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>
        </div>
      )}

      {/* Model Picker Popover */}
      {openMenu === 'model' && (
        <div
          role="dialog"
          aria-label="Choose AI model"
          className={`absolute left-0 right-0 sm:left-auto sm:right-0 z-30 flex max-h-[min(24rem,52dvh)] flex-col sm:w-80 rounded-2xl border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-[#1D2024] ${
            centered ? 'top-full mt-2' : 'bottom-full mb-2'
          }`}
        >
          {models.length > 6 && (
            <div className="p-1 pb-1.5">
              <input
                type="search"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Filter models, vision, reasoning..."
                aria-label="Filter models"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          )}

          {(capabilityCounts.reasoning > 0 || capabilityCounts.vision > 0) && (
            <div
              role="tablist"
              aria-label="Filter models by capability"
              className="mb-1.5 flex items-center gap-1 px-1"
            >
              {(
                [
                  { id: 'all', label: `All (${models.length})` },
                  { id: 'reasoning', label: `Reasoning (${capabilityCounts.reasoning})` },
                  { id: 'vision', label: `Vision (${capabilityCounts.vision})` },
                ] as const
              ).map((tab) => {
                const selected = modelFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setModelFilter(tab.id)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                        : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
            {filteredModels.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No matching models.
              </div>
            ) : (
              filteredModels.map(({ model: m, caps }) => {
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
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span className="truncate">{m.name}</span>
                        <span className="font-normal text-[11px] text-zinc-400 shrink-0">
                          · {m.contextWindow}
                        </span>
                      </div>
                      <div className="mt-0.5 line-clamp-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {m.description}
                      </div>
                      {(caps.supportsReasoning || caps.supportsVision) && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {caps.supportsReasoning && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/55 dark:text-emerald-300">
                              <Brain className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>
                                {caps.reasoningMode === 'always' ? 'Reasoning' : 'Thinking'}
                              </span>
                            </span>
                          )}
                          {caps.supportsVision && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/55 dark:text-sky-300">
                              <Eye className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>Vision</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {active && (
                      <Check className="mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {onRefreshModels && (
            <div className="mt-1.5 border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={onRefreshModels}
                disabled={isRefreshingModels}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <span>Refresh available models</span>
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
        className={`rounded-2xl border bg-white px-2.5 py-2.5 sm:p-3 shadow-sm transition-all focus-within:ring-2 focus-within:ring-emerald-600/15 dark:bg-[#1D2024] ${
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
                {file.kind === 'image' && file.dataUrl && (
                  <button
                    type="button"
                    disabled={isReadingFiles}
                    onClick={() => void runImageOcr([file], !modelCapabilities.supportsVision)}
                    aria-label={`Extract text from ${file.name} using OCR`}
                    title={
                      modelCapabilities.supportsVision
                        ? 'Extract text from image (OCR)'
                        : 'Convert image to extracted text (OCR) for this model'
                    }
                    className="rounded p-0.5 text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-emerald-700 disabled:opacity-50 dark:hover:bg-zinc-800 dark:hover:text-emerald-400"
                  >
                    {ocrBusyId === file.id ? (
                      <Loader2 className="h-3 w-3 animate-spin text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <ScanText className="h-3 w-3" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={ocrBusyId === file.id}
                  onClick={() =>
                    setAttachments((prev) => prev.filter((a) => a.id !== file.id))
                  }
                  aria-label={`Remove ${file.name}`}
                  className="ml-0.5 rounded p-0.5 text-zinc-400 hover:text-zinc-700 disabled:opacity-50 dark:hover:text-zinc-200"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {isReadingFiles && (
          <div className="mb-2 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">{processingStatus || 'Processing attachment locally…'}</span>
          </div>
        )}

        {isListening && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span className="truncate">
                {interimTranscript || 'Listening… speak now'}
              </span>
            </span>
            <button
              type="button"
              onClick={stopVoiceInput}
              className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
            >
              Stop
            </button>
          </div>
        )}

        {hasUnsupportedImage && (
          <div
            role="status"
            className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/85 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200"
          >
            <span className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="truncate">
                {activeModel?.name || modelId} does not support image input.
              </span>
            </span>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isReadingFiles}
                onClick={() => void runImageOcr(attachments, true)}
                className="inline-flex items-center gap-1 rounded-md bg-amber-900/10 px-2 py-1 text-[11px] font-medium text-amber-950 transition-colors hover:bg-amber-900/20 disabled:opacity-50 dark:bg-amber-400/15 dark:text-amber-100 dark:hover:bg-amber-400/25"
              >
                <ScanText className="h-3 w-3" />
                <span>Extract text (OCR)</span>
              </button>
              {recommendedVisionModel && (
                <button
                  type="button"
                  onClick={() => onChangeModel(recommendedVisionModel.id)}
                  className="shrink-0 rounded-md bg-amber-900/10 px-2 py-1 text-[11px] font-medium text-amber-950 transition-colors hover:bg-amber-900/20 dark:bg-amber-400/15 dark:text-amber-100 dark:hover:bg-amber-400/25"
                >
                  Switch to {recommendedVisionModel.name}
                </button>
              )}
            </div>
          </div>
        )}

        {!hasUnsupportedImage && modelNotice && (
          <div
            role="status"
            className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/90 px-3 py-1.5 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-300"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <Check className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{modelNotice}</span>
            </span>
            {onDismissModelNotice && (
              <button
                type="button"
                onClick={onDismissModelNotice}
                aria-label="Dismiss model adjustment notice"
                className="rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            )}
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
          onPaste={handlePaste}
          placeholder="How can I help you today?"
          aria-label="Message prompt"
          className={`max-h-[220px] w-full resize-none bg-transparent px-1.5 py-1 text-[15px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500 ${
            centered ? 'min-h-[76px]' : 'min-h-[38px]'
          }`}
        />

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={
            modelCapabilities.supportsVision
              ? `${BASE_FILE_ACCEPT},${IMAGE_FILE_ACCEPT}`
              : BASE_FILE_ACCEPT
          }
          onChange={handleFileSelect}
          className="hidden"
        />
        {modelCapabilities.supportsVision && (
          <input
            ref={imageInputRef}
            type="file"
            multiple
            accept={IMAGE_FILE_ACCEPT}
            onChange={handleFileSelect}
            className="hidden"
          />
        )}

        <div className="mt-2 space-y-1.5 border-t border-zinc-100 pt-2 dark:border-zinc-800/80">
          {/* Row 1: AI Configuration Controls (single horizontal strip so composer height never jumps) */}
          <div className="flex flex-nowrap items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'mode' ? 'none' : 'mode'))
              }
              aria-label={`AI mode: ${activeAiMode.name}`}
              aria-expanded={openMenu === 'mode'}
              title={`AI mode: ${activeAiMode.name}`}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-1 sm:px-2 text-[11px] sm:text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                aiMode !== 'standard' || openMenu === 'mode'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Cpu className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 opacity-80" />
              <span className="hidden sm:inline font-normal text-zinc-400 dark:text-zinc-500">
                Mode:
              </span>
              <span>{activeAiMode.shortLabel}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'effort' ? 'none' : 'effort'))
              }
              aria-label={
                modelCapabilities.supportsReasoning
                  ? `Reasoning effort: ${activeEffort.name}`
                  : `Output depth: ${activeEffort.name}`
              }
              aria-expanded={openMenu === 'effort'}
              title={
                modelCapabilities.supportsReasoning
                  ? `Reasoning effort: ${activeEffort.name}`
                  : `Output depth: ${activeEffort.name}`
              }
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-1 sm:px-2 text-[11px] sm:text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                effortLevel !== 'medium' || openMenu === 'effort'
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Gauge className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 opacity-80" />
              <span className="hidden sm:inline font-normal text-zinc-400 dark:text-zinc-500">
                Effort:
              </span>
              <span>{activeEffort.name}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'style' ? 'none' : 'style'))
              }
              aria-label={`Response style: ${activeStyle.name}`}
              aria-expanded={openMenu === 'style'}
              title={`Response style: ${activeStyle.name}`}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-1 sm:px-2 text-[11px] sm:text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                styleId !== 'normal' || openMenu === 'style'
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Feather className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 opacity-80" />
              <span>{activeStyle.name}</span>
            </button>

            {modelCapabilities.supportsReasoning && (
              <button
                type="button"
                disabled={modelCapabilities.reasoningMode === 'always'}
                onClick={onToggleThinking}
                aria-pressed={
                  modelCapabilities.reasoningMode === 'always' ? true : extendedThinking
                }
                aria-label={
                  modelCapabilities.reasoningMode === 'always'
                    ? `${activeModel?.name || modelId} always uses reasoning`
                    : 'Toggle extended thinking'
                }
                title={
                  modelCapabilities.reasoningMode === 'always'
                    ? `${activeModel?.name || modelId} always uses reasoning mode`
                    : extendedThinking
                    ? 'Thinking enabled (click to disable)'
                    : 'Thinking disabled (click to enable)'
                }
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-1 sm:px-2 text-[11px] sm:text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                  modelCapabilities.reasoningMode === 'always'
                    ? 'cursor-default bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : extendedThinking
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/70'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                <Brain className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                <span>
                  {modelCapabilities.reasoningMode === 'always' ? 'Reasoning' : 'Thinking'}
                </span>
                {modelCapabilities.reasoningMode === 'always' && (
                  <Lock className="h-2.5 w-2.5 opacity-70 shrink-0" aria-hidden="true" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'skills' ? 'none' : 'skills'))
              }
              aria-label="Select active skills"
              aria-expanded={openMenu === 'skills'}
              title="Select active skills"
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-1 sm:px-2 text-[11px] sm:text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                activeSkills.length > 0 || openMenu === 'skills'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <Blocks className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 opacity-80" />
              <span>
                {activeSkills.length > 0
                  ? `Skills (${activeSkills.length})`
                  : 'Skills'}
              </span>
            </button>
          </div>

          {/* Row 2: Attachments, Tools, Model Picker, and Send */}
          <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-0.5">
            <div className="flex min-w-0 flex-1 items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar">
              <button
                type="button"
                disabled={isReadingFiles}
                onClick={() => fileInputRef.current?.click()}
                aria-label={
                  modelCapabilities.supportsVision
                    ? 'Attach PDF, Office document, text file, or image'
                    : 'Attach PDF, Office document, or text file'
                }
                title={
                  modelCapabilities.supportsVision
                    ? 'Attach PDF, DOCX, XLSX, PPTX, code, or image (or paste with Ctrl+V)'
                    : 'Attach PDF, DOCX, XLSX, PPTX, or code (switch to a Vision model for images)'
                }
                className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 shrink-0"
              >
                {isReadingFiles ? (
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </button>

              {modelCapabilities.supportsVision && (
                <button
                  type="button"
                  disabled={isReadingFiles}
                  onClick={() => imageInputRef.current?.click()}
                  aria-label="Attach image for vision analysis"
                  title="Attach image for vision analysis (or paste with Ctrl+V)"
                  className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-sky-600 transition-colors hover:bg-sky-50 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 dark:text-sky-400 dark:hover:bg-sky-950/50 dark:hover:text-sky-300 shrink-0"
                >
                  <ImagePlus className="h-4 w-4" />
                </button>
              )}

              {isVoiceSupported && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={toggleVoiceInput}
                  aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                  aria-pressed={isListening}
                  title={isListening ? 'Stop voice input' : 'Voice input (speech to text)'}
                  className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 shrink-0 ${
                    isListening
                      ? 'bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-950'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
              )}

              {onToggleWebSearch && (
                <button
                  type="button"
                  onClick={onToggleWebSearch}
                  aria-pressed={webSearchEnabled}
                  aria-label={
                    webSearchEnabled
                      ? 'Disable DuckDuckGo web search'
                      : 'Enable free DuckDuckGo web search'
                  }
                  title={
                    webSearchEnabled
                      ? 'DuckDuckGo Web Search active — replies include live web sources (click to disable)'
                      : 'Free DuckDuckGo Web Search (no API key needed)'
                  }
                  className={`inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                    webSearchEnabled
                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950/70'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Web
                    {webSearchEnabled && <span className="hidden sm:inline"> · DDG</span>}
                  </span>
                </button>
              )}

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
            </div>

            <div className="flex min-w-0 items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setOpenMenu((m) => (m === 'model' ? 'none' : 'model'))
                }
                aria-label="Select AI model"
                aria-expanded={openMenu === 'model'}
                className="inline-flex h-7 sm:h-8 min-w-0 max-w-[124px] sm:max-w-[225px] items-center gap-1 sm:gap-1.5 rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white whitespace-nowrap"
              >
                {modelCapabilities.supportsReasoning && (
                  <Brain
                    className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
                {modelCapabilities.supportsVision && (
                  <Eye
                    className="h-3 w-3 text-sky-600 dark:text-sky-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate">{activeModel?.name || modelId}</span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
              </button>

              {isGenerating ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-zinc-900 text-white transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-300 shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSend}
                  aria-label="Send message"
                  className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-emerald-600 text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:disabled:bg-zinc-800 dark:disabled:text-zinc-600 shrink-0"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
            </div>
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

function normalizePastedFile(file: File): File {
  if (!file.type.startsWith('image/')) return file;
  if (file.name && !/^image\.[a-z0-9]+$/i.test(file.name)) return file;
  const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'png';
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  try {
    return new File([file], `screenshot-${stamp}.${ext}`, {
      type: file.type,
      lastModified: file.lastModified || Date.now(),
    });
  } catch {
    return file;
  }
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: { transcript?: string };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}
