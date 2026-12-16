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
