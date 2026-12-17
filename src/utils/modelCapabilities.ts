import type {
  CapabilitySource,
  Conversation,
  EffortLevel,
  ModelCapabilityOverride,
  ModelCapabilityOverrides,
  NvidiaModel,
  ReasoningMode,
  ReasoningProtocol,
} from '../types/chat';

export interface RawModelMetadata {
  id?: unknown;
  max_model_len?: unknown;
  context_length?: unknown;
  context_window?: unknown;
  input_modalities?: unknown;
  modalities?: unknown;
  architecture?: {
    input_modalities?: unknown;
    modality?: unknown;
  } | null;
  capabilities?: {
    vision?: unknown;
    image?: unknown;
    multimodal?: unknown;
    reasoning?: unknown;
    thinking?: unknown;
  } | null;
  supported_parameters?: unknown;
  supports_vision?: unknown;
  supports_reasoning?: unknown;
  vision?: unknown;
  reasoning?: unknown;
  tags?: unknown;
}

export interface ResolvedModelCapabilities {
  supportsReasoning: boolean;
  reasoningMode: ReasoningMode;
  reasoningProtocol: ReasoningProtocol;
  supportsVision: boolean;
  contextWindow?: string;
  capabilitySource: CapabilitySource;
  hasOverride: boolean;
}

export interface ModelSwitchPatch {
  extendedThinking: boolean;
  maxTokens: number;
  summary: string;
}

export interface ReasoningPayloadExtras {
  reasoning_effort?: 'low' | 'medium' | 'high';
  chat_template_kwargs?: {
    enable_thinking?: boolean;
    thinking?: boolean;
  };
  systemDirective?: string;
}

const VISION_PARSE_MODEL_RE = /(nemoretriever-parse|nemotron-.*parse|deepseek-ocr)/i;

const NON_CHAT_UTILITY_RE =
  /(embedding|embed-|nv-embed|nv-rerank|rerank|\bbge-|\be5-|retriever-qa|whisper|parakeet|canary|\btts\b|fastpitch|hifigan|riva-|safety|guard|reward|shieldgemma|sdxl|stable-diffusion|flux|cosmos-predict|cosmos-transfer|diffdock|esmfold|alphafold|molmim)/i;

const EXPLICIT_TEXT_ONLY_RE =
  /((^|\/)gemma-3-1b(?:-|$)|text-only|qwen3\.5-coder)/i;

const VISION_MODEL_ID_RE =
  /(vision|\bvl\b|-vl(?:-|$)|\bvlm\b|-vlm(?:-|$)|multimodal|pixtral|llava|neva|kosmos|internvl|paligemma|phi-3(?:\.5)?-vision|phi-4-multimodal|llama-3\.2-\d+b-vision|llama-4(?:-|$)|gemma-3(?:n|-\d+b)|gemma-4(?:-|$)|mistral-small-3\.[1-9]|mistral-(?:medium|large)-3|ministral-3|kimi-k(?:2\.[5-9]|3)|qwen2(?:\.5)?-vl|qwen3(?:\.[0-9]+)?-vl|qwen3\.5(?:-|$)|\bqvq\b|glm-?(?:4(?:\.[0-9]+)?|5)v(?:-|$)|fuyu|deplot|\bvila\b|nvila|aya-vision|minicpm-v|florence|molmo|idefics|smolvlm|step-1[vo]|step-3(?:-|$)|interns1|pix2struct)/i;

const EXPLICIT_NON_REASONING_RE =
  /(qwen3(?:\.[0-9]+)?-(?:next-)?[a-z0-9.-]*-instruct(?:-|$)|qwen3(?:\.[0-9]+)?-(?:vl|omni)-[a-z0-9.-]*-instruct(?:-|$)|qwen3(?:\.[0-9]+)?-coder(?:-|$)|nemotron-4-340b|llama-3\.1-nemotron-70b-instruct|llama-3\.1-nemotron-51b-instruct)/i;

const ALWAYS_REASONING_NATIVE_RE =
  /(deepseek-r1|r1-distill|deepseek-reasoner|\bqwq\b|\bqvq\b|thinking|phi-4-(?:mini-)?reasoning|magistral|marco-o1|skywork-o1|openreasoner|nemotron-[a-z0-9.-]*-reasoning|step-r1|minimax-m1|hunyuan-t1|seed-thinking|reasoner(?:-|$))/i;

const ALWAYS_REASONING_EFFORT_RE = /(^|\/)o(?:1|3|4-mini)(?:-|$)/i;

const TOGGLE_GPT_OSS_RE = /(^|\/)gpt-oss(?:-|$)/i;
const TOGGLE_THINKING_KWARG_RE =
  /(deepseek-v(?:3\.[1-9]|4)|kimi-k(?:2\.[5-9]|3))/i;
const TOGGLE_SLASH_THINK_RE =
  /nvidia\/nemotron-nano-(?:9b|12b)-v2/i;
const TOGGLE_NEMOTRON_SYSTEM_RE =
  /nvidia\/llama-3\.(?:1|3)-nemotron-(?:ultra|super)|nvidia\/llama-3\.1-nemotron-nano-(?:4b|8b)-v1/i;
const TOGGLE_ENABLE_THINKING_RE =
  /(nvidia\/nemotron-[34](?:\.[0-9]+)?(?:-|$)|(^|\/)qwen(?:3(?:\.[0-9]+)?|4(?:\.[0-9]+)?)(?:-|$)|glm-?(?:4\.[5-9]|5(?:\.[0-9]+)?)v?(?:-|$)|minimax-m[2-9]|granite-3\.3|deepcogito|cogito-v[12]|seed-oss|step-3\.5|interns1)/i;

const PREFERRED_VISION_PATTERNS: RegExp[] = [
  /llama-4-maverick/i,
  /llama-4-scout/i,
  /llama-3\.2-90b-vision/i,
  /nemotron-nano-12b-v2-vl/i,
  /nemotron-3\.5-.*-vl/i,
  /qwen3(?:\.[0-9]+)?-vl/i,
  /qwen2\.5-vl-72b/i,
  /pixtral-large/i,
  /gemma-3-27b/i,
  /llama-3\.2-11b-vision/i,
];

function toLowerStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function readOptionalBool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function formatContextWindow(tokens: unknown): string | undefined {
  const num = typeof tokens === 'number' ? tokens : Number(tokens);
  if (!Number.isFinite(num) || num < 1024) return undefined;
  if (num >= 1_000_000) {
    const millions = num % 1_048_576 === 0 ? num / 1_048_576 : num / 1_000_000;
    const rounded = Number.isInteger(millions) ? String(millions) : millions.toFixed(1).replace(/\.0$/, '');
    return `${rounded}M`;
  }
  const binaryK = num / 1024;
  if (Number.isInteger(binaryK) && binaryK >= 2) {
    return `${binaryK}K`;
  }
  const decimalK = Math.round(num / 1000);
  return `${Math.max(1, decimalK)}K`;
}

export function isVisionModelId(modelId: string): boolean {
  const id = modelId.trim();
  if (!id) return false;
  if (VISION_PARSE_MODEL_RE.test(id)) return true;
  if (EXPLICIT_TEXT_ONLY_RE.test(id)) return false;
  if (NON_CHAT_UTILITY_RE.test(id)) return false;
  return VISION_MODEL_ID_RE.test(id);
}

export function resolveReasoningSpec(modelId: string): {
  mode: ReasoningMode;
  protocol: ReasoningProtocol;
} {
  const id = modelId.trim();
  if (!id) return { mode: 'none', protocol: 'none' };
  if (NON_CHAT_UTILITY_RE.test(id) || VISION_PARSE_MODEL_RE.test(id)) {
    return { mode: 'none', protocol: 'none' };
  }
  if (EXPLICIT_NON_REASONING_RE.test(id)) {
    return { mode: 'none', protocol: 'none' };
  }
  if (ALWAYS_REASONING_EFFORT_RE.test(id)) {
    return { mode: 'always', protocol: 'reasoning-effort' };
  }
  if (ALWAYS_REASONING_NATIVE_RE.test(id)) {
    return { mode: 'always', protocol: 'native' };
  }
  if (TOGGLE_GPT_OSS_RE.test(id)) {
    return { mode: 'toggle', protocol: 'reasoning-effort' };
  }
  if (TOGGLE_THINKING_KWARG_RE.test(id)) {
    return { mode: 'toggle', protocol: 'thinking' };
  }
  if (TOGGLE_SLASH_THINK_RE.test(id)) {
    return { mode: 'toggle', protocol: 'slash-think' };
  }
  if (TOGGLE_NEMOTRON_SYSTEM_RE.test(id)) {
    return { mode: 'toggle', protocol: 'nemotron-system' };
  }
  if (TOGGLE_ENABLE_THINKING_RE.test(id)) {
    return { mode: 'toggle', protocol: 'enable-thinking' };
  }
  return { mode: 'none', protocol: 'none' };
}

function extractMetadataSignals(metadata?: RawModelMetadata | null): {
  vision?: boolean;
  reasoning?: boolean;
  reasoningProtocolHint?: ReasoningProtocol;
  contextWindow?: string;
} {
  if (!metadata || typeof metadata !== 'object') return {};

  const contextWindow = formatContextWindow(
    metadata.max_model_len ?? metadata.context_length ?? metadata.context_window
  );

  let vision =
    readOptionalBool(metadata.capabilities?.vision) ??
    readOptionalBool(metadata.capabilities?.image) ??
    readOptionalBool(metadata.capabilities?.multimodal) ??
    readOptionalBool(metadata.supports_vision) ??
    readOptionalBool(metadata.vision);

  const modalities = [
    ...toLowerStringArray(metadata.input_modalities),
    ...toLowerStringArray(metadata.architecture?.input_modalities),
    ...toLowerStringArray(metadata.modalities),
  ];
  if (vision === undefined && modalities.length > 0) {
    vision = modalities.some(
      (m) => m === 'image' || m === 'vision' || m === 'multimodal' || m === 'video'
    );
  }
  if (vision === undefined && typeof metadata.architecture?.modality === 'string') {
    const mod = metadata.architecture.modality.toLowerCase();
    const inputSide = mod.split('->')[0] || mod;
    if (inputSide.includes('image') || inputSide.includes('vision') || inputSide.includes('video')) {
      vision = true;
    } else if (inputSide === 'text') {
      vision = false;
    }
  }

  const tags = toLowerStringArray(metadata.tags);
  if (vision === undefined && tags.length > 0) {
    if (tags.some((t) => t === 'vision' || t === 'vlm' || t === 'multimodal')) {
      vision = true;
    }
  }

  let reasoning =
    readOptionalBool(metadata.capabilities?.reasoning) ??
    readOptionalBool(metadata.capabilities?.thinking) ??
    readOptionalBool(metadata.supports_reasoning) ??
    readOptionalBool(metadata.reasoning);

  let reasoningProtocolHint: ReasoningProtocol | undefined;
  const supportedParams = toLowerStringArray(metadata.supported_parameters);
  if (supportedParams.includes('reasoning_effort')) {
    reasoningProtocolHint = 'reasoning-effort';
    if (reasoning === undefined) reasoning = true;
  } else if (
    reasoning === undefined &&
    supportedParams.some((p) => p === 'reasoning' || p === 'include_reasoning')
  ) {
    reasoning = true;
  }

  if (reasoning === undefined && tags.length > 0) {
    if (tags.some((t) => t === 'reasoning' || t === 'thinking')) {
      reasoning = true;
    }
  }

  return { vision, reasoning, reasoningProtocolHint, contextWindow };
}

export function resolveModelCapabilities(
  modelOrId: NvidiaModel | string | undefined,
  metadata?: RawModelMetadata | null,
  override?: ModelCapabilityOverride
): ResolvedModelCapabilities {
  const model = typeof modelOrId === 'object' ? modelOrId : undefined;
  const id = typeof modelOrId === 'string' ? modelOrId : model?.id || '';

  const heuristicReasoning = resolveReasoningSpec(id);
  const heuristicVision = isVisionModelId(id);

  let supportsVision = heuristicVision;
  let reasoningMode: ReasoningMode = heuristicReasoning.mode;
  let reasoningProtocol: ReasoningProtocol = heuristicReasoning.protocol;
  let capabilitySource: CapabilitySource = 'heuristic';

  if (model && model.capabilitySource === 'catalog') {
    supportsVision = Boolean(model.supportsVision);
    reasoningMode = model.reasoningMode ?? (model.supportsReasoning ? 'toggle' : 'none');
    reasoningProtocol = model.reasoningProtocol ?? heuristicReasoning.protocol;
    capabilitySource = 'catalog';
  } else if (model && model.capabilitySource === 'metadata') {
    if (typeof model.supportsVision === 'boolean') supportsVision = model.supportsVision;
    if (model.reasoningMode) reasoningMode = model.reasoningMode;
    else if (typeof model.supportsReasoning === 'boolean') {
      reasoningMode = model.supportsReasoning
        ? heuristicReasoning.mode === 'always'
          ? 'always'
          : 'toggle'
        : 'none';
    }
    if (model.reasoningProtocol) reasoningProtocol = model.reasoningProtocol;
    capabilitySource = 'metadata';
  }

  const meta = extractMetadataSignals(metadata);
  let usedMetadataCapability = false;
  if (meta.vision !== undefined) {
    supportsVision = meta.vision;
    usedMetadataCapability = true;
  }
  if (meta.reasoning !== undefined) {
    if (meta.reasoning) {
      if (reasoningMode === 'none') {
        reasoningMode = 'toggle';
      }
      if (reasoningProtocol === 'none' && meta.reasoningProtocolHint) {
        reasoningProtocol = meta.reasoningProtocolHint;
      }
    } else {
      reasoningMode = 'none';
      reasoningProtocol = 'none';
    }
    usedMetadataCapability = true;
  }
  if (usedMetadataCapability) {
    capabilitySource = 'metadata';
  }

  let hasOverride = false;
  if (override && typeof override.supportsVision === 'boolean') {
    supportsVision = override.supportsVision;
    hasOverride = true;
  }
  if (override && typeof override.supportsReasoning === 'boolean') {
    if (override.supportsReasoning) {
      if (reasoningMode === 'none') {
        reasoningMode = 'toggle';
        reasoningProtocol = 'none';
      }
    } else {
      reasoningMode = 'none';
      reasoningProtocol = 'none';
    }
    hasOverride = true;
  }

  return {
    supportsReasoning: reasoningMode !== 'none',
    reasoningMode,
    reasoningProtocol,
    supportsVision,
    contextWindow: meta.contextWindow,
    capabilitySource,
    hasOverride,
  };
}

export function deriveModelSpeedTag(
  caps: Pick<ResolvedModelCapabilities, 'supportsReasoning' | 'supportsVision'>,
  fallback = 'Live'
): string {
  if (caps.supportsVision && caps.supportsReasoning) return 'Vision · Reasoning';
  if (caps.supportsReasoning) return 'Reasoning';
  if (caps.supportsVision) return 'Vision';
  return fallback;
}

export function enrichModel(
  model: NvidiaModel,
  metadata?: RawModelMetadata | null
): NvidiaModel {
  const caps = resolveModelCapabilities(model, metadata);
  const contextWindow =
    caps.contextWindow && (!model.contextWindow || model.contextWindow === 'Live')
      ? caps.contextWindow
      : model.contextWindow || caps.contextWindow || 'Live';
  const baseTag =
    model.speedTag &&
    model.speedTag !== 'Live' &&
    model.speedTag !== 'Vision' &&
    model.speedTag !== 'Reasoning' &&
    model.speedTag !== 'Vision · Reasoning'
      ? model.speedTag
      : 'Live';

  return {
    ...model,
    contextWindow,
    supportsReasoning: caps.supportsReasoning,
    reasoningMode: caps.reasoningMode,
    reasoningProtocol: caps.reasoningProtocol,
    supportsVision: caps.supportsVision,
    capabilitySource: caps.capabilitySource,
    speedTag: deriveModelSpeedTag(caps, baseTag),
  };
}

export function computeModelSwitchPatch(
  current: Pick<Conversation, 'extendedThinking' | 'maxTokens' | 'effortLevel'>,
  nextModelOrId: NvidiaModel | string | undefined,
  override?: ModelCapabilityOverride
): ModelSwitchPatch {
  const caps = resolveModelCapabilities(nextModelOrId, undefined, override);
  const effort = current.effortLevel || 'medium';
  const reasoningFloor = effort === 'max' ? 16384 : effort === 'high' ? 8192 : 4096;

  if (caps.reasoningMode === 'always') {
    const maxTokens = Math.max(current.maxTokens, reasoningFloor);
    const parts = ['Reasoning selalu aktif', `max ${maxTokens} tok`];
    if (caps.supportsVision) parts.push('Vision aktif');
    return {
      extendedThinking: true,
      maxTokens,
      summary: parts.join(' · '),
    };
  }

  if (caps.reasoningMode === 'toggle') {
    const maxTokens = Math.max(current.maxTokens, reasoningFloor);
    const parts = ['Thinking aktif (bisa dimatikan)', `max ${maxTokens} tok`];
    if (caps.supportsVision) parts.push('Vision aktif');
    return {
      extendedThinking: true,
      maxTokens,
      summary: parts.join(' · '),
    };
  }

  const maxTokens =
    current.extendedThinking && current.maxTokens === 4096 && effort === 'medium'
      ? 2048
      : current.maxTokens;
  const parts = caps.supportsVision
    ? ['Vision aktif', 'Thinking nonaktif']
    : ['Mode teks standar', 'Thinking nonaktif'];

  return {
    extendedThinking: false,
    maxTokens,
    summary: parts.join(' · '),
  };
}

export function buildReasoningPayloadExtras(
  caps: Pick<ResolvedModelCapabilities, 'supportsReasoning' | 'reasoningMode' | 'reasoningProtocol'>,
  enabled: boolean,
  effortLevel: EffortLevel | undefined
): ReasoningPayloadExtras {
  if (!caps.supportsReasoning || caps.reasoningProtocol === 'none') {
    return {};
  }

  switch (caps.reasoningProtocol) {
    case 'native':
      return {};
    case 'enable-thinking':
      return { chat_template_kwargs: { enable_thinking: enabled } };
    case 'thinking':
      return { chat_template_kwargs: { thinking: enabled } };
    case 'nemotron-system':
      return {
        systemDirective: enabled ? 'detailed thinking on' : 'detailed thinking off',
      };
    case 'slash-think':
      return {
        systemDirective: enabled ? '/think' : '/no_think',
      };
    case 'reasoning-effort': {
      if (!enabled && caps.reasoningMode === 'toggle') {
        return { reasoning_effort: 'low' };
      }
      if (effortLevel === 'low') return { reasoning_effort: 'low' };
      if (effortLevel === 'high' || effortLevel === 'max') {
        return { reasoning_effort: 'high' };
      }
      return { reasoning_effort: 'medium' };
    }
    default:
      return {};
  }
}

export function pickRecommendedVisionModel(
  models: NvidiaModel[],
  excludeId?: string,
  overrides?: ModelCapabilityOverrides
): NvidiaModel | undefined {
  const candidates = models.filter((m) => {
    if (excludeId && m.id === excludeId) return false;
    return resolveModelCapabilities(m, undefined, overrides?.[m.id]).supportsVision;
  });
  if (candidates.length === 0) return undefined;

  for (const pattern of PREFERRED_VISION_PATTERNS) {
    const match = candidates.find((m) => pattern.test(m.id));
    if (match) return match;
  }
  return candidates[0];
}
