import test from 'node:test';
import assert from 'node:assert/strict';
import {
  StreamCompletionError,
  buildNvidiaPayload,
  buildProxyUserAuth,
  extractCompletionFromJson,
  formatAppwriteFetchError,
  parseNvidiaModelsResponse,
  parseSseLine,
  prepareAppwriteRequest,
  readSseCompletionStream,
  resolveEffectiveInferenceConfig,
  testAppwriteConnection,
  validateAppwriteConfig,
} from './appwriteClient';
import type { AppwriteConfig, AuthSession, ChatMessage } from '../types/chat';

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
  assert.equal(high.maxTokens, 8192);
  assert.equal(high.temperature, 0.5);
  assert.equal(high.forceThinking, true);

  const max = resolveEffectiveInferenceConfig('max', 2048, 0.7);
  assert.equal(max.maxTokens, 16384);
  assert.equal(max.temperature, 0.4);
  assert.equal(max.forceThinking, true);

  const customMax = resolveEffectiveInferenceConfig('max', 32768, 0.5);
  assert.equal(customMax.maxTokens, 32768);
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

test('formatAppwriteFetchError explains CORS ALLOWED_ORIGIN on NetworkError', () => {
  const msg = formatAppwriteFetchError(
    new TypeError('NetworkError when attempting to fetch resource.'),
    'https://api-nuvra.appwrite.network/',
    'https://ais-dev-example.run.app'
  );
  assert.match(msg, /CORS \/ Network blocked/);
  assert.match(msg, /ALLOWED_ORIGIN/);
  assert.match(msg, /https:\/\/ais-dev-example\.run\.app/);

  const other = formatAppwriteFetchError(
    new Error('HTTP 401 Unauthorized'),
    'https://api-nuvra.appwrite.network/',
    'https://ais-dev-example.run.app'
  );
  assert.equal(other, 'HTTP 401 Unauthorized');
});

test('readSseCompletionStream preserves partial reasoning and content on mid-stream timeout error', async () => {
  const encoder = new TextEncoder();
  const chunks = [
    'data: {"choices":[{"delta":{"reasoning_content":"Step 1: Analyze inputs. "}}]}\n\n',
    'data: {"choices":[{"delta":{"reasoning_content":"Step 2: Verify constraints."}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"Partial answer start"}}]}\n\n',
    'data: {"error":{"message":"Upstream AI provider timed out while streaming."}}\n\n',
  ];

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of chunks) {
        controller.enqueue(encoder.encode(line));
      }
      controller.close();
    },
  });

  const deltas: Array<{ content: string; reasoning: string }> = [];
  await assert.rejects(
    () =>
      readSseCompletionStream(stream, (content, reasoning) => {
        deltas.push({ content, reasoning });
      }),
    (err: unknown) => {
      assert.ok(err instanceof StreamCompletionError);
      assert.equal(err.isTimeout, true);
      assert.match(err.message, /timed out/i);
      assert.equal(
        err.partialReasoning,
        'Step 1: Analyze inputs. Step 2: Verify constraints.'
      );
      assert.equal(err.partialContent, 'Partial answer start');
      return true;
    }
  );
  assert.equal(deltas.length, 3);
});

test('readSseCompletionStream preserves partial reasoning if stream read rejects mid-flight', async () => {
  const encoder = new TextEncoder();
  let step = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (step === 0) {
        step += 1;
        controller.enqueue(
          encoder.encode(
            'data: {"choices":[{"delta":{"reasoning_content":"Deep thought chunk"}}]}\n\n'
          )
        );
        return;
      }
      controller.error(new Error('network stream timed out'));
    },
  });

  await assert.rejects(
    () => readSseCompletionStream(stream, () => {}),
    (err: unknown) => {
      assert.ok(err instanceof StreamCompletionError);
      assert.equal(err.isTimeout, true);
      assert.equal(err.partialReasoning, 'Deep thought chunk');
      assert.equal(err.partialContent, '');
      return true;
    }
  );
});

test('readSseCompletionStream flags silent EOF without [DONE] or finish_reason as truncated', async () => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          'data: {"choices":[{"delta":{"reasoning_content":"Half thought..."}}]}\n\n'
        )
      );
      controller.close();
    },
  });

  await assert.rejects(
    () => readSseCompletionStream(stream, () => {}),
    (err: unknown) => {
      assert.ok(err instanceof StreamCompletionError);
      assert.equal(err.isTimeout, true);
      assert.equal(err.isTruncated, true);
      assert.equal(err.partialReasoning, 'Half thought...');
      return true;
    }
  );
});

test('readSseCompletionStream returns finishReason when stream hits length limit', async () => {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          'data: {"choices":[{"delta":{"content":"Cut off mid sentence"},"finish_reason":"length"}]}\n\n'
        )
      );
      controller.close();
    },
  });

  const res = await readSseCompletionStream(stream, () => {});
  assert.equal(res.content, 'Cut off mid sentence');
  assert.equal(res.finishReason, 'length');
});

test('buildProxyUserAuth separates cpanel-api Bearer tokens from local-fallback keys and sanitizes input', () => {
  assert.equal(buildProxyUserAuth(null, ['nvapi-unused-1111']), undefined);

  const baseUser: AuthSession['user'] = {
    id: 'u-1',
    name: 'Nuvra User',
    email: 'user@example.com',
    role: 'user',
    avatarColor: '#10b981',
    createdAt: 1,
  };

  const cpanelSession: AuthSession = {
    token: '  cpanel-jwt-token  ',
    source: 'cpanel-api',
    user: baseUser,
  };
  assert.deepEqual(
    buildProxyUserAuth(cpanelSession, ['nvapi-local-ignored']),
    { authToken: 'cpanel-jwt-token' }
  );

  const localSession: AuthSession = {
    token: 'local_secret_never_send',
    source: 'local-fallback',
    user: baseUser,
  };
  const localAuth = buildProxyUserAuth(localSession, [
    '  nvapi-active-1111  ',
    'short',
    'nvapi-active-1111',
    'bad\r\nheader-key',
    'has space key',
    'nvapi-active-2222',
  ]);
  assert.deepEqual(localAuth, {
    clientApiKeys: ['nvapi-active-1111', 'nvapi-active-2222'],
  });
  assert.equal('authToken' in localAuth, false);

  assert.equal(buildProxyUserAuth(localSession, ['short', '']), undefined);

  const payload = buildNvidiaPayload(
    [{ id: '1', role: 'user', content: 'Hi', createdAt: 1 }],
    '',
    'meta/llama-3.3-70b-instruct',
    0.5,
    512,
    true
  );
  const req = prepareAppwriteRequest(
    {
      mode: 'function-url',
      functionUrl: 'https://demo.appwrite.global/',
      endpoint: '',
      projectId: '',
      functionId: '',
    },
    payload,
    undefined,
    localAuth
  );
  const headers = req.init.headers as Record<string, string>;
  assert.equal(headers.Authorization, undefined);
  assert.equal(headers['X-Upstream-Api-Key'], 'nvapi-active-1111,nvapi-active-2222');
});

test('testAppwriteConnection parses proxy keyRouting health metadata across modes', async () => {
  const prevFetch = globalThis.fetch;
  const fnCfg: AppwriteConfig = {
    mode: 'function-url',
    functionUrl: 'https://demo.appwrite.global/',
    endpoint: '',
    projectId: '',
    functionId: '',
  };

  try {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: true, supportsUserKeys: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    const offRes = await testAppwriteConnection(fnCfg);
    assert.equal(offRes.ok, true);
    assert.equal(offRes.supportsUserKeys, false);
    assert.match(offRes.message, /AUTH_API_URL/);
    assert.match(offRes.message, /Deploy ZIP Builder/);

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          ok: true,
          supportsUserKeys: true,
          keyRouting: {
            priority: ['user-login', 'client-header', 'server-default'],
            authApiConfigured: true,
            allowClientKey: true,
            requireUserKey: false,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const activeRes = await testAppwriteConnection(fnCfg);
    assert.equal(activeRes.ok, true);
    assert.equal(activeRes.supportsUserKeys, true);
    assert.deepEqual(activeRes.keyRouting?.priority, [
      'user-login',
      'client-header',
      'server-default',
    ]);
    assert.match(activeRes.message, /prioritized before the default/i);

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          responseStatusCode: 200,
          responseBody: JSON.stringify({
            ok: true,
            supportsUserKeys: true,
            keyRouting: {
              priority: ['user-login'],
              authApiConfigured: true,
              allowClientKey: false,
              requireUserKey: true,
            },
          }),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const sdkRes = await testAppwriteConnection({
      mode: 'appwrite-sdk',
      functionUrl: '',
      endpoint: 'https://cloud.appwrite.io/v1',
      projectId: 'p1',
      functionId: 'f1',
    });
    assert.equal(sdkRes.ok, true);
    assert.equal(sdkRes.keyRouting?.requireUserKey, true);
    assert.match(sdkRes.message, /required/i);
  } finally {
    globalThis.fetch = prevFetch;
  }
});




