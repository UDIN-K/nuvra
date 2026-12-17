import test from 'node:test';
import assert from 'node:assert/strict';
import { NVIDIA_MODELS } from '../data/models';
import {
  buildReasoningPayloadExtras,
  computeModelSwitchPatch,
  enrichModel,
  formatContextWindow,
  isVisionModelId,
  pickRecommendedVisionModel,
  resolveModelCapabilities,
} from './modelCapabilities';

test('formatContextWindow formats binary and decimal token limits', () => {
  assert.equal(formatContextWindow(32768), '32K');
  assert.equal(formatContextWindow(65536), '64K');
  assert.equal(formatContextWindow(131072), '128K');
  assert.equal(formatContextWindow(1048576), '1M');
  assert.equal(formatContextWindow(200000), '200K');
  assert.equal(formatContextWindow(512), undefined);
  assert.equal(formatContextWindow('invalid'), undefined);
});

test('isVisionModelId accurately distinguishes multimodal VLMs from text-only and utility models', () => {
  const visionIds = [
    'meta/llama-3.2-11b-vision-instruct',
    'meta/llama-3.2-90b-vision-instruct',
    'meta/llama-4-scout-17b-16e-instruct',
    'meta/llama-4-maverick-17b-128e-instruct',
    'nvidia/nemotron-nano-12b-v2-vl',
    'nvidia/nemotron-3.5-super-vl-120b-a12b',
    'nvidia/nemoretriever-parse',
    'qwen/qwen2.5-vl-7b-instruct',
    'qwen/qwen3-vl-235b-a22b-thinking',
    'qwen/qwen3.5-397b-a17b',
    'qwen/qvq-72b-preview',
    'mistralai/pixtral-12b-2409',
    'mistralai/mistral-small-3.1-24b-instruct-2503',
    'mistralai/mistral-medium-3-instruct',
    'google/gemma-3-27b-it',
    'google/gemma-3n-e4b-it',
    'microsoft/phi-4-multimodal-instruct',
    'moonshotai/kimi-k2.5',
    'z-ai/glm-4.5v',
  ];
  for (const id of visionIds) {
    assert.equal(isVisionModelId(id), true, `Expected vision=true for ${id}`);
  }

  const nonVisionIds = [
    'meta/llama-3.3-70b-instruct',
    'deepseek-ai/deepseek-r1',
    'deepseek-ai/deepseek-v3.2',
    'google/gemma-3-1b-it',
    'qwen/qwen2.5-coder-32b-instruct',
    'qwen/qwen3-235b-a22b',
    'qwen/qwen3.5-coder-32b',
    'mistralai/mixtral-8x22b-instruct-v0.1',
    'nvidia/llama-3.3-nemotron-super-49b-v1.5',
    'nvidia/nv-embedqa-e5-v5',
    'nvidia/llama-3.1-nemoguard-8b-content-safety',
    'stepfun-ai/step-3.5-flash',
    'openai/gpt-oss-120b',
  ];
  for (const id of nonVisionIds) {
    assert.equal(isVisionModelId(id), false, `Expected vision=false for ${id}`);
  }
});

test('resolveModelCapabilities classifies always-on, toggleable, and standard NVIDIA NIM models', () => {
  const alwaysNative = [
    'deepseek-ai/deepseek-r1',
    'deepseek-ai/deepseek-r1-0528',
    'deepseek-ai/deepseek-r1-distill-qwen-32b',
    'qwen/qwq-32b',
    'qwen/qwen3-235b-a22b-thinking-2507',
    'moonshotai/kimi-k2-thinking',
    'mistralai/magistral-small-2506',
    'microsoft/phi-4-mini-reasoning',
  ];
  for (const id of alwaysNative) {
    const caps = resolveModelCapabilities(id);
    assert.equal(caps.supportsReasoning, true, id);
    assert.equal(caps.reasoningMode, 'always', id);
    assert.equal(caps.reasoningProtocol, 'native', id);
  }

  const toggleCases: Array<[string, string]> = [
    ['deepseek-ai/deepseek-v3.1', 'thinking'],
    ['deepseek-ai/deepseek-v3.2', 'thinking'],
    ['deepseek-ai/deepseek-v4-pro', 'thinking'],
    ['moonshotai/kimi-k2.5', 'thinking'],
    ['nvidia/nemotron-nano-12b-v2-vl', 'slash-think'],
    ['nvidia/nemotron-nano-9b-v2', 'slash-think'],
    ['nvidia/llama-3.3-nemotron-super-49b-v1.5', 'nemotron-system'],
    ['nvidia/llama-3.1-nemotron-ultra-253b-v1', 'nemotron-system'],
    ['nvidia/nemotron-3-nano-30b-a3b', 'enable-thinking'],
    ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'enable-thinking'],
    ['qwen/qwen3-235b-a22b', 'enable-thinking'],
    ['qwen/qwen3.5-122b-a10b', 'enable-thinking'],
    ['z-ai/glm4.7', 'enable-thinking'],
    ['z-ai/glm-5.3', 'enable-thinking'],
    ['openai/gpt-oss-120b', 'reasoning-effort'],
    ['minimaxai/minimax-m2', 'enable-thinking'],
  ];
  for (const [id, protocol] of toggleCases) {
    const caps = resolveModelCapabilities(id);
    assert.equal(caps.supportsReasoning, true, id);
    assert.equal(caps.reasoningMode, 'toggle', id);
    assert.equal(caps.reasoningProtocol, protocol, id);
  }

  const standardIds = [
    'meta/llama-3.3-70b-instruct',
    'meta/llama-4-maverick-17b-128e-instruct',
    'deepseek-ai/deepseek-v3-0324',
    'qwen/qwen3-coder-480b-a35b-instruct',
    'qwen/qwen3-235b-a22b-instruct-2507',
    'qwen/qwen3-vl-235b-a22b-instruct',
    'nvidia/llama-3.1-nemotron-70b-instruct',
    'google/gemma-3-27b-it',
    'nvidia/nemoretriever-parse',
  ];
  for (const id of standardIds) {
    const caps = resolveModelCapabilities(id);
    assert.equal(caps.supportsReasoning, false, id);
    assert.equal(caps.reasoningMode, 'none', id);
  }
});

test('resolveModelCapabilities respects explicit API metadata and user overrides', () => {
  const fromMeta = resolveModelCapabilities('vendor/brand-new-model', {
    max_model_len: 131072,
    input_modalities: ['text', 'image'],
    supported_parameters: ['temperature', 'reasoning_effort'],
  });
  assert.equal(fromMeta.supportsVision, true);
  assert.equal(fromMeta.supportsReasoning, true);
  assert.equal(fromMeta.reasoningMode, 'toggle');
  assert.equal(fromMeta.reasoningProtocol, 'reasoning-effort');
  assert.equal(fromMeta.contextWindow, '128K');
  assert.equal(fromMeta.capabilitySource, 'metadata');

  const metaDowngrade = resolveModelCapabilities('qwen/qwen3-235b-a22b', {
    capabilities: { reasoning: false, vision: false },
  });
  assert.equal(metaDowngrade.supportsReasoning, false);
  assert.equal(metaDowngrade.capabilitySource, 'metadata');

  const overridden = resolveModelCapabilities(
    'meta/llama-3.3-70b-instruct',
    undefined,
    { supportsReasoning: true, supportsVision: true }
  );
  assert.equal(overridden.supportsReasoning, true);
  assert.equal(overridden.reasoningMode, 'toggle');
  assert.equal(overridden.reasoningProtocol, 'none');
  assert.equal(overridden.supportsVision, true);
  assert.equal(overridden.hasOverride, true);
});

test('enrichModel preserves custom speedTag and updates capabilities and contextWindow', () => {
  const enriched = enrichModel(
    {
      id: 'nvidia/nemotron-nano-12b-v2-vl',
      name: 'Nemotron Nano 12B VL',
      provider: 'nvidia',
      contextWindow: 'Live',
      description: 'Live model',
      speedTag: 'Live',
    },
    { max_model_len: 131072 }
  );
  assert.equal(enriched.contextWindow, '128K');
  assert.equal(enriched.supportsVision, true);
  assert.equal(enriched.supportsReasoning, true);
  assert.equal(enriched.speedTag, 'Vision · Reasoning');
});

test('computeModelSwitchPatch auto-adjusts thinking and maxTokens cleanly', () => {
  const toR1 = computeModelSwitchPatch(
    { extendedThinking: false, maxTokens: 2048, effortLevel: 'medium' },
    'deepseek-ai/deepseek-r1'
  );
  assert.equal(toR1.extendedThinking, true);
  assert.equal(toR1.maxTokens, 4096);

  const backToLlama = computeModelSwitchPatch(
    { extendedThinking: true, maxTokens: 4096, effortLevel: 'medium' },
    'meta/llama-3.3-70b-instruct'
  );
  assert.equal(backToLlama.extendedThinking, false);
  assert.equal(backToLlama.maxTokens, 2048);

  const backPreservingCustomBudget = computeModelSwitchPatch(
    { extendedThinking: true, maxTokens: 8192, effortLevel: 'high' },
    'meta/llama-3.3-70b-instruct'
  );
  assert.equal(backPreservingCustomBudget.extendedThinking, false);
  assert.equal(backPreservingCustomBudget.maxTokens, 8192);

  const toHybridVl = computeModelSwitchPatch(
    { extendedThinking: false, maxTokens: 2048, effortLevel: 'medium' },
    'nvidia/nemotron-nano-12b-v2-vl'
  );
  assert.equal(toHybridVl.extendedThinking, true);
  assert.equal(toHybridVl.maxTokens, 4096);
  assert.ok(toHybridVl.summary.includes('Vision'));

  const toVisionOnly = computeModelSwitchPatch(
    { extendedThinking: true, maxTokens: 4096, effortLevel: 'medium' },
    'meta/llama-3.2-90b-vision-instruct'
  );
  assert.equal(toVisionOnly.extendedThinking, false);
  assert.equal(toVisionOnly.maxTokens, 2048);
  assert.ok(toVisionOnly.summary.includes('Vision'));

  const highToR1 = computeModelSwitchPatch(
    { extendedThinking: false, maxTokens: 2048, effortLevel: 'high' },
    'deepseek-ai/deepseek-r1'
  );
  assert.equal(highToR1.maxTokens, 8192);

  const maxToR1 = computeModelSwitchPatch(
    { extendedThinking: false, maxTokens: 4096, effortLevel: 'max' },
    'deepseek-ai/deepseek-r1'
  );
  assert.equal(maxToR1.maxTokens, 16384);
});

test('buildReasoningPayloadExtras emits exact protocol-specific parameters', () => {
  assert.deepEqual(
    buildReasoningPayloadExtras(resolveModelCapabilities('qwen/qwen3-235b-a22b'), false, 'medium'),
    { chat_template_kwargs: { enable_thinking: false } }
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(resolveModelCapabilities('deepseek-ai/deepseek-v3.2'), true, 'high'),
    { chat_template_kwargs: { thinking: true } }
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(
      resolveModelCapabilities('nvidia/llama-3.3-nemotron-super-49b-v1.5'),
      true,
      'medium'
    ),
    { systemDirective: 'detailed thinking on' }
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(
      resolveModelCapabilities('nvidia/nemotron-nano-12b-v2-vl'),
      false,
      'medium'
    ),
    { systemDirective: '/no_think' }
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(resolveModelCapabilities('openai/gpt-oss-120b'), true, 'max'),
    { reasoning_effort: 'high' }
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(resolveModelCapabilities('openai/gpt-oss-120b'), false, 'high'),
    { reasoning_effort: 'low' }
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(resolveModelCapabilities('deepseek-ai/deepseek-r1'), true, 'medium'),
    {}
  );
  assert.deepEqual(
    buildReasoningPayloadExtras(resolveModelCapabilities('meta/llama-3.3-70b-instruct'), true, 'max'),
    {}
  );
});

test('pickRecommendedVisionModel selects the preferred available vision model', () => {
  const best = pickRecommendedVisionModel(NVIDIA_MODELS);
  assert.equal(best?.id, 'meta/llama-3.2-90b-vision-instruct');

  const alt = pickRecommendedVisionModel(NVIDIA_MODELS, 'meta/llama-3.2-90b-vision-instruct');
  assert.equal(alt?.id, 'nvidia/nemotron-nano-12b-v2-vl');

  const none = pickRecommendedVisionModel(
    NVIDIA_MODELS.filter((m) => !m.supportsVision)
  );
  assert.equal(none, undefined);
});
