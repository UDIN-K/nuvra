import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNvidiaPayload,
  extractCompletionFromJson,
  parseNvidiaModelsResponse,
  parseSseLine,
  prepareAppwriteRequest,
  resolveEffectiveInferenceConfig,
  validateAppwriteConfig,
} from './appwriteClient';
import type { AppwriteConfig, ChatMessage } from '../types/chat';

test('validateAppwriteConfig enforces required fields per mode', () => {
  const invalidUrl: AppwriteConfig = {
    mode: 'function-url',
    functionUrl: '',
    endpoint: '',
    projectId: '',
    functionId: '',
  };
  assert.equal(validateAppwriteConfig(invalidUrl).valid, false);

  const validUrl: AppwriteConfig = {
    ...invalidUrl,
    functionUrl: 'https://67a1b2c3.appwrite.global/',
  };
  assert.equal(validateAppwriteConfig(validUrl).valid, true);

  const invalidSdk: AppwriteConfig = {
    mode: 'appwrite-sdk',
    functionUrl: '',
    endpoint: 'https://cloud.appwrite.io/v1',
    projectId: '',
    functionId: 'fn-1',
  };
  assert.equal(validateAppwriteConfig(invalidSdk).valid, false);
});

test('prepareAppwriteRequest builds direct Function URL and Appwrite Execution API payloads', () => {
  const messages: ChatMessage[] = [
    { id: '1', role: 'user', content: 'Halo NVIDIA', createdAt: 1 },
  ];
  const payload = buildNvidiaPayload(
    messages,
    'Be concise.',
    'meta/llama-3.3-70b-instruct',
    0.5,
    1024,
    true
  );

  assert.equal(payload.messages[0].role, 'system');
  assert.equal(payload.messages[1].content, 'Halo NVIDIA');

  const directReq = prepareAppwriteRequest(
    {
      mode: 'function-url',
      functionUrl: 'https://demo.appwrite.global/',
      endpoint: '',
      projectId: '',
      functionId: '',
    },
    payload
  );
  assert.equal(directReq.url, 'https://demo.appwrite.global/');
  assert.equal(directReq.init.method, 'POST');

  const execReq = prepareAppwriteRequest(
    {
      mode: 'appwrite-sdk',
      functionUrl: '',
      endpoint: 'https://cloud.appwrite.io/v1/',
      projectId: 'proj-123',
      functionId: 'nvidia-fn',
    },
    payload
  );
  assert.equal(
    execReq.url,
    'https://cloud.appwrite.io/v1/functions/nvidia-fn/executions'
  );
  assert.equal(
    (execReq.init.headers as Record<string, string>)['X-Appwrite-Project'],
    'proj-123'
  );
});

test('parseSseLine parses OpenAI/NVIDIA delta chunks and [DONE]', () => {
  const chunk = parseSseLine(
    'data: {"choices":[{"delta":{"content":"Hello","reasoning_content":"Think"}}]}'
  );
  assert.equal(chunk.contentDelta, 'Hello');
  assert.equal(chunk.reasoningDelta, 'Think');
  assert.equal(chunk.done, false);

  const doneChunk = parseSseLine('data: [DONE]');
  assert.equal(doneChunk.done, true);
});

test('extractCompletionFromJson unwraps Appwrite execution responseBody and NVIDIA choices', () => {
  const wrapped = {
    responseStatusCode: 200,
    responseBody: JSON.stringify({
      choices: [
        {
          message: {
            content: 'Response from NVIDIA NIM',
            reasoning_content: 'Checked steps',
          },
        },
      ],
    }),
  };
  const parsed = extractCompletionFromJson(wrapped);
  assert.equal(parsed.content, 'Response from NVIDIA NIM');
  assert.equal(parsed.reasoning, 'Checked steps');
  assert.equal(parsed.error, undefined);
});

test('parseNvidiaModelsResponse parses /v1/models list and Appwrite Execution envelope', () => {
  const wrapped = {
    responseStatusCode: 200,
    responseBody: JSON.stringify({
      object: 'list',
      data: [
        { id: 'google/gemma-2-27b-it', owned_by: 'google' },
        { id: 'meta/llama-3.3-70b-instruct', owned_by: 'meta' },
      ],
    }),
  };
  const res = parseNvidiaModelsResponse(wrapped);
  assert.equal(res.error, undefined);
  assert.equal(res.models.length, 2);
  assert.equal(res.models[0].id, 'meta/llama-3.3-70b-instruct');
  assert.equal(res.models[0].name, 'Llama 3.3 70B');
  assert.equal(res.models[1].id, 'google/gemma-2-27b-it');
  assert.equal(res.models[1].name, 'Gemma 2 27b It');
});

test('resolveEffectiveInferenceConfig scales token budget and thinking by effort level', () => {
  const low = resolveEffectiveInferenceConfig('low', 4096, 0.8);
  assert.equal(low.maxTokens, 1024);
  assert.equal(low.temperature, 0.4);
  assert.equal(low.forceThinking, false);

  const medium = resolveEffectiveInferenceConfig('medium', 2048, 0.6);
  assert.equal(medium.maxTokens, 2048);
  assert.equal(medium.temperature, 0.6);
  assert.equal(medium.forceThinking, false);

  const high = resolveEffectiveInferenceConfig('high', 2048, 0.7);
  assert.equal(high.maxTokens, 4096);
  assert.equal(high.temperature, 0.5);
  assert.equal(high.forceThinking, true);

  const max = resolveEffectiveInferenceConfig('max', 2048, 0.7);
  assert.equal(max.maxTokens, 8192);
  assert.equal(max.temperature, 0.4);
  assert.equal(max.forceThinking, true);
});

test('buildNvidiaPayload formats multimodal image attachments and rejects unsafe image URLs', () => {
  const validDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const messages: ChatMessage[] = [
    {
      id: '1',
      role: 'user',
      content: 'Describe this screenshot',
      createdAt: 1,
      attachments: [
        {
          id: 'a1',
          name: 'shot.png',
          size: 120,
          mimeType: 'image/png',
          kind: 'image',
          content: '[Image attached: shot.png]',
          dataUrl: validDataUrl,
        },
        {
          id: 'a2',
          name: 'old.png',
          size: 80,
          mimeType: 'image/png',
          kind: 'image',
          content: '[Image attached: old.png]',
        },
        {
          id: 'a3',
          name: 'evil.png',
          size: 80,
          mimeType: 'image/png',
          kind: 'image',
          content: '[Image attached: evil.png]',
          dataUrl: 'http://169.254.169.254/latest/meta-data/',
        },
        {
          id: 'a4',
          name: 'vector.svg',
          size: 80,
          mimeType: 'image/svg+xml',
          kind: 'image',
          content: '[Image attached: vector.svg]',
          dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        },
      ],
    },
    {
      id: '2',
      role: 'user',
      content: 'Reloaded only',
      createdAt: 2,
      attachments: [
        {
          id: 'a5',
          name: 'gone.jpg',
          size: 80,
          mimeType: 'image/jpeg',
          kind: 'image',
          content: '[Image attached: gone.jpg]',
        },
      ],
    },
  ];

  const payload = buildNvidiaPayload(
    messages,
    '',
    'meta/llama-3.2-90b-vision-instruct',
    0.5,
    1024,
    true
  );

  const firstContent = payload.messages[0].content;
  assert.ok(Array.isArray(firstContent));
  assert.equal(firstContent[0].type, 'text');
  assert.ok(firstContent[0].text.includes('Describe this screenshot'));
  assert.ok(firstContent[0].text.includes('old.png'));
  assert.ok(firstContent[0].text.includes('evil.png'));
  assert.ok(firstContent[0].text.includes('vector.svg'));
  assert.equal(firstContent.length, 2);
  assert.deepEqual(firstContent[1], {
    type: 'image_url',
    image_url: { url: validDataUrl },
  });

  const secondContent = payload.messages[1].content;
  assert.equal(typeof secondContent, 'string');
  assert.ok((secondContent as string).includes('gone.jpg'));
});

test('prepareAppwriteRequest places X-Proxy-Secret correctly in both modes', () => {
  const payload = buildNvidiaPayload(
    [{ id: '1', role: 'user', content: 'Hi', createdAt: 1 }],
    '',
    'meta/llama-3.3-70b-instruct',
    0.5,
    512,
    true
  );

  const direct = prepareAppwriteRequest(
    {
      mode: 'function-url',
      functionUrl: 'https://demo.appwrite.global/',
      endpoint: '',
      projectId: '',
      functionId: '',
      proxySecret: '  top-secret-123  ',
    },
    payload
  );
  assert.equal(
    (direct.init.headers as Record<string, string>)['X-Proxy-Secret'],
    'top-secret-123'
  );

  const sdk = prepareAppwriteRequest(
    {
      mode: 'appwrite-sdk',
      functionUrl: '',
      endpoint: 'https://cloud.appwrite.io/v1',
      projectId: 'p1',
      functionId: 'f1',
      proxySecret: 'sdk-secret',
    },
    payload
  );
  assert.equal(
    (sdk.init.headers as Record<string, string>)['X-Proxy-Secret'],
    undefined
  );
  const innerBody = JSON.parse(String(sdk.init.body)) as {
    headers: Record<string, string>;
  };
  assert.equal(innerBody.headers['X-Proxy-Secret'], 'sdk-secret');
});

test('parseNvidiaModelsResponse tags vision models and parseSseLine surfaces errors', () => {
  const res = parseNvidiaModelsResponse({
    data: [
      { id: 'meta/llama-3.2-11b-vision-instruct', owned_by: 'meta' },
      { id: 'mistralai/pixtral-12b-2409', owned_by: 'mistralai' },
      { id: 'qwen/qwen2.5-vl-7b-instruct', owned_by: 'qwen' },
      { id: 'meta/llama-3.1-8b-instruct', owned_by: 'meta' },
    ],
  });
  const byId = new Map(res.models.map((m) => [m.id, m]));
  assert.equal(byId.get('meta/llama-3.2-11b-vision-instruct')?.supportsVision, true);
  assert.equal(byId.get('mistralai/pixtral-12b-2409')?.supportsVision, true);
  assert.equal(byId.get('qwen/qwen2.5-vl-7b-instruct')?.speedTag, 'Vision');
  assert.equal(byId.get('meta/llama-3.1-8b-instruct')?.supportsVision, false);

  const errChunk = parseSseLine(
    'data: {"error":{"message":"Upstream stream timeout"}}'
  );
  assert.equal(errChunk.done, true);
  assert.equal(errChunk.error, 'Upstream stream timeout');
});

test('parseSseLine and extractCompletionFromJson read both reasoning_content and reasoning fields', () => {
  const sse = parseSseLine(
    'data: {"choices":[{"delta":{"content":"42","reasoning":"Compute 6*7"}}]}'
  );
  assert.equal(sse.contentDelta, '42');
  assert.equal(sse.reasoningDelta, 'Compute 6*7');

  const json = extractCompletionFromJson({
    choices: [{ message: { content: 'Done', reasoning: 'Verified step by step' } }],
  });
  assert.equal(json.content, 'Done');
  assert.equal(json.reasoning, 'Verified step by step');
});

test('parseNvidiaModelsResponse enriches reasoning, vision, contextWindow, and API metadata', () => {
  const res = parseNvidiaModelsResponse({
    data: [
      { id: 'qwen/qwen3-235b-a22b', owned_by: 'qwen', max_model_len: 40960 },
      { id: 'nvidia/nemotron-nano-12b-v2-vl', owned_by: 'nvidia', max_model_len: 131072 },
      { id: 'deepseek-ai/deepseek-v3.2', owned_by: 'deepseek-ai' },
      { id: 'openai/gpt-oss-120b', owned_by: 'openai' },
      {
        id: 'acme/custom-mm-reasoner',
        owned_by: 'acme',
        max_model_len: 262144,
        input_modalities: ['text', 'image'],
        capabilities: { reasoning: true },
      },
    ],
  });
  const byId = new Map(res.models.map((m) => [m.id, m]));

  const qwen3 = byId.get('qwen/qwen3-235b-a22b');
  assert.equal(qwen3?.supportsReasoning, true);
  assert.equal(qwen3?.reasoningMode, 'toggle');
  assert.equal(qwen3?.contextWindow, '40K');

  const nanoVl = byId.get('nvidia/nemotron-nano-12b-v2-vl');
  assert.equal(nanoVl?.supportsVision, true);
  assert.equal(nanoVl?.supportsReasoning, true);
  assert.equal(nanoVl?.speedTag, 'Vision · Reasoning');

  assert.equal(byId.get('deepseek-ai/deepseek-v3.2')?.reasoningProtocol, 'thinking');
  assert.equal(byId.get('openai/gpt-oss-120b')?.reasoningProtocol, 'reasoning-effort');

  const custom = byId.get('acme/custom-mm-reasoner');
  assert.equal(custom?.contextWindow, '256K');
  assert.equal(custom?.supportsVision, true);
  assert.equal(custom?.supportsReasoning, true);
  assert.equal(custom?.capabilitySource, 'metadata');
});

test('prepareAppwriteRequest forwards user Authorization Bearer and X-Upstream-Api-Key headers', () => {
  const payload = buildNvidiaPayload(
    [{ id: '1', role: 'user', content: 'Hi', createdAt: 1 }],
    '',
    'meta/llama-3.3-70b-instruct',
    0.5,
    512,
    true
  );

  const direct = prepareAppwriteRequest(
    {
      mode: 'function-url',
      functionUrl: 'https://demo.appwrite.global/',
      endpoint: '',
      projectId: '',
      functionId: '',
    },
    payload,
    undefined,
    {
      authToken: '  sess-token-xyz  ',
      clientApiKeys: ['nvapi-key-a', '  nvapi-key-b  ', ''],
    }
  );
  const directHeaders = direct.init.headers as Record<string, string>;
  assert.equal(directHeaders.Authorization, 'Bearer sess-token-xyz');
  assert.equal(directHeaders['X-Upstream-Api-Key'], 'nvapi-key-a,nvapi-key-b');

  const sdk = prepareAppwriteRequest(
    {
      mode: 'appwrite-sdk',
      functionUrl: '',
      endpoint: 'https://cloud.appwrite.io/v1',
      projectId: 'p1',
      functionId: 'f1',
    },
    payload,
    undefined,
    {
      authToken: 'sess-token-xyz',
      clientApiKeys: ['nvapi-key-a'],
    }
  );
  const innerBody = JSON.parse(String(sdk.init.body)) as {
    headers: Record<string, string>;
  };
  assert.equal(innerBody.headers.Authorization, 'Bearer sess-token-xyz');
  assert.equal(innerBody.headers['X-Upstream-Api-Key'], 'nvapi-key-a');
});

