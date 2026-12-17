import assert from 'node:assert/strict';
import test from 'node:test';
import handler, {
  buildPrioritizedKeyPool,
  isAllowClientApiKeyEnabled,
  parseClientSuppliedKeys,
  resolveServerKeyList,
  resolveUpstreamKeyPool,
} from './main.js';

const MANAGED_ENV_KEYS = [
  'NVIDIA_API_KEY',
  'NVIDIA_API_KEYS',
  'UPSTREAM_API_KEYS',
  'UPSTREAM_API_KEY',
  'UPSTREAM_BASE_URL',
  'AUTH_API_URL',
  'AUTH_BRIDGE_SECRET',
  'ALLOW_CLIENT_API_KEY',
  'REQUIRE_USER_API_KEY',
  'ALLOW_LOCAL_UPSTREAM',
  'ALLOWED_ORIGIN',
  'PROXY_SECRET',
];

async function withMockedEnvAndFetch(envOverrides, mockFetch, fn) {
  const prevEnv = new Map();
  for (const key of MANAGED_ENV_KEYS) {
    prevEnv.set(key, process.env[key]);
    delete process.env[key];
  }
  for (const [key, value] of Object.entries(envOverrides || {})) {
    if (value === undefined || value === null) {
      delete process.env[key];
    } else {
      process.env[key] = String(value);
    }
  }

  const prevFetch = globalThis.fetch;
  if (mockFetch) {
    globalThis.fetch = mockFetch;
  }

  try {
    return await fn();
  } finally {
    globalThis.fetch = prevFetch;
    for (const key of MANAGED_ENV_KEYS) {
      const prev = prevEnv.get(key);
      if (prev === undefined) delete process.env[key];
      else process.env[key] = prev;
    }
  }
}

function createMockRes() {
  return {
    json(body, status = 200, headers = {}) {
      return { kind: 'json', status, headers, body };
    },
    text(body, status = 200, headers = {}) {
      return { kind: 'text', status, headers, body };
    },
    sendStream(stream, status = 200, headers = {}) {
      return { kind: 'stream', status, headers, stream };
    },
  };
}

test('isAllowClientApiKeyEnabled defaults to true and honors explicit false/0', async () => {
  await withMockedEnvAndFetch({}, null, () => {
    assert.equal(isAllowClientApiKeyEnabled(), true);
  });
  await withMockedEnvAndFetch({ ALLOW_CLIENT_API_KEY: 'true' }, null, () => {
    assert.equal(isAllowClientApiKeyEnabled(), true);
  });
  await withMockedEnvAndFetch({ ALLOW_CLIENT_API_KEY: '1' }, null, () => {
    assert.equal(isAllowClientApiKeyEnabled(), true);
  });
  await withMockedEnvAndFetch({ ALLOW_CLIENT_API_KEY: 'false' }, null, () => {
    assert.equal(isAllowClientApiKeyEnabled(), false);
  });
  await withMockedEnvAndFetch({ ALLOW_CLIENT_API_KEY: '0' }, null, () => {
    assert.equal(isAllowClientApiKeyEnabled(), false);
  });
});

test('parseClientSuppliedKeys parses CSV & JSON, dedupes, rejects unsafe values, and caps at 10', () => {
  assert.deepEqual(
    parseClientSuppliedKeys(
      ' nvapi-key-one111 , short , nvapi-key-one111 , nvapi-key-two222 , bad\r\ninject , has space 123 , nonascii-ééé '
    ),
    ['nvapi-key-one111', 'nvapi-key-two222']
  );

  assert.deepEqual(
    parseClientSuppliedKeys(
      JSON.stringify(['nvapi-json-aaa1', 'nvapi-json-bbb2', 'nvapi-json-aaa1', 42, 'x'])
    ),
    ['nvapi-json-aaa1', 'nvapi-json-bbb2']
  );

  assert.deepEqual(parseClientSuppliedKeys('[not-valid-json'), []);

  const many = Array.from({ length: 14 }, (_, i) => `nvapi-bulk-key-${String(i).padStart(2, '0')}`);
  const parsed = parseClientSuppliedKeys(many.join(','));
  assert.equal(parsed.length, 10);
  assert.equal(parsed[0], 'nvapi-bulk-key-00');
  assert.equal(parsed[9], 'nvapi-bulk-key-09');
});

test('buildPrioritizedKeyPool enforces user-login > client-header > server-fallback with deduplication', () => {
  const pool = buildPrioritizedKeyPool({
    userKeys: ['nvapi-user-111111', 'nvapi-shared-9999'],
    clientKeys: ['nvapi-shared-9999', 'nvapi-client-2222'],
    serverKey: 'nvapi-server-3333',
    allowClientKey: true,
    requireUserKey: false,
    hadUserLookup: true,
  });

  assert.deepEqual(pool, [
    { key: 'nvapi-user-111111', source: 'user-login' },
    { key: 'nvapi-shared-9999', source: 'user-login' },
    { key: 'nvapi-client-2222', source: 'client-header' },
    { key: 'nvapi-server-3333', source: 'server-fallback' },
  ]);

  // Does not duplicate serverKey if already provided by user
  const dedupedServer = buildPrioritizedKeyPool({
    userKeys: ['nvapi-same-server'],
    serverKey: 'nvapi-same-server',
    hadUserLookup: true,
  });
  assert.deepEqual(dedupedServer, [{ key: 'nvapi-same-server', source: 'user-login' }]);

  // Omits client-header when disabled
  const noClient = buildPrioritizedKeyPool({
    userKeys: [],
    clientKeys: ['nvapi-client-2222'],
    serverKey: 'nvapi-server-3333',
    allowClientKey: false,
    requireUserKey: false,
    hadUserLookup: false,
  });
  assert.deepEqual(noClient, [{ key: 'nvapi-server-3333', source: 'server-default' }]);

  // Marks server key as server-fallback when user lookup happened with 0 active keys
  const afterEmptyLookup = buildPrioritizedKeyPool({
    userKeys: [],
    serverKey: 'nvapi-server-3333',
    hadUserLookup: true,
  });
  assert.deepEqual(afterEmptyLookup, [{ key: 'nvapi-server-3333', source: 'server-fallback' }]);

  // Omits serverKey completely when requireUserKey is true
  const required = buildPrioritizedKeyPool({
    userKeys: ['nvapi-user-111111'],
    serverKey: 'nvapi-server-3333',
    requireUserKey: true,
    hadUserLookup: true,
  });
  assert.deepEqual(required, [{ key: 'nvapi-user-111111', source: 'user-login' }]);

  // Allows short admin serverKey such as "ollama"
  const shortServer = buildPrioritizedKeyPool({
    serverKey: 'ollama',
  });
  assert.deepEqual(shortServer, [{ key: 'ollama', source: 'server-default' }]);

  // Keeps the whole ordered server key pool (4 default keys) after user/client keys
  const poolMulti = buildPrioritizedKeyPool({
    userKeys: [],
    serverKeys: [
      'nvapi-server-key1',
      'nvapi-server-key2',
      'nvapi-server-key3',
      'nvapi-server-key4',
    ],
  });
  assert.deepEqual(poolMulti, [
    { key: 'nvapi-server-key1', source: 'server-default' },
    { key: 'nvapi-server-key2', source: 'server-default' },
    { key: 'nvapi-server-key3', source: 'server-default' },
    { key: 'nvapi-server-key4', source: 'server-default' },
  ]);

  // Server pool dedupes against user/client keys and keeps its remaining order
  const poolMixed = buildPrioritizedKeyPool({
    userKeys: ['nvapi-server-key2'],
    clientKeys: ['nvapi-client-2222'],
    serverKeys: ['nvapi-server-key1', 'nvapi-server-key2', 'nvapi-server-key3'],
    hadUserLookup: true,
  });
  assert.deepEqual(poolMixed, [
    { key: 'nvapi-server-key2', source: 'user-login' },
    { key: 'nvapi-client-2222', source: 'client-header' },
    { key: 'nvapi-server-key1', source: 'server-fallback' },
    { key: 'nvapi-server-key3', source: 'server-fallback' },
  ]);
});

test('resolveServerKeyList parses NVIDIA_API_KEYS pool, dedupes, drops unsafe values, caps at 10', async () => {
  await withMockedEnvAndFetch(
    {
      NVIDIA_API_KEYS:
        ' nvapi-pool-one111 , nvapi-pool-one111 , short , nvapi-pool-two222\nnvapi-pool-three33;nvapi-pool-four444 ',
      NVIDIA_API_KEY: 'nvapi-pool-two222',
    },
    null,
    () => {
      assert.deepEqual(resolveServerKeyList(), [
        'nvapi-pool-one111',
        'nvapi-pool-two222',
        'nvapi-pool-three33',
        'nvapi-pool-four444',
      ]);
    }
  );

  await withMockedEnvAndFetch(
    {
      UPSTREAM_API_KEYS: 'nvapi-upstream-first',
      NVIDIA_API_KEY: 'nvapi-legacy-single',
    },
    null,
    () => {
      assert.deepEqual(resolveServerKeyList(), [
        'nvapi-upstream-first',
        'nvapi-legacy-single',
      ]);
    }
  );

  // Legacy single-key var holding a comma-joined pool still splits correctly
  await withMockedEnvAndFetch(
    {
      NVIDIA_API_KEY: 'nvapi-legacy-one111, nvapi-legacy-two222,nvapi-legacy-three33',
    },
    null,
    () => {
      assert.deepEqual(resolveServerKeyList(), [
        'nvapi-legacy-one111',
        'nvapi-legacy-two222',
        'nvapi-legacy-three33',
      ]);
    }
  );

  await withMockedEnvAndFetch(
    {
      NVIDIA_API_KEYS: Array.from(
        { length: 14 },
        (_, i) => `nvapi-cap-key-${String(i).padStart(2, '0')}`
      ).join(','),
    },
    null,
    () => {
      const capped = resolveServerKeyList();
      assert.equal(capped.length, 10);
      assert.equal(capped[0], 'nvapi-cap-key-00');
      assert.equal(capped[9], 'nvapi-cap-key-09');
    }
  );
});

test('resolveUpstreamKeyPool prioritizes AUTH_API_URL keys, handles 401/500, and respects ALLOW/REQUIRE flags', async () => {
  const logs = [];
  const log = (m) => logs.push(String(m));

  // 1. AUTH_API_URL returns 200 with keys -> user-login first, server-fallback last
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com/',
      AUTH_BRIDGE_SECRET: 'bridge-123',
      NVIDIA_API_KEY: 'nvapi-default-server',
    },
    async (url, init) => {
      assert.equal(url, 'https://api.example.com/auth/api-keys/resolve');
      assert.equal(init.headers.Authorization, 'Bearer user-session-tok');
      assert.equal(init.headers['X-Bridge-Secret'], 'bridge-123');
      return new Response(
        JSON.stringify({ keys: [{ apiKey: 'nvapi-account-prim' }, 'nvapi-account-sec2'] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    async () => {
      const res = await resolveUpstreamKeyPool(
        { headers: { Authorization: 'Bearer user-session-tok' } },
        log
      );
      assert.equal(res.ok, true);
      assert.equal(res.source, 'user-login');
      assert.deepEqual(res.entries, [
        { key: 'nvapi-account-prim', source: 'user-login' },
        { key: 'nvapi-account-sec2', source: 'user-login' },
        { key: 'nvapi-default-server', source: 'server-fallback' },
      ]);
    }
  );

  // 2. AUTH_API_URL returns 200 empty + X-Upstream-Api-Key -> client-header first, server-fallback last
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: 'nvapi-default-server',
    },
    async () =>
      new Response(JSON.stringify({ keys: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    async () => {
      const res = await resolveUpstreamKeyPool(
        {
          headers: {
            Authorization: 'Bearer user-session-tok',
            'X-Upstream-Api-Key': 'nvapi-header-local1',
          },
        },
        log
      );
      assert.equal(res.ok, true);
      assert.equal(res.source, 'client-header');
      assert.deepEqual(res.entries, [
        { key: 'nvapi-header-local1', source: 'client-header' },
        { key: 'nvapi-default-server', source: 'server-fallback' },
      ]);
    }
  );

  // 3. AUTH_API_URL returns 401 -> fail closed with 401 (never fall back to default server key)
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: 'nvapi-default-server',
    },
    async () =>
      new Response(JSON.stringify({ error: 'Token expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    async () => {
      const res = await resolveUpstreamKeyPool(
        { headers: { Authorization: 'Bearer expired-tok' } },
        log
      );
      assert.equal(res.ok, false);
      assert.equal(res.status, 401);
    }
  );

  // 4. AUTH_API_URL returns 500 -> server-fallback when optional, 502 when REQUIRE_USER_API_KEY=true
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: 'nvapi-default-server',
    },
    async () => new Response('upstream boom', { status: 500 }),
    async () => {
      const fallbackRes = await resolveUpstreamKeyPool(
        { headers: { Authorization: 'Bearer user-session-tok' } },
        log
      );
      assert.equal(fallbackRes.ok, true);
      assert.equal(fallbackRes.source, 'server-fallback');
      assert.deepEqual(fallbackRes.keys, ['nvapi-default-server']);

      process.env.REQUIRE_USER_API_KEY = 'true';
      const strictRes = await resolveUpstreamKeyPool(
        { headers: { Authorization: 'Bearer user-session-tok' } },
        log
      );
      assert.equal(strictRes.ok, false);
      assert.equal(strictRes.status, 502);
    }
  );

  // 5. No Authorization + X-Upstream-Api-Key: allowed when unset, ignored when false
  await withMockedEnvAndFetch(
    { NVIDIA_API_KEY: 'nvapi-default-server' },
    null,
    async () => {
      const allowed = await resolveUpstreamKeyPool(
        { headers: { 'X-Upstream-Api-Key': 'nvapi-header-local1' } },
        log
      );
      assert.equal(allowed.ok, true);
      assert.deepEqual(allowed.entries, [
        { key: 'nvapi-header-local1', source: 'client-header' },
        { key: 'nvapi-default-server', source: 'server-fallback' },
      ]);

      process.env.ALLOW_CLIENT_API_KEY = 'false';
      const blocked = await resolveUpstreamKeyPool(
        { headers: { 'X-Upstream-Api-Key': 'nvapi-header-local1' } },
        log
      );
      assert.equal(blocked.ok, true);
      assert.deepEqual(blocked.entries, [
        { key: 'nvapi-default-server', source: 'server-default' },
      ]);
    }
  );
});

test('handler GET / reports keyRouting priority order and omits server-default when required', async () => {
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: 'nvapi-default-server',
    },
    null,
    async () => {
      const out = await handler({
        req: { method: 'GET', headers: { origin: 'https://app.example.com' }, query: {} },
        res: createMockRes(),
        log: () => {},
        error: () => {},
      });
      assert.equal(out.status, 200);
      assert.equal(out.headers['Access-Control-Expose-Headers'], 'X-Api-Key-Source');
      assert.equal(out.body.supportsUserKeys, true);
      assert.deepEqual(out.body.keyRouting.priority, [
        'user-login',
        'client-header',
        'server-default',
      ]);
      assert.equal(out.body.keyRouting.hasDefaultKey, true);

      process.env.REQUIRE_USER_API_KEY = 'true';
      const strictOut = await handler({
        req: { method: 'GET', headers: {}, query: {} },
        res: createMockRes(),
        log: () => {},
        error: () => {},
      });
      assert.deepEqual(strictOut.body.keyRouting.priority, ['user-login', 'client-header']);
      assert.equal(strictOut.body.keyRouting.requireUserKey, true);
    }
  );
});

test('handler POST / uses user key first, fails over on 429, blocks default when required, and never logs keys', async () => {
  const USER_KEY = 'nvapi-secret-user-111111';
  const SERVER_KEY = 'nvapi-secret-srv-999999';
  const capturedLogs = [];
  const log = (m) => capturedLogs.push(String(m));
  const error = (m) => capturedLogs.push(String(m));

  const assertNoKeyLeak = (out) => {
    const serialized = JSON.stringify({ logs: capturedLogs, headers: out.headers, body: out.body });
    assert.equal(serialized.includes(USER_KEY), false, 'User API key leaked');
    assert.equal(serialized.includes(SERVER_KEY), false, 'Server API key leaked');
  };

  // Case A: User key succeeds -> server key is never contacted
  const seenAuthA = [];
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: SERVER_KEY,
    },
    async (url, init) => {
      if (url.endsWith('/auth/api-keys/resolve')) {
        return new Response(JSON.stringify({ keys: [USER_KEY] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      seenAuthA.push(init.headers.Authorization);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok-user' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    async () => {
      const out = await handler({
        req: {
          method: 'POST',
          headers: { Authorization: 'Bearer valid-session' },
          body: { messages: [{ role: 'user', content: 'Hi' }], stream: false },
        },
        res: createMockRes(),
        log,
        error,
      });
      assert.equal(out.status, 200);
      assert.equal(out.headers['X-Api-Key-Source'], 'user-login');
      assert.deepEqual(seenAuthA, [`Bearer ${USER_KEY}`]);
      assertNoKeyLeak(out);
    }
  );

  // Case B: User key hits 429 -> fails over to server-fallback
  const seenAuthB = [];
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: SERVER_KEY,
    },
    async (url, init) => {
      if (url.endsWith('/auth/api-keys/resolve')) {
        return new Response(JSON.stringify({ keys: [USER_KEY] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      seenAuthB.push(init.headers.Authorization);
      if (init.headers.Authorization === `Bearer ${USER_KEY}`) {
        return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok-fallback' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    async () => {
      const out = await handler({
        req: {
          method: 'POST',
          headers: { Authorization: 'Bearer valid-session' },
          body: { messages: [{ role: 'user', content: 'Hi' }], stream: false },
        },
        res: createMockRes(),
        log,
        error,
      });
      assert.equal(out.status, 200);
      assert.equal(out.headers['X-Api-Key-Source'], 'server-fallback');
      assert.deepEqual(seenAuthB, [`Bearer ${USER_KEY}`, `Bearer ${SERVER_KEY}`]);
      assertNoKeyLeak(out);
    }
  );

  // Case C: REQUIRE_USER_API_KEY=true + user key 429 -> returns 429 without using server key
  const seenAuthC = [];
  await withMockedEnvAndFetch(
    {
      AUTH_API_URL: 'https://api.example.com',
      NVIDIA_API_KEY: SERVER_KEY,
      REQUIRE_USER_API_KEY: 'true',
    },
    async (url, init) => {
      if (url.endsWith('/auth/api-keys/resolve')) {
        return new Response(JSON.stringify({ keys: [USER_KEY] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      seenAuthC.push(init.headers.Authorization);
      return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    },
    async () => {
      const out = await handler({
        req: {
          method: 'POST',
          headers: { Authorization: 'Bearer valid-session' },
          body: { messages: [{ role: 'user', content: 'Hi' }], stream: false },
        },
        res: createMockRes(),
        log,
        error,
      });
      assert.equal(out.status, 429);
      assert.deepEqual(seenAuthC, [`Bearer ${USER_KEY}`]);
      assertNoKeyLeak(out);
    }
  );
});

test('chat proxy forwards high max_tokens up to 32768 and clamps larger values', async () => {
  const seenMaxTokens = [];
  await withMockedEnvAndFetch(
    { NVIDIA_API_KEY: 'nvapi-server-high-task-test-key' },
    async (_url, init) => {
      const parsed = JSON.parse(init.body);
      seenMaxTokens.push(parsed.max_tokens);
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'ok' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    async () => {
      for (const requested of [16384, 32768, 65536]) {
        const out = await handler({
          req: {
            method: 'POST',
            headers: {},
            body: {
              messages: [{ role: 'user', content: 'Build full app' }],
              max_tokens: requested,
              stream: false,
            },
          },
          res: createMockRes(),
          log: () => {},
          error: () => {},
        });
        assert.equal(out.status, 200);
      }
      assert.deepEqual(seenMaxTokens, [16384, 32768, 32768]);
    }
  );
});

test('server key pool rotates 1 -> 2 -> 3 -> 4 and wraps back to 1 on repeated 429', async () => {
  const K1 = 'nvapi-pool-key-aaaa1';
  const K2 = 'nvapi-pool-key-bbbb2';
  const K3 = 'nvapi-pool-key-cccc3';
  const K4 = 'nvapi-pool-key-dddd4';
  const seenAuth = [];
  const logs = [];
  const log = (m) => logs.push(String(m));

  await withMockedEnvAndFetch(
    { NVIDIA_API_KEYS: `${K1}, ${K2}, ${K3}, ${K4}` },
    async (_url, init) => {
      const auth = init.headers.Authorization;
      seenAuth.push(auth);
      if (auth === `Bearer ${K4}`) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'ok-on-key4' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: 'Rate limit (40rpm)' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    },
    async () => {
      const out = await handler({
        req: {
          method: 'POST',
          headers: {},
          body: { messages: [{ role: 'user', content: 'Hi' }], stream: false },
        },
        res: createMockRes(),
        log,
        error: log,
      });
      assert.equal(out.status, 200);
      assert.equal(out.headers['X-Api-Key-Source'], 'server-default');
      assert.deepEqual(seenAuth, [
        `Bearer ${K1}`,
        `Bearer ${K2}`,
        `Bearer ${K3}`,
        `Bearer ${K4}`,
      ]);
      const serialized = JSON.stringify({ logs, headers: out.headers, body: out.body });
      for (const key of [K1, K2, K3, K4]) {
        assert.equal(serialized.includes(key), false, 'Server API key leaked');
      }
    }
  );

  // All 4 keys rate-limited -> second round starts again at key #1 (wrap), then gives up.
  const seenAuthAll429 = [];
  await withMockedEnvAndFetch(
    { NVIDIA_API_KEYS: `${K1}, ${K2}, ${K3}, ${K4}` },
    async (_url, init) => {
      seenAuthAll429.push(init.headers.Authorization);
      return new Response(JSON.stringify({ error: 'Rate limit (40rpm)' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    },
    async () => {
      const out = await handler({
        req: {
          method: 'POST',
          headers: {},
          body: { messages: [{ role: 'user', content: 'Hi' }], stream: false },
        },
        res: createMockRes(),
        log,
        error: log,
      });
      assert.equal(out.status, 429);
      assert.deepEqual(seenAuthAll429, [
        `Bearer ${K1}`,
        `Bearer ${K2}`,
        `Bearer ${K3}`,
        `Bearer ${K4}`,
        `Bearer ${K1}`,
        `Bearer ${K2}`,
        `Bearer ${K3}`,
        `Bearer ${K4}`,
      ]);
    }
  );
});
