import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Blocks,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  Cloud,
  Compass,
  Cpu,
  Eye,
  Feather,
  FileText,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Paperclip,
  RefreshCw,
  ScanText,
  SlidersHorizontal,
  Square,
  Terminal,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import {
  AI_MODES,
  EFFORT_LEVELS,
  PROMPT_TEMPLATES,
  RESPONSE_STYLES,
} from '../data/models';
import {
  canUploadToCpanel,
  uploadUserFile,
  type CpanelUploadedFile,
} from '../services/cpanelSyncClient';
import type {
  AiModeId,
  AttachmentFile,
  AuthSession,
  CpanelSyncConfig,
  EffortLevel,
  HermesSkill,
  ModelCapabilityOverride,
  ModelCapabilityOverrides,
  NvidiaModel,
  PromptTemplate,
  ResponseStyleId,
  WebSearchMode,
} from '../types/chat';
import { generateId } from '../utils/chatStorage';
import {
  formatFileSize,
  getFileExtension,
  isCpanelUploadableFile,
  isKnownBinaryFilename,
  isSupportedDocumentFile,
  looksLikeBinarySample,
  MAX_TEXT_PREVIEW_READ_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_LABEL,
  truncateExtractedText,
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
  cpanelSyncConfig?: CpanelSyncConfig;
  authSession?: AuthSession | null;
  styleId: ResponseStyleId;
  aiMode: AiModeId;
  effortLevel: EffortLevel;
  extendedThinking: boolean;
  webSearchEnabled?: boolean;
  webSearchMode?: WebSearchMode;
  installedSkills: HermesSkill[];
  activeSkillIds: string[];
  customPrompts?: PromptTemplate[];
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
  onOpenPromptLibrary?: () => void;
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
  '.pdf,.docx,.pptx,.xlsx,.zip,.txt,.md,.json,.xml,.yaml,.yml,.log,.ts,.tsx,.js,.jsx,.py,.css,.html,.htm,.csv,.sql,.svg,application/pdf,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation';
const IMAGE_FILE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

export const ChatComposer: React.FC<ChatComposerProps> = ({
  modelId,
  models,
  modelCapabilities,
  modelOverride,
  modelOverrides,
  modelNotice,
  cpanelSyncConfig,
  authSession,
  styleId,
  aiMode,
  effortLevel,
  extendedThinking,
  webSearchEnabled = false,
  webSearchMode,
  installedSkills,
  activeSkillIds,
  customPrompts = [],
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
  onOpenPromptLibrary,
  onRefreshModels,
  onChangeParams,
  onSend,
  onStop,
}) => {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [openMenu, setOpenMenu] = useState<
    'none' | 'model' | 'style' | 'mode' | 'effort' | 'params' | 'skills' | 'prompts'
  >('none');
  const [modelSearch, setModelSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<'all' | 'reasoning' | 'vision'>('all');
  const [editingCapabilities, setEditingCapabilities] = useState(false);
  const [skillSearch, setSkillSearch] = useState('');
  const [promptSearch, setPromptSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<string | null>(null);
  const [ocrBusyId, setOcrBusyId] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [igniteState, setIgniteState] = useState<{
    tick: number;
    tone: ComposerTone;
  } | null>(null);
  const [webSwitchTick, setWebSwitchTick] = useState(0);
  const [thinkSwitchTick, setThinkSwitchTick] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const prevConfigRef = useRef<{
    effortLevel: EffortLevel;
    aiMode: AiModeId;
    extendedThinking: boolean;
  } | null>(null);
  const isVoiceSupported = Boolean(getSpeechRecognitionCtor());
  const cpanelUploadEnabled = canUploadToCpanel(cpanelSyncConfig, authSession);

  useEffect(() => {
    const prev = prevConfigRef.current;
    prevConfigRef.current = { effortLevel, aiMode, extendedThinking };
    if (!prev) return;
    if (prev.effortLevel !== effortLevel) {
      if (effortLevel === 'max' || effortLevel === 'high') {
        setIgniteState((s) => ({
          tick: (s?.tick ?? 0) + 1,
          tone: effortLevel === 'max' ? 'max' : 'emerald',
        }));
      }
      return;
    }
    if (prev.aiMode !== aiMode && aiMode !== 'standard') {
      const modeTone = getAiModeVisual(aiMode).tone;
      setIgniteState((s) => ({
        tick: (s?.tick ?? 0) + 1,
        tone: effortLevel === 'max' ? 'max' : modeTone,
      }));
      return;
    }
    if (!prev.extendedThinking && extendedThinking) {
      setThinkSwitchTick((t) => t + 1);
      if (effortLevel === 'max') {
        setIgniteState((s) => ({ tick: (s?.tick ?? 0) + 1, tone: 'max' }));
      }
    }
  }, [effortLevel, aiMode, extendedThinking]);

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
    const remainingSlots = Math.max(0, 4 - attachments.length);
    if (remainingSlots === 0) {
      setFileError('You can attach up to 4 files per message.');
      return;
    }

    setIsReadingFiles(true);
    setFileError(null);
    const loaded: AttachmentFile[] = [];
    const errors: string[] = [];

    const maybeUploadToCpanel = async (
      file: File
    ): Promise<{ ok: true; upload?: CpanelUploadedFile } | { ok: false; error: string }> => {
      if (!cpanelUploadEnabled || !cpanelSyncConfig || !authSession) {
        return { ok: true };
      }
      if (!isCpanelUploadableFile(file.name)) {
        return {
          ok: false,
          error: `${file.name}: file type is not allowed for cPanel upload.`,
        };
      }
      setProcessingStatus(`Uploading ${file.name} to cPanel (0%)…`);
      const res = await uploadUserFile(cpanelSyncConfig, authSession, file, {
        onProgress: (pct) =>
          setProcessingStatus(`Uploading ${file.name} to cPanel (${pct}%)…`),
      });
      if (!res.ok || !res.upload) {
        return {
          ok: false,
          error: `${file.name}: ${res.error || 'Upload to cPanel failed.'}`,
        };
      }
      return { ok: true, upload: res.upload };
    };

    try {
      for (const file of files.slice(0, remainingSlots)) {
        if (file.size <= 0) {
          errors.push(`${file.name} is empty.`);
          continue;
        }
        if (file.size > MAX_UPLOAD_FILE_BYTES) {
          errors.push(`${file.name} exceeds the ${MAX_UPLOAD_LABEL} file size limit.`);
          continue;
        }

        const sizeLabel = formatFileSize(file.size);
        const docFormat = isSupportedDocumentFile(file.name, file.type);
        if (docFormat) {
          const uploadRes = await maybeUploadToCpanel(file);
          if (!uploadRes.ok) {
            errors.push(uploadRes.error);
            continue;
          }
          const remote = uploadRes.upload;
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
              meta: remote
                ? `${extracted.meta} · ${sizeLabel} · cPanel`
                : `${extracted.meta} · ${sizeLabel}`,
              remoteUploadId: remote?.id,
              storage: remote ? 'cpanel' : 'local',
            });
          } catch (err) {
            const reason = err instanceof Error ? err.message : 'extraction failed';
            if (remote) {
              loaded.push({
                id: generateId('att'),
                name: file.name,
                size: file.size,
                mimeType: file.type || `application/${docFormat}`,
                kind: 'file',
                content: `Original ${docFormat.toUpperCase()} (${sizeLabel}) uploaded to cPanel. Local text preview could not be extracted in the browser (${reason}).`,
                meta: `${docFormat.toUpperCase()} · ${sizeLabel} · cPanel`,
                remoteUploadId: remote.id,
                storage: 'cpanel',
              });
            } else {
              errors.push(
                err instanceof Error ? err.message : `Could not read ${file.name}.`
              );
            }
          }
          continue;
        }

        if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
          if (file.size > MAX_RAW_IMAGE_BYTES) {
            errors.push(`${file.name} exceeds the ${MAX_UPLOAD_LABEL} file size limit.`);
            continue;
          }
          const uploadRes = await maybeUploadToCpanel(file);
          if (!uploadRes.ok) {
            errors.push(uploadRes.error);
            continue;
          }
          const remote = uploadRes.upload;
          try {
            setProcessingStatus(`Preparing preview for ${file.name}…`);
            const prepared = await compressImageToDataUrl(file);
            loaded.push({
              id: generateId('att'),
              name: file.name,
              size: remote ? file.size : prepared.byteSize,
              mimeType: prepared.mimeType,
              kind: 'image',
              content: `[Image attached: ${file.name}]`,
              dataUrl: prepared.dataUrl,
              meta: remote ? `${sizeLabel} · cPanel` : prepared.meta,
              remoteUploadId: remote?.id,
              storage: remote ? 'cpanel' : 'local',
            });
          } catch (err) {
            if (remote) {
              loaded.push({
                id: generateId('att'),
                name: file.name,
                size: file.size,
                mimeType: file.type || 'application/octet-stream',
                kind: 'file',
                content: `Original image (${sizeLabel}) uploaded to cPanel. Browser preview could not be generated.`,
                meta: `IMG · ${sizeLabel} · cPanel`,
                remoteUploadId: remote.id,
                storage: 'cpanel',
              });
            } else {
              errors.push(
                err instanceof Error ? err.message : `Could not process ${file.name}.`
              );
            }
          }
          continue;
        }

        const sampleBuffer = await file.slice(0, 8192).arrayBuffer();
        const isBinary =
          isKnownBinaryFilename(file.name, file.type) ||
          looksLikeBinarySample(sampleBuffer);

        if (isBinary) {
          if (!cpanelUploadEnabled) {
            errors.push(
              `${file.name} is a binary file. Sign in to cPanel to upload it, or attach a supported text, code, image, or document file.`
            );
            continue;
          }
          const uploadRes = await maybeUploadToCpanel(file);
          if (!uploadRes.ok || !uploadRes.upload) {
            errors.push(uploadRes.ok ? `Could not upload ${file.name}.` : uploadRes.error);
            continue;
          }
          const remote = uploadRes.upload;
          const extLabel = (getFileExtension(file.name) || 'BIN').toUpperCase();
          loaded.push({
            id: generateId('att'),
            name: file.name,
            size: file.size,
            mimeType: file.type || remote.mimeType || 'application/octet-stream',
            kind: 'file',
            content: `Binary file (${sizeLabel}, ${file.type || extLabel}) stored on cPanel. Download it from the message chip to inspect.`,
            meta: `${extLabel} · ${sizeLabel} · cPanel`,
            remoteUploadId: remote.id,
            storage: 'cpanel',
          });
          continue;
        }

        const uploadRes = await maybeUploadToCpanel(file);
        if (!uploadRes.ok) {
          errors.push(uploadRes.error);
          continue;
        }
        const remote = uploadRes.upload;
        setProcessingStatus(`Reading ${file.name}…`);
        const isPartialRead = file.size > MAX_TEXT_PREVIEW_READ_BYTES;
        const rawSlice = await (
          isPartialRead ? file.slice(0, MAX_TEXT_PREVIEW_READ_BYTES) : file
        ).text();
        const { text: trimmedText, truncated } = truncateExtractedText(rawSlice);
        let finalContent = trimmedText;
        if (isPartialRead && !truncated) {
          finalContent += `\n\n[... showing leading excerpt of ${sizeLabel} file for prompt size limit ...]`;
        }
        if ((isPartialRead || truncated) && remote) {
          finalContent += '\n(Full file stored on cPanel.)';
        }
        const metaParts = [sizeLabel];
        if (isPartialRead || truncated) metaParts.push('excerpt');
        if (remote) metaParts.push('cPanel');

        loaded.push({
          id: generateId('att'),
          name: file.name,
          size: file.size,
          mimeType: file.type || 'text/plain',
          kind: 'text',
          content: finalContent,
          meta: metaParts.join(' · '),
          remoteUploadId: remote?.id,
          storage: remote ? 'cpanel' : 'local',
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

  const allPrompts = useMemo(
    () => [...customPrompts, ...PROMPT_TEMPLATES],
    [customPrompts]
  );

  const filteredPrompts = useMemo(() => {
    const q = promptSearch.trim().toLowerCase();
    if (!q) return allPrompts;
    return allPrompts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [allPrompts, promptSearch]);

  const applyPromptTemplate = (tpl: PromptTemplate) => {
    if (tpl.systemPrompt) {
      onChangeParams({
        systemPrompt: tpl.systemPrompt,
        temperature,
        maxTokens,
      });
    }
    const existing = text.trim();
    const shouldAppendExisting =
      existing.length > 0 && (tpl.prompt.endsWith(': ') || tpl.prompt.endsWith('\n\n'));
    const nextText = shouldAppendExisting ? `${tpl.prompt}${existing}` : tpl.prompt;
    setText(nextText);
    setOpenMenu('none');
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      const len = nextText.length;
      textareaRef.current?.setSelectionRange(len, len);
    });
  };

  const canSend =
    (text.trim().length > 0 || attachments.length > 0) &&
    !isGenerating &&
    !isReadingFiles;

  const activeModeVisual = getAiModeVisual(activeAiMode.id);
  const ActiveModeIcon = activeModeVisual.Icon;
  const isMaxEffort = effortLevel === 'max';
  const isHighEffort = effortLevel === 'high';
  const hasModeRim = aiMode !== 'standard';
  const hasActiveRim =
    isDragging || isGenerating || isMaxEffort || isHighEffort || hasModeRim;

  const rimClass = (() => {
    if (isDragging) return 'nuvra-composer-rim nuvra-rim-emerald nuvra-rim-generating';
    if (isMaxEffort) {
      return isGenerating
        ? 'nuvra-composer-rim nuvra-rim-max nuvra-rim-generating'
        : 'nuvra-composer-rim nuvra-rim-max';
    }
    if (isHighEffort) {
      return isGenerating
        ? 'nuvra-composer-rim nuvra-rim-high nuvra-rim-generating'
        : 'nuvra-composer-rim nuvra-rim-high';
    }
    if (hasModeRim) {
      return `nuvra-composer-rim ${activeModeVisual.rimClass}${
        isGenerating ? ' nuvra-rim-generating' : ''
      }`;
    }
    if (isGenerating) return 'nuvra-composer-rim nuvra-rim-generating-base';
    return 'bg-transparent';
  })();

  const haloClass = (() => {
    if (isMaxEffort) {
      return isGenerating
        ? 'nuvra-halo-breathe bg-gradient-to-r from-amber-400/28 via-orange-300/18 to-emerald-400/24 dark:from-amber-400/24 dark:via-orange-400/14 dark:to-emerald-400/20'
        : 'opacity-40 bg-gradient-to-r from-amber-400/18 via-amber-200/10 to-emerald-400/16 dark:from-amber-400/16 dark:via-orange-400/10 dark:to-emerald-400/14';
    }
    if (isGenerating || isDragging) {
      return 'nuvra-halo-breathe bg-gradient-to-r from-emerald-400/24 via-teal-300/16 to-emerald-500/20 dark:from-emerald-400/22 dark:via-teal-400/14 dark:to-emerald-500/18';
    }
    if (isHighEffort) {
      return 'opacity-35 bg-gradient-to-r from-emerald-400/14 via-amber-300/10 to-emerald-400/12 dark:from-emerald-400/12 dark:via-amber-400/8 dark:to-emerald-400/12';
    }
    if (hasModeRim) {
      return activeModeVisual.haloClass;
    }
    return 'opacity-0';
  })();

  const popoverAnimClass = centered
    ? 'top-full mt-2 nuvra-popover-down'
    : 'bottom-full mb-2 nuvra-popover-up';

  const isThinkingActive =
    modelCapabilities.supportsReasoning &&
    (modelCapabilities.reasoningMode === 'always' || extendedThinking);

  return (
    <div ref={containerRef} className="relative z-20 w-full min-w-0">
      {/* Parameters Popover */}
      {openMenu === 'params' && (
        <div
          role="dialog"
          aria-label="Model parameters"
          className={`absolute left-0 right-0 z-30 max-h-[min(24rem,52dvh)] overflow-y-auto rounded-2xl border border-zinc-200/90 bg-white/98 p-4 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Pengaturan Lanjutan AI
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Atur instruksi khusus, kreativitas (Temperature), dan batas panjang jawaban.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup pengaturan lanjutan"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
                  <option value={32768}>32768</option>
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
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(22rem,56dvh)] sm:w-84 overflow-y-auto rounded-2xl border border-zinc-200/90 bg-white/98 p-2.5 sm:p-2 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="flex items-start justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Mode Asisten AI
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Pilih cara AI mengerjakan tugasmu (umum, cek ulang otomatis, coding, arsitektur, atau riset).
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup menu mode AI"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {AI_MODES.map((mode) => {
              const active = mode.id === aiMode;
              const visual = getAiModeVisual(mode.id);
              const ModeIcon = visual.Icon;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    onChangeAiMode(mode.id);
                    setOpenMenu('none');
                  }}
                  className={`flex min-h-[44px] sm:min-h-0 w-full items-start justify-between gap-2.5 rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-left transition-[background-color,transform,color] duration-150 active:scale-[0.99] ${
                    active
                      ? visual.popoverActiveClass
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        active
                          ? visual.iconBadgeActiveClass
                          : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                      }`}
                    >
                      <ModeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{mode.name}</div>
                      <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {mode.description}
                      </div>
                    </div>
                  </div>
                  {active && (
                    <Check
                      className={`nuvra-pop-in mt-1 h-3.5 w-3.5 shrink-0 ${visual.checkClass}`}
                    />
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
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(23rem,58dvh)] sm:w-84 overflow-y-auto rounded-2xl border border-zinc-200/90 bg-white/98 p-2.5 sm:p-2 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="flex items-start justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                {modelCapabilities.supportsReasoning ? 'Kedalaman Berpikir (Effort)' : 'Kedalaman Jawaban'}
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Low untuk jawaban cepat &amp; singkat; High/Max untuk analisis mendalam dan tugas besar.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup menu effort"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-1">
            {EFFORT_LEVELS.map((lvl) => {
              const active = lvl.id === effortLevel;
              const isMaxOption = lvl.id === 'max';
              const isHighOption = lvl.id === 'high';
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => {
                    onChangeEffortLevel(lvl.id);
                    setOpenMenu('none');
                  }}
                  className={`flex min-h-[44px] sm:min-h-0 w-full items-start justify-between gap-2.5 rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-left transition-[background-color,transform,color,border-color] duration-150 active:scale-[0.99] ${
                    isMaxOption
                      ? active
                        ? 'nuvra-sheen-max bg-gradient-to-r from-amber-50 via-orange-50/70 to-emerald-50/70 text-amber-950 ring-1 ring-inset ring-amber-400/60 dark:from-amber-950/65 dark:via-orange-950/40 dark:to-emerald-950/45 dark:text-amber-100 dark:ring-amber-400/45'
                        : 'bg-gradient-to-r from-amber-50/45 to-transparent text-zinc-800 ring-1 ring-inset ring-amber-300/35 hover:from-amber-50 hover:ring-amber-400/50 dark:from-amber-950/25 dark:text-zinc-200 dark:ring-amber-500/20 dark:hover:from-amber-950/45'
                      : isHighOption && active
                      ? 'bg-emerald-50/85 text-zinc-950 ring-1 ring-inset ring-emerald-500/25 dark:bg-emerald-950/40 dark:text-white dark:ring-emerald-400/25'
                      : active
                      ? 'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white'
                      : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                        isMaxOption
                          ? 'bg-amber-100/90 dark:bg-amber-500/20'
                          : isHighOption
                          ? 'bg-emerald-50 dark:bg-emerald-500/15'
                          : 'bg-zinc-100 dark:bg-zinc-800'
                      }`}
                    >
                      <EffortMeter level={lvl.id} animated={isMaxOption} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span>{lvl.name}</span>
                        {isMaxOption && (
                          <Zap
                            className="h-3 w-3 shrink-0 fill-amber-500 text-amber-600 dark:fill-amber-400 dark:text-amber-300"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`font-mono text-[10px] font-normal tabular-nums ${
                            isMaxOption && active
                              ? 'text-amber-800/80 dark:text-amber-200/80'
                              : 'text-zinc-400'
                          }`}
                        >
                          · {lvl.recommendedMaxTokens} tok
                        </span>
                      </div>
                      <div
                        className={`mt-0.5 text-[11px] ${
                          isMaxOption && active
                            ? 'text-amber-900/80 dark:text-amber-200/80'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {lvl.description}
                      </div>
                    </div>
                  </div>
                  {active && (
                    <Check
                      className={`nuvra-pop-in mt-1 h-3.5 w-3.5 shrink-0 ${
                        isMaxOption
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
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
          className={`absolute left-0 right-0 sm:right-auto z-30 max-h-[min(21rem,54dvh)] sm:w-76 overflow-y-auto rounded-2xl border border-zinc-200/90 bg-white/98 p-2.5 sm:p-2 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="flex items-start justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Gaya Bahasa Jawaban
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Ubah nada bicara AI — santai, ringkas, mendetail, formal, atau selalu Bahasa Indonesia.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup menu gaya bahasa"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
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
                  className={`flex min-h-[44px] sm:min-h-0 w-full items-start justify-between gap-2 rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-left transition-[background-color,transform,color] duration-150 active:scale-[0.99] ${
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
                    <Check className="nuvra-pop-in mt-0.5 h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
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
          className={`absolute left-0 right-0 sm:right-auto z-30 flex max-h-[min(26rem,62dvh)] flex-col sm:w-84 rounded-2xl border border-zinc-200/90 bg-white/98 p-2.5 sm:p-2 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="flex shrink-0 items-start justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <span className="block text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Keahlian Terpasang ({installedSkills.length})
              </span>
              <span className="mt-0.5 block text-[11px] text-zinc-500 dark:text-zinc-400">
                Ketuk skill untuk mengaktifkan atau menonaktifkan instruksi khusus di chat ini.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup menu skills"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeSkills.length > 0 && (
            <div className="mx-1 mb-1.5 flex shrink-0 items-center justify-between gap-2 rounded-xl bg-emerald-50/75 px-2.5 py-1.5 dark:bg-emerald-950/35">
              <span className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                {activeSkills.length} skill aktif di chat ini
              </span>
              <button
                type="button"
                onClick={onClearActiveSkills}
                className="inline-flex min-h-[30px] items-center rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-medium text-zinc-700 ring-1 ring-inset ring-zinc-200/80 transition-colors hover:bg-white hover:text-zinc-950 active:scale-95 dark:bg-zinc-900/80 dark:text-zinc-200 dark:ring-white/10 dark:hover:bg-zinc-900"
              >
                Matikan semua
              </button>
            </div>
          )}

          {installedSkills.length === 0 ? (
            <div className="px-3 py-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Belum ada skill terpasang. Buka Skill Library untuk memilih dan memasang keahlian.
            </div>
          ) : (
            <>
              {installedSkills.length > 5 && (
                <div className="shrink-0 p-1 pb-2">
                  <input
                    type="search"
                    value={skillSearch}
                    onChange={(e) => setSkillSearch(e.target.value)}
                    placeholder="Cari skill terpasang..."
                    aria-label="Filter installed skills"
                    className="min-h-[36px] sm:min-h-0 w-full rounded-xl sm:rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 sm:px-2.5 text-[13px] sm:text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
              )}
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
                {filteredInstalledSkills.length === 0 ? (
                  <div className="px-2.5 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    Tidak ada skill terpasang yang cocok.
                  </div>
                ) : (
                  filteredInstalledSkills.map((skill) => {
                    const active = activeSkillIds.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => onToggleActiveSkill(skill.id)}
                        className={`flex min-h-[46px] sm:min-h-0 w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-left transition-[background-color,color,transform] duration-150 active:scale-[0.985] ${
                          active
                            ? 'bg-emerald-50/85 text-zinc-950 ring-1 ring-inset ring-emerald-500/25 dark:bg-emerald-950/35 dark:text-white dark:ring-emerald-400/25'
                            : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold">{skill.name}</div>
                          <div className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {skill.source} · {skill.category}
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors ${
                            active
                              ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-zinc-950'
                              : 'border border-zinc-300/90 bg-white/80 dark:border-zinc-700 dark:bg-zinc-900/60'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </>
          )}

          <div className="mt-1.5 shrink-0 border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setOpenMenu('none');
                onOpenSkillLibrary();
              }}
              className="flex min-h-[42px] sm:min-h-0 w-full items-center justify-between rounded-xl bg-emerald-50/65 px-3 py-2.5 sm:px-2.5 sm:py-2 text-xs font-semibold text-emerald-700 transition-colors hover:bg-emerald-100/80 active:scale-[0.99] dark:bg-emerald-950/30 dark:text-emerald-300 dark:hover:bg-emerald-950/55"
            >
              <span>Jelajahi &amp; Kelola Skill Library</span>
              <span aria-hidden="true">&rarr;</span>
            </button>
          </div>
        </div>
      )}

      {/* Quick Prompt Templates Popover */}
      {openMenu === 'prompts' && (
        <div
          role="dialog"
          aria-label="Template Prompt Siap Pakai"
          className={`absolute left-0 right-0 sm:right-auto z-30 flex max-h-[min(26rem,62dvh)] flex-col sm:w-84 rounded-2xl border border-zinc-200/90 bg-white/98 p-2.5 sm:p-2 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="flex shrink-0 items-start justify-between gap-2 px-2 py-1.5">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Template Prompt Siap Pakai
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Klik template untuk langsung mengisi kotak pesan, atau gabungkan dengan teks yang sedang Anda ketik.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup template prompt"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {text.trim().length > 0 && (
            <div className="mb-1.5 shrink-0 px-1">
              <button
                type="button"
                onClick={() => {
                  const raw = text.trim();
                  const nextText =
                    `Bantu kerjakan permintaan berikut dengan hasil maksimal. Jika ada detail penting yang belum jelas, ajukan 2–4 pertanyaan singkat lebih dulu lewat form interaktif:\n\n${raw}`;
                  setText(nextText);
                  setOpenMenu('none');
                  window.requestAnimationFrame(() => {
                    textareaRef.current?.focus();
                    const len = nextText.length;
                    textareaRef.current?.setSelectionRange(len, len);
                  });
                }}
                className="flex min-h-[46px] sm:min-h-0 w-full items-start gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-50/75 px-3 py-2.5 sm:px-2.5 sm:py-2 text-left transition-[background-color,transform] duration-150 hover:bg-emerald-100/70 active:scale-[0.99] dark:border-emerald-400/25 dark:bg-emerald-950/35 dark:hover:bg-emerald-950/55"
              >
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                    Minta AI Klarifikasi Dulu
                  </div>
                  <div className="mt-0.5 text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                    Pertajam draf Anda agar AI menanyakan detail penting sebelum mengeksekusi.
                  </div>
                </div>
              </button>
            </div>
          )}

          {allPrompts.length > 5 && (
            <div className="shrink-0 p-1 pb-2">
              <input
                type="search"
                value={promptSearch}
                onChange={(e) => setPromptSearch(e.target.value)}
                placeholder="Cari template prompt..."
                aria-label="Cari template prompt"
                className="min-h-[36px] sm:min-h-0 w-full rounded-xl sm:rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 sm:px-2.5 text-[13px] sm:text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          )}

          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
            {filteredPrompts.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Tidak ada template yang cocok.
              </div>
            ) : (
              filteredPrompts.map((tpl) => {
                const isCustom = customPrompts.some((c) => c.id === tpl.id);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyPromptTemplate(tpl)}
                    className="flex min-h-[46px] sm:min-h-0 w-full items-start justify-between gap-2 rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-left text-zinc-700 transition-[background-color,transform,color] duration-150 hover:bg-zinc-50 hover:text-zinc-950 active:scale-[0.99] dark:text-zinc-300 dark:hover:bg-zinc-800/60 dark:hover:text-white"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold">
                        <span className="truncate">{tpl.title}</span>
                        <span className="shrink-0 font-normal text-[10px] text-zinc-400 dark:text-zinc-500">
                          · {isCustom ? 'Kustom' : tpl.category}
                        </span>
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {tpl.description}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {onOpenPromptLibrary && (
            <div className="mt-1.5 shrink-0 border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  setOpenMenu('none');
                  onOpenPromptLibrary();
                }}
                className="flex min-h-[42px] sm:min-h-0 w-full items-center justify-between rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-xs font-medium text-emerald-700 transition-colors hover:bg-zinc-100 dark:text-emerald-400 dark:hover:bg-zinc-800"
              >
                <span>Buka &amp; Kelola Prompt Library</span>
                <span aria-hidden="true">&rarr;</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Model Picker Popover */}
      {openMenu === 'model' && (
        <div
          role="dialog"
          aria-label="Pilih model AI"
          className={`absolute left-0 right-0 sm:left-auto sm:right-0 z-30 flex max-h-[min(26rem,62dvh)] flex-col sm:w-84 rounded-2xl border border-zinc-200/90 bg-white/98 p-2.5 sm:p-2 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.14)] backdrop-blur-xl dark:border-white/[0.09] dark:bg-[#1A1D21]/98 dark:shadow-[0_20px_50px_-12px_rgba(0,0,0,0.72)] ${popoverAnimClass}`}
        >
          <div className="flex shrink-0 items-start justify-between gap-2 px-2 py-1">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                Pilih Model AI
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Ikon otak untuk penalaran mendalam, ikon mata untuk membaca gambar.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenMenu('none')}
              aria-label="Tutup daftar model"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {models.length > 6 && (
            <div className="shrink-0 p-1 pb-1.5">
              <input
                type="search"
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Filter models, vision, reasoning..."
                aria-label="Filter models"
                className="min-h-[36px] sm:min-h-0 w-full rounded-xl sm:rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 sm:px-2.5 text-[13px] sm:text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          )}

          {(capabilityCounts.reasoning > 0 || capabilityCounts.vision > 0) && (
            <div
              role="tablist"
              aria-label="Filter models by capability"
              className="mb-1.5 flex shrink-0 items-center gap-1 overflow-x-auto no-scrollbar px-1"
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
                    className={`min-h-[34px] sm:min-h-0 rounded-lg sm:rounded-md px-2.5 py-1.5 sm:px-2 sm:py-1 text-xs sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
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
                    className={`flex min-h-[48px] sm:min-h-0 w-full items-start justify-between gap-2 rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-left transition-colors ${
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
            <div className="mt-1.5 shrink-0 border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={onRefreshModels}
                disabled={isRefreshingModels}
                className="flex min-h-[42px] sm:min-h-0 w-full items-center justify-between rounded-xl px-3 py-2.5 sm:px-2.5 sm:py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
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

      {/* Soft mode-aware ambient halo behind composer */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-x-0.5 inset-y-0 z-0 rounded-[22px] blur-md transition-opacity duration-500 ${haloClass}`}
      />

      {/* Main Composer Box with Animated Rim Shell */}
      <div
        className={`relative z-10 rounded-[20px] transition-[transform,box-shadow] duration-200 ${
          isDragging
            ? 'scale-[1.005] shadow-[0_12px_32px_-12px_rgba(16,185,129,0.28)]'
            : hasActiveRim
            ? 'shadow-[0_4px_20px_-8px_rgba(0,0,0,0.1)] dark:shadow-[0_10px_32px_-14px_rgba(0,0,0,0.75)]'
            : 'shadow-[0_2px_14px_-4px_rgba(0,0,0,0.08),0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.7)]'
        }`}
      >
      <div
        data-testid="composer-shell"
        data-effort={effortLevel}
        data-ai-mode={aiMode}
        data-generating={isGenerating ? 'true' : 'false'}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`nuvra-composer-shell ${rimClass}`}
      >
        <div
          className={`relative z-10 rounded-[18px] bg-white px-2.5 pt-2.5 pb-2 sm:px-3.5 sm:pt-3 sm:pb-2.5 transition-[background-color,box-shadow] duration-200 dark:bg-[#1A1D21] ${
            hasActiveRim
              ? 'ring-1 ring-inset ring-white/60 dark:ring-white/[0.06]'
              : 'ring-1 ring-inset ring-zinc-200 hover:ring-zinc-300 focus-within:ring-zinc-400/80 dark:ring-white/[0.09] dark:hover:ring-white/[0.15] dark:focus-within:ring-white/[0.22]'
          }`}
        >
          {igniteState && (
            <div
              key={igniteState.tick}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[18px]"
            >
              <div
                className={`nuvra-ignite-bar ${getIgniteGradientClass(igniteState.tone)}`}
              />
            </div>
          )}

          <div className="relative z-10">
        {activeSkills.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {activeSkills.map((skill) => (
              <button
                key={skill.id}
                type="button"
                onClick={() => onToggleActiveSkill(skill.id)}
                aria-label={`Deactivate skill ${skill.name}`}
                title={`Skill aktif: ${skill.name} (ketuk untuk matikan)`}
                className="nuvra-chip-in inline-flex min-h-[30px] items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50/75 pl-2.5 pr-1.5 py-1 text-[11px] sm:text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100/75 active:scale-[0.97] dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-300 dark:hover:bg-emerald-950/60 whitespace-nowrap"
              >
                <Blocks className="h-3 w-3 shrink-0" />
                <span className="max-w-[160px] truncate">{skill.name}</span>
                <span
                  aria-hidden="true"
                  className="inline-flex h-5 w-5 sm:h-4 sm:w-4 shrink-0 items-center justify-center rounded-md bg-emerald-600/12 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200"
                >
                  <X className="h-3 w-3" />
                </span>
              </button>
            ))}
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mb-2.5 flex flex-wrap gap-2">
            {attachments.map((file) => (
              <div
                key={file.id}
                className="nuvra-chip-in flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 pl-2.5 pr-1.5 py-1.5 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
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
                {file.storage === 'cpanel' && (
                  <Cloud
                    className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-label="Stored on cPanel"
                  />
                )}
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
                    className="inline-flex h-8 w-8 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-emerald-700 active:scale-95 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-emerald-400 shrink-0"
                  >
                    {ocrBusyId === file.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <ScanText className="h-3.5 w-3.5" />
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
                  className="inline-flex h-8 w-8 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/80 hover:text-zinc-900 active:scale-95 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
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
                className="inline-flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {fileError && (
          <div
            role="alert"
            className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
          >
            <span className="pt-0.5">{fileError}</span>
            <button
              type="button"
              onClick={() => setFileError(null)}
              aria-label="Dismiss attachment error"
              className="inline-flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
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
          placeholder={centered ? 'How can I help you today?' : 'Ask a follow-up…'}
          aria-label="Message prompt"
          className={`max-h-[200px] sm:max-h-[220px] w-full resize-none bg-transparent px-1.5 py-1 text-[13.5px] sm:text-[15px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 dark:placeholder:text-zinc-500 ${
            centered ? 'min-h-[56px] sm:min-h-[68px]' : 'min-h-[32px] sm:min-h-[34px]'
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

        <div className="mt-2 space-y-1.5 border-t border-zinc-100/90 pt-2 dark:border-white/[0.06]">
          {/* Row 1: AI Configuration Controls (single horizontal strip so composer height never jumps) */}
          <div className="flex flex-nowrap items-center gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'mode' ? 'none' : 'mode'))
              }
              aria-label={`AI mode: ${activeAiMode.name}`}
              aria-expanded={openMenu === 'mode'}
              title={`Mode AI (${activeAiMode.name}) — Pilih cara kerja AI: standar, coding, riset, atau cek ulang otomatis`}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                aiMode !== 'standard'
                  ? activeModeVisual.buttonActiveClass
                  : openMenu === 'mode'
                  ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              <span
                key={activeAiMode.id}
                className="nuvra-pop-in inline-flex items-center gap-1"
              >
                <ActiveModeIcon
                  className={`h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 ${
                    aiMode === 'self-improve' && isGenerating
                      ? 'nuvra-spin-slow'
                      : aiMode === 'research' && isGenerating
                      ? 'nuvra-compass-seek'
                      : aiMode !== 'standard'
                      ? 'opacity-100'
                      : 'opacity-80'
                  }`}
                />
                <span
                  className={`hidden sm:inline font-normal ${
                    aiMode !== 'standard'
                      ? 'opacity-70'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  Mode:
                </span>
                <span>{activeAiMode.shortLabel}</span>
              </span>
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
                  ? `Kedalaman Berpikir (${activeEffort.name}) — Low untuk cepat, High/Max untuk jawaban teliti & panjang`
                  : `Kedalaman Jawaban (${activeEffort.name}) — Atur seberapa ringkas atau detail jawaban AI`
              }
              className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 whitespace-nowrap shrink-0 ${
                isMaxEffort
                  ? 'nuvra-sheen-max bg-gradient-to-r from-amber-100/90 via-amber-50 to-emerald-50/80 font-semibold text-amber-950 ring-1 ring-inset ring-amber-400/55 hover:from-amber-100 hover:to-emerald-50 focus-visible:ring-amber-500 dark:from-amber-500/18 dark:via-amber-400/12 dark:to-emerald-500/14 dark:text-amber-200 dark:ring-amber-400/35'
                  : isHighEffort
                  ? 'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 focus-visible:ring-emerald-600 dark:bg-emerald-400/12 dark:text-emerald-300 dark:hover:bg-emerald-400/18'
                  : effortLevel !== 'medium' || openMenu === 'effort'
                  ? 'bg-zinc-100 text-zinc-900 focus-visible:ring-emerald-600 dark:bg-white/[0.08] dark:text-zinc-100'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
              }`}
            >
              <span
                key={activeEffort.id}
                className="nuvra-pop-in relative z-10 inline-flex items-center gap-1"
              >
                <EffortMeter
                  level={effortLevel}
                  animated={isMaxEffort || (isHighEffort && isGenerating)}
                />
                <span
                  className={`hidden sm:inline font-normal ${
                    isMaxEffort
                      ? 'text-amber-800/80 dark:text-amber-200/80'
                      : isHighEffort
                      ? 'text-emerald-700/75 dark:text-emerald-300/75'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  Effort:
                </span>
                <span>{activeEffort.name}</span>
                {isMaxEffort && (
                  <Zap
                    className="h-3 w-3 shrink-0 fill-amber-500 text-amber-600 dark:fill-amber-400 dark:text-amber-300"
                    aria-hidden="true"
                  />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'style' ? 'none' : 'style'))
              }
              aria-label={`Response style: ${activeStyle.name}`}
              aria-expanded={openMenu === 'style'}
              title={`Gaya Bahasa (${activeStyle.name}) — Ubah nada bicara AI (ringkas, detail, formal, atau Bahasa Indonesia)`}
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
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
                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform,box-shadow] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                  modelCapabilities.reasoningMode === 'always'
                    ? 'cursor-default bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-400/20'
                    : extendedThinking
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-500/20 hover:bg-emerald-100/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-400/20 dark:hover:bg-emerald-950/70'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                <span
                  key={thinkSwitchTick}
                  className={
                    thinkSwitchTick > 0
                      ? 'nuvra-pop-in inline-flex items-center gap-1'
                      : 'inline-flex items-center gap-1'
                  }
                >
                  <Brain
                    className={`h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 ${
                      isThinkingActive && isGenerating ? 'nuvra-brain-breathe' : ''
                    }`}
                  />
                  <span>
                    {modelCapabilities.reasoningMode === 'always' ? 'Reasoning' : 'Thinking'}
                  </span>
                  {modelCapabilities.reasoningMode === 'always' && (
                    <Lock className="h-2.5 w-2.5 opacity-70 shrink-0" aria-hidden="true" />
                  )}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setOpenMenu((m) => (m === 'skills' ? 'none' : 'skills'))
              }
              aria-label="Select active skills"
              aria-expanded={openMenu === 'skills'}
              title="Keahlian Tambahan (Skills) — Aktifkan keahlian khusus untuk membantu tugas di chat ini"
              className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${
                activeSkills.length > 0 || openMenu === 'skills'
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-400/20'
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
                    ? `Attach PDF, DOCX, XLSX, PPTX, ZIP, code, or image up to ${MAX_UPLOAD_LABEL}${cpanelUploadEnabled ? ' (saved to cPanel)' : ''} — or paste with Ctrl+V`
                    : `Attach PDF, DOCX, XLSX, PPTX, ZIP, or code up to ${MAX_UPLOAD_LABEL}${cpanelUploadEnabled ? ' (saved to cPanel)' : ''} — switch to a Vision model for images`
                }
                className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 shrink-0"
              >
                {isReadingFiles ? (
                  <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Paperclip className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                )}
              </button>

              {modelCapabilities.supportsVision && (
                <button
                  type="button"
                  disabled={isReadingFiles}
                  onClick={() => imageInputRef.current?.click()}
                  aria-label="Attach image for vision analysis"
                  title={`Attach image up to ${MAX_UPLOAD_LABEL}${cpanelUploadEnabled ? ' (saved to cPanel)' : ''} — or paste with Ctrl+V`}
                  className="inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-sky-600 transition-colors hover:bg-sky-50 hover:text-sky-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 dark:text-sky-400 dark:hover:bg-sky-950/50 dark:hover:text-sky-300 shrink-0"
                >
                  <ImagePlus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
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
                    <MicOff className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  ) : (
                    <Mic className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  )}
                </button>
              )}

              {onToggleWebSearch && (() => {
                const resolvedWebMode: WebSearchMode =
                  webSearchMode ?? (webSearchEnabled ? 'on' : 'auto');
                const modeLabel =
                  resolvedWebMode === 'auto'
                    ? 'Auto'
                    : resolvedWebMode === 'on'
                    ? 'On'
                    : 'Off';
                const modeAria =
                  resolvedWebMode === 'auto'
                    ? 'Web search: Auto (AI decides when to search)'
                    : resolvedWebMode === 'on'
                    ? 'Web search: Always on'
                    : 'Web search: Off';
                const modeTitle =
                  resolvedWebMode === 'auto'
                    ? 'Pencarian Web: Auto — AI otomatis mencari info terbaru di internet saat butuh (klik untuk Selalu Aktif)'
                    : resolvedWebMode === 'on'
                    ? 'Pencarian Web: Selalu Aktif — Setiap pertanyaan akan mencari info terbaru di internet (klik untuk Matikan)'
                    : 'Pencarian Web: Mati — AI menjawab tanpa mencari ke internet (klik untuk aktifkan Auto)';
                const modeClass =
                  resolvedWebMode === 'on'
                    ? 'bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/18 dark:bg-emerald-400/14 dark:text-emerald-300 dark:hover:bg-emerald-400/20'
                    : resolvedWebMode === 'auto'
                    ? 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
                    : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-white/[0.06] dark:hover:text-zinc-300';
                return (
                  <>
                    <span
                      aria-hidden="true"
                      className="mx-0.5 hidden h-3.5 w-px shrink-0 bg-zinc-200/80 sm:inline-block dark:bg-white/[0.08]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setWebSwitchTick((t) => t + 1);
                        onToggleWebSearch();
                      }}
                      aria-label={modeAria}
                      title={modeTitle}
                      className={`inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 whitespace-nowrap shrink-0 ${modeClass}`}
                    >
                      <span
                        key={webSwitchTick}
                        className={
                          webSwitchTick > 0
                            ? 'nuvra-pop-in inline-flex items-center gap-1 sm:gap-1.5'
                            : 'inline-flex items-center gap-1 sm:gap-1.5'
                        }
                      >
                        <Globe
                          className={`h-3.5 w-3.5 shrink-0 ${
                            resolvedWebMode !== 'off'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : ''
                          } ${webSwitchTick > 0 ? 'nuvra-spin-once' : ''}`}
                        />
                        <span>Web · {modeLabel}</span>
                      </span>
                    </button>
                  </>
                );
              })()}

              <button
                type="button"
                disabled={isGenerating}
                onClick={() =>
                  setOpenMenu((m) => (m === 'prompts' ? 'none' : 'prompts'))
                }
                aria-label="Pilih template prompt"
                aria-expanded={openMenu === 'prompts'}
                title="Template Prompt — Pilih contoh perintah siap pakai atau rapikan draf Anda"
                className={`inline-flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 rounded-lg px-2 text-[11px] sm:text-xs font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50 whitespace-nowrap shrink-0 ${
                  openMenu === 'prompts'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-500/20 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-400/20'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden sm:inline">Prompt</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setOpenMenu((m) => (m === 'params' ? 'none' : 'params'))
                }
                aria-label="Adjust model parameters"
                aria-expanded={openMenu === 'params'}
                title="Pengaturan Lanjutan AI (instruksi khusus, kreativitas, dan panjang jawaban)"
                className={`inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg transition-[background-color,color,transform] duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 shrink-0 ${
                  openMenu === 'params'
                    ? 'bg-zinc-100 text-emerald-600 dark:bg-zinc-800 dark:text-emerald-400'
                    : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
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
                className="inline-flex h-7 sm:h-8 min-w-0 max-w-[128px] sm:max-w-[225px] items-center gap-1 sm:gap-1.5 rounded-lg px-2 sm:px-2.5 text-[11px] sm:text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white whitespace-nowrap"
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
                <ChevronDown
                  className={`h-3.5 w-3.5 text-zinc-400 shrink-0 transition-transform duration-200 ${
                    openMenu === 'model' ? 'rotate-180 text-zinc-600 dark:text-zinc-200' : ''
                  }`}
                />
              </button>

              {isGenerating ? (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="Stop generating"
                  className={`nuvra-stop-ring nuvra-pop-in inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-zinc-900 text-white transition-[background-color,transform] duration-150 hover:bg-zinc-700 active:scale-95 focus-visible:outline-none focus-visible:ring-2 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200 shrink-0 ${
                    isMaxEffort
                      ? 'nuvra-stop-ring-max focus-visible:ring-amber-500'
                      : 'focus-visible:ring-emerald-600'
                  }`}
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={!canSend}
                  aria-label="Send message"
                  className={`group inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-white transition-[background-color,transform,color,box-shadow] duration-150 active:scale-95 disabled:cursor-not-allowed disabled:bg-zinc-200/80 disabled:text-zinc-400 disabled:shadow-none focus-visible:outline-none focus-visible:ring-2 dark:disabled:bg-white/[0.07] dark:disabled:text-zinc-600 shrink-0 ${
                    isMaxEffort
                      ? 'bg-amber-600 shadow-2xs hover:bg-amber-700 focus-visible:ring-amber-500 dark:bg-amber-400 dark:text-zinc-950 dark:hover:bg-amber-300'
                      : 'bg-emerald-600 shadow-2xs hover:bg-emerald-700 focus-visible:ring-emerald-600'
                  }`}
                >
                  <ArrowUp className="h-4 w-4 transition-transform duration-150 group-enabled:group-hover:-translate-y-0.5" />
                </button>
              )}
            </div>
          </div>
        </div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

type ComposerTone = 'max' | 'emerald' | 'indigo' | 'teal' | 'sky';

function getIgniteGradientClass(tone: ComposerTone): string {
  switch (tone) {
    case 'max':
      return 'bg-gradient-to-r from-transparent via-amber-400/25 to-transparent dark:via-amber-300/18';
    case 'indigo':
      return 'bg-gradient-to-r from-transparent via-indigo-400/20 to-transparent dark:via-indigo-300/15';
    case 'teal':
      return 'bg-gradient-to-r from-transparent via-teal-400/20 to-transparent dark:via-teal-300/15';
    case 'sky':
      return 'bg-gradient-to-r from-transparent via-sky-400/20 to-transparent dark:via-sky-300/15';
    default:
      return 'bg-gradient-to-r from-transparent via-emerald-400/20 to-transparent dark:via-emerald-300/15';
  }
}

function getAiModeVisual(modeId: AiModeId) {
  switch (modeId) {
    case 'self-improve':
      return {
        Icon: RefreshCw,
        tone: 'emerald' as ComposerTone,
        rimClass: 'nuvra-rim-emerald',
        haloClass:
          'opacity-30 bg-gradient-to-r from-emerald-400/18 via-teal-300/10 to-emerald-400/14 dark:from-emerald-400/15 dark:via-teal-400/8 dark:to-emerald-400/12',
        focusRingClass: 'focus-within:ring-2 focus-within:ring-emerald-600/20',
        buttonActiveClass:
          'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:bg-emerald-400/12 dark:text-emerald-300 dark:hover:bg-emerald-400/18',
        popoverActiveClass:
          'bg-emerald-50/85 text-zinc-950 dark:bg-emerald-950/35 dark:text-white',
        iconBadgeActiveClass:
          'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300',
        checkClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'agentic-code':
      return {
        Icon: Terminal,
        tone: 'indigo' as ComposerTone,
        rimClass: 'nuvra-rim-indigo',
        haloClass:
          'opacity-30 bg-gradient-to-r from-indigo-400/18 via-blue-300/10 to-indigo-500/14 dark:from-indigo-400/15 dark:via-blue-400/8 dark:to-indigo-500/12',
        focusRingClass: 'focus-within:ring-2 focus-within:ring-indigo-500/20',
        buttonActiveClass:
          'bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:bg-indigo-400/14 dark:text-indigo-300 dark:hover:bg-indigo-400/20',
        popoverActiveClass:
          'bg-indigo-50/85 text-zinc-950 dark:bg-indigo-950/40 dark:text-white',
        iconBadgeActiveClass:
          'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300',
        checkClass: 'text-indigo-600 dark:text-indigo-400',
      };
    case 'architect':
      return {
        Icon: Layers,
        tone: 'teal' as ComposerTone,
        rimClass: 'nuvra-rim-teal',
        haloClass:
          'opacity-30 bg-gradient-to-r from-teal-400/18 via-emerald-300/10 to-teal-500/14 dark:from-teal-400/15 dark:via-emerald-400/8 dark:to-teal-500/12',
        focusRingClass: 'focus-within:ring-2 focus-within:ring-teal-600/20',
        buttonActiveClass:
          'bg-teal-500/10 text-teal-800 hover:bg-teal-500/15 dark:bg-teal-400/14 dark:text-teal-300 dark:hover:bg-teal-400/20',
        popoverActiveClass:
          'bg-teal-50/85 text-zinc-950 dark:bg-teal-950/40 dark:text-white',
        iconBadgeActiveClass:
          'bg-teal-100 text-teal-700 dark:bg-teal-900/60 dark:text-teal-300',
        checkClass: 'text-teal-600 dark:text-teal-400',
      };
    case 'research':
      return {
        Icon: Compass,
        tone: 'sky' as ComposerTone,
        rimClass: 'nuvra-rim-sky',
        haloClass:
          'opacity-30 bg-gradient-to-r from-sky-400/18 via-teal-300/10 to-emerald-400/14 dark:from-sky-400/15 dark:via-teal-400/8 dark:to-emerald-400/12',
        focusRingClass: 'focus-within:ring-2 focus-within:ring-sky-500/20',
        buttonActiveClass:
          'bg-sky-500/10 text-sky-800 hover:bg-sky-500/15 dark:bg-sky-400/14 dark:text-sky-300 dark:hover:bg-sky-400/20',
        popoverActiveClass:
          'bg-sky-50/85 text-zinc-950 dark:bg-sky-950/40 dark:text-white',
        iconBadgeActiveClass:
          'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300',
        checkClass: 'text-sky-600 dark:text-sky-400',
      };
    default:
      return {
        Icon: Cpu,
        tone: 'emerald' as ComposerTone,
        rimClass: '',
        haloClass: 'opacity-0',
        focusRingClass: 'focus-within:ring-2 focus-within:ring-emerald-600/15',
        buttonActiveClass:
          'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100',
        popoverActiveClass:
          'bg-zinc-100 text-zinc-950 dark:bg-zinc-800 dark:text-white',
        iconBadgeActiveClass:
          'bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-100',
        checkClass: 'text-emerald-600 dark:text-emerald-400',
      };
  }
}

const EFFORT_BAR_HEIGHTS = ['h-1', 'h-1.5', 'h-2.5', 'h-3'] as const;
const EFFORT_BAR_DELAYS = [
  'nuvra-bar-delay-1',
  'nuvra-bar-delay-2',
  'nuvra-bar-delay-3',
  'nuvra-bar-delay-4',
] as const;

function EffortMeter({
  level,
  animated = false,
}: {
  level: EffortLevel;
  animated?: boolean;
}) {
  const filledCount =
    level === 'max' ? 4 : level === 'high' ? 3 : level === 'medium' ? 2 : 1;
  const activeColor =
    level === 'max'
      ? 'bg-amber-600 dark:bg-amber-400'
      : level === 'high'
      ? 'bg-emerald-600 dark:bg-emerald-400'
      : 'bg-zinc-600 dark:bg-zinc-300';

  return (
    <span
      aria-hidden="true"
      className="inline-flex h-3.5 items-end gap-[1.5px] shrink-0"
    >
      {EFFORT_BAR_HEIGHTS.map((heightClass, idx) => {
        const lit = idx < filledCount;
        return (
          <span
            key={heightClass}
            className={`w-[2px] rounded-[1px] transition-[background-color,opacity,transform] duration-200 ${heightClass} ${
              lit
                ? `${activeColor} ${
                    animated ? `nuvra-bar-charge ${EFFORT_BAR_DELAYS[idx]}` : ''
                  }`
                : 'bg-zinc-300/90 dark:bg-zinc-600/80'
            }`}
          />
        );
      })}
    </span>
  );
}

const MAX_RAW_IMAGE_BYTES = MAX_UPLOAD_FILE_BYTES;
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
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(`Browser canvas unavailable to process ${file.name}.`);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      const mimeType = 'image/jpeg';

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
      canvas.width = 0;
      canvas.height = 0;
    }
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
