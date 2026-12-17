import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addUserApiKeys,
  buildCpanelEndpoint,
  canUploadToCpanel,
  changeUserPassword,
  deleteUserApiKey,
  formatCpanelFetchError,
  getLocalActiveApiKeys,
  listUserApiKeys,
  loginDemoAccount,
  loginUser,
  maskApiKeyHint,
  mergeWorkspaceSnapshots,
  normalizeCpanelBaseUrl,
  parseBulkApiKeysInput,
  pullWorkspaceSync,
  pushWorkspaceSync,
  registerUser,
  testCpanelHealth,
  updateUserApiKey,
  updateUserProfile,
  uploadUserFile,
  validateCpanelConfig,
  validateLoginInput,
  validateRegisterInput,
  type StorageLike,
  type WorkspaceSnapshot,
} from './cpanelSyncClient';
import { createConversation } from '../utils/chatStorage';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('validates login and registration inputs accurately', () => {
  const badLogin = validateLoginInput({ email: 'not-an-email', password: '123' });
  assert.equal(badLogin.valid, false);
  assert.ok(badLogin.errors.email);
  assert.ok(badLogin.errors.password);

  const badReg = validateRegisterInput({
    name: 'A',
    email: 'user@example.com',
    password: 'password123',
    confirmPassword: 'different',
  });
  assert.equal(badReg.valid, false);
  assert.ok(badReg.errors.name);
  assert.ok(badReg.errors.confirmPassword);

  const goodReg = validateRegisterInput({
    name: 'Rafi Pratama',
    email: 'rafi@example.com',
    password: 'password123',
    confirmPassword: 'password123',
  });
  assert.equal(goodReg.valid, true);
});

test('validates cPanel URL config and builds clean endpoint paths', () => {
  assert.equal(
    validateCpanelConfig({
      mode: 'local-fallback',
      apiBaseUrl: '',
      autoSync: true,
    }).valid,
    true
  );

  assert.equal(
    validateCpanelConfig({
      mode: 'cpanel-api',
      apiBaseUrl: '',
      autoSync: true,
    }).valid,
    false
  );

  assert.equal(
    validateCpanelConfig({
      mode: 'cpanel-api',
      apiBaseUrl: 'https://studio.domain.com/api/',
      autoSync: true,
    }).valid,
    true
  );

  assert.equal(
    buildCpanelEndpoint('https://studio.domain.com/api/', '/auth/login'),
    'https://studio.domain.com/api/auth/login'
  );
  assert.equal(
    buildCpanelEndpoint('/api', 'sync/state'),
    '/api/sync/state'
  );
});

test('local fallback handles registration, duplicate rejection, login, profile update, and password change', async () => {
  const store = createMemoryStorage();
  const cfg = { mode: 'local-fallback' as const, apiBaseUrl: '', autoSync: true };

  const reg = await registerUser(
    cfg,
    {
      name: 'Sari Dewi',
      email: 'Sari@Example.com',
      password: 'secretpassword',
      confirmPassword: 'secretpassword',
    },
    store
  );
  assert.equal(reg.ok, true);
  assert.equal(reg.session?.user.email, 'sari@example.com');

  const dup = await registerUser(
    cfg,
    {
      name: 'Sari Clone',
      email: 'sari@example.com',
      password: 'secretpassword',
      confirmPassword: 'secretpassword',
    },
    store
  );
  assert.equal(dup.ok, false);

  const wrongLogin = await loginUser(
    cfg,
    { email: 'sari@example.com', password: 'wrongpassword' },
    store
  );
  assert.equal(wrongLogin.ok, false);

  const rightLogin = await loginUser(
    cfg,
    { email: 'sari@example.com', password: 'secretpassword' },
    store
  );
  assert.equal(rightLogin.ok, true);

  const updated = await updateUserProfile(
    cfg,
    rightLogin.session!,
    {
      name: 'Sari Kusuma',
      avatarColor: '#2563EB',
      avatarUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
    },
    store
  );
  assert.equal(updated.ok, true);
  assert.equal(updated.session?.user.name, 'Sari Kusuma');
  assert.equal(
    updated.session?.user.avatarUrl,
    'data:image/webp;base64,UklGRh4AAABXRUJQVlA4'
  );

  const cleared = await updateUserProfile(
    cfg,
    updated.session!,
    {
      name: 'Sari Kusuma',
      avatarColor: '#2563EB',
      avatarUrl: null,
    },
    store
  );
  assert.equal(cleared.ok, true);
  assert.equal(cleared.session?.user.avatarUrl, undefined);

  const pwOk = await changeUserPassword(
    cfg,
    updated.session!,
    {
      currentPassword: 'secretpassword',
      newPassword: 'newsecretpassword',
      confirmPassword: 'newsecretpassword',
    },
    store
  );
  assert.equal(pwOk.ok, true);

  const relogin = await loginUser(
    cfg,
    { email: 'sari@example.com', password: 'newsecretpassword' },
    store
  );
  assert.equal(relogin.ok, true);
});

test('local fallback syncs and merges workspace snapshots deterministically', async () => {
  const store = createMemoryStorage();
  const cfg = { mode: 'local-fallback' as const, apiBaseUrl: '', autoSync: true };
  const session = await loginDemoAccount(store);

  const convOlder = createConversation({ id: 'c1', title: 'Old Title', updatedAt: 100 });
  const convNewer = createConversation({ id: 'c1', title: 'Updated Title', updatedAt: 200 });
  const convRemoteOnly = createConversation({ id: 'c2', title: 'Remote Chat', updatedAt: 150 });

  const localSnap: WorkspaceSnapshot = {
    conversations: [convNewer],
    customPrompts: [],
    customSkills: [],
    installedSkillIds: ['ethos-explore'],
    updatedAt: 200,
  };
  const remoteSnap: WorkspaceSnapshot = {
    conversations: [convOlder, convRemoteOnly],
    customPrompts: [],
    customSkills: [],
    installedSkillIds: ['grill-me'],
    updatedAt: 180,
  };

  const merged = mergeWorkspaceSnapshots(localSnap, remoteSnap);
  assert.equal(merged.conversations.length, 2);
  assert.equal(merged.conversations.find((c) => c.id === 'c1')?.title, 'Updated Title');
  assert.deepEqual(merged.installedSkillIds.sort(), ['ethos-explore', 'grill-me']);

  const pushed = await pushWorkspaceSync(cfg, session, merged, store);
  assert.equal(pushed.ok, true);

  const pulled = await pullWorkspaceSync(cfg, session, store);
  assert.equal(pulled.ok, true);
  assert.equal(pulled.snapshot?.conversations.length, 2);
});

test('parseBulkApiKeysInput and maskApiKeyHint handle labeled, unlabeled, and invalid keys', () => {
  assert.equal(maskApiKeyHint('nvapi-1234567890abcdef'), 'nvapi-••••cdef');
  assert.equal(maskApiKeyHint('short'), '*****');

  const parsed = parseBulkApiKeysInput(
    [
      '# comment line',
      'Primary Key | nvapi-alpha12345678',
      'Backup, nvapi-beta87654321',
      'nvapi-gamma11223344',
      'bad',
      'has space nvapi-invalid',
    ].join('\n')
  );

  assert.equal(parsed.invalidLines, 2);
  assert.equal(parsed.entries.length, 3);
  assert.deepEqual(parsed.entries[0], {
    label: 'Primary Key',
    apiKey: 'nvapi-alpha12345678',
    provider: 'nvidia',
  });
  assert.deepEqual(parsed.entries[1], {
    label: 'Backup',
    apiKey: 'nvapi-beta87654321',
    provider: 'nvidia',
  });
  assert.equal(parsed.entries[2].label, 'NVIDIA Key #3');
  assert.equal(parsed.entries[2].apiKey, 'nvapi-gamma11223344');
});

test('local fallback manages per-user multi-API-key pool (add, pause, promote primary, delete)', async () => {
  const store = createMemoryStorage();
  const cfg = { mode: 'local-fallback' as const, apiBaseUrl: '', autoSync: true };
  const session = await loginDemoAccount(store);

  const added = await addUserApiKeys(
    cfg,
    session,
    [
      { label: 'Key One', apiKey: 'nvapi-one11111111', provider: 'nvidia' },
      { label: 'Key Two', apiKey: 'nvapi-two22222222', provider: 'nvidia' },
      { label: 'Key Three', apiKey: 'nvapi-three333333', provider: 'openai-compatible' },
    ],
    store
  );
  assert.equal(added.ok, true);
  assert.equal(added.keys.length, 3);
  assert.equal(added.keys[0].keyHint, 'nvapi-••••1111');

  assert.deepEqual(getLocalActiveApiKeys(session, store), [
    'nvapi-one11111111',
    'nvapi-two22222222',
    'nvapi-three333333',
  ]);

  // Pause Key One and promote Key Three to primary
  await updateUserApiKey(cfg, session, added.keys[0].id, { isActive: false }, store);
  await updateUserApiKey(cfg, session, added.keys[2].id, { makePrimary: true }, store);

  assert.deepEqual(getLocalActiveApiKeys(session, store), [
    'nvapi-three333333',
    'nvapi-two22222222',
  ]);

  // Delete Key Two
  const delRes = await deleteUserApiKey(cfg, session, added.keys[1].id, store);
  assert.equal(delRes.ok, true);

  const listed = await listUserApiKeys(cfg, session, store);
  assert.equal(listed.ok, true);
  assert.equal(listed.keys.length, 2);
  assert.equal(listed.keys[0].label, 'Key Three');
  assert.equal(listed.keys[1].isActive, false);
});

test('canUploadToCpanel and uploadUserFile validate inputs, send Bearer POST, and map HTTP 413', async () => {
  const localCfg = { mode: 'local-fallback' as const, apiBaseUrl: '', autoSync: false };
  const cpanelCfg = {
    mode: 'cpanel-api' as const,
    apiBaseUrl: 'https://api.example.test/',
    autoSync: false,
  };
  const cpanelSession = {
    token: 'tok_test_123',
    source: 'cpanel-api' as const,
    user: {
      id: 'usr_1',
      name: 'Tester',
      email: 'tester@example.test',
      role: 'user' as const,
      avatarColor: '#059669',
      createdAt: 1,
    },
  };
  const localSession = { ...cpanelSession, source: 'local-fallback' as const };

  assert.equal(canUploadToCpanel(localCfg, localSession), false);
  assert.equal(canUploadToCpanel(cpanelCfg, localSession), false);
  assert.equal(canUploadToCpanel(cpanelCfg, null), false);
  assert.equal(canUploadToCpanel(cpanelCfg, cpanelSession), true);

  const sampleFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
  const localRes = await uploadUserFile(localCfg, localSession, sampleFile);
  assert.equal(localRes.ok, false);

  const emptyFile = new File([], 'empty.txt', { type: 'text/plain' });
  const emptyRes = await uploadUserFile(cpanelCfg, cpanelSession, emptyFile);
  assert.equal(emptyRes.ok, false);
  assert.match(emptyRes.error || '', /empty/i);

  const hugeFile = new File(['x'], 'huge.zip', { type: 'application/zip' });
  Object.defineProperty(hugeFile, 'size', { value: 101 * 1024 * 1024 });
  const hugeRes = await uploadUserFile(cpanelCfg, cpanelSession, hugeFile);
  assert.equal(hugeRes.ok, false);
  assert.match(hugeRes.error || '', /100 MB/);

  const originalFetch = globalThis.fetch;
  try {
    let seenUrl = '';
    let seenMethod = '';
    let seenAuth = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      seenUrl = String(input);
      seenMethod = init?.method || '';
      const headers = new Headers(init?.headers);
      seenAuth = headers.get('Authorization') || '';
      return new Response(
        JSON.stringify({
          upload: {
            id: 'upl_0123456789abcdef',
            name: 'notes.txt',
            mimeType: 'text/plain',
            size: 5,
            createdAt: 1700000000000,
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    let lastPct = 0;
    const okRes = await uploadUserFile(cpanelCfg, cpanelSession, sampleFile, {
      onProgress: (pct) => {
        lastPct = pct;
      },
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.upload?.id, 'upl_0123456789abcdef');
    assert.equal(lastPct, 100);
    assert.equal(seenUrl, 'https://api.example.test/uploads');
    assert.equal(seenMethod, 'POST');
    assert.equal(seenAuth, 'Bearer tok_test_123');

    globalThis.fetch = (async () =>
      new Response('Payload Too Large', { status: 413 })) as typeof fetch;
    const res413 = await uploadUserFile(cpanelCfg, cpanelSession, sampleFile);
    assert.equal(res413.ok, false);
    assert.equal(res413.status, 413);
    assert.match(res413.error || '', /upload_max_filesize\s*=\s*100M/i);
    assert.match(res413.error || '', /post_max_size\s*=\s*105M/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('normalizeCpanelBaseUrl, validateCpanelConfig, and formatCpanelFetchError handle bare hosts, unsafe URLs, and CORS', async () => {
  assert.equal(normalizeCpanelBaseUrl('api.udink.xyz'), 'https://api.udink.xyz');
  assert.equal(normalizeCpanelBaseUrl('api.udink.xyz/api/'), 'https://api.udink.xyz/api');
  assert.equal(normalizeCpanelBaseUrl('localhost:8080/'), 'http://localhost:8080');
  assert.equal(normalizeCpanelBaseUrl('/api/'), '/api');
  assert.equal(buildCpanelEndpoint('api.udink.xyz', '/health'), 'https://api.udink.xyz/health');

  assert.equal(validateCpanelConfig({ mode: 'cpanel-api', apiBaseUrl: 'api.udink.xyz', autoSync: false }).valid, true);
  assert.equal(validateCpanelConfig({ mode: 'cpanel-api', apiBaseUrl: 'javascript:alert(1)', autoSync: false }).valid, false);
  assert.equal(validateCpanelConfig({ mode: 'cpanel-api', apiBaseUrl: '//evil.test', autoSync: false }).valid, false);
  assert.equal(validateCpanelConfig({ mode: 'cpanel-api', apiBaseUrl: 'https://user:pass@api.udink.xyz', autoSync: false }).valid, false);
  assert.equal(validateCpanelConfig({ mode: 'cpanel-api', apiBaseUrl: 'not-a-host', autoSync: false }).valid, false);

  const corsMsg = formatCpanelFetchError(
    new TypeError('NetworkError when attempting to fetch resource.'),
    'api.udink.xyz',
    'https://app.example.test'
  );
  assert.match(corsMsg, /allowed_origins/);
  assert.match(corsMsg, /https:\/\/app\.example\.test/);

  const mixedMsg = formatCpanelFetchError(
    new TypeError('Failed to fetch'),
    'http://api.udink.xyz',
    'https://app.example.test'
  );
  assert.match(mixedMsg, /mixed content/i);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({ ok: true, service: 'nuvra-cpanel-php-api', uploadMaxBytes: 100 * 1024 * 1024 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;
    const healthOk = await testCpanelHealth({ mode: 'cpanel-api', apiBaseUrl: 'api.udink.xyz', autoSync: false });
    assert.equal(healthOk.ok, true);
    assert.match(healthOk.message, /100 MB/);

    globalThis.fetch = (async () => {
      throw new TypeError('NetworkError when attempting to fetch resource.');
    }) as typeof fetch;
    const healthErr = await testCpanelHealth({ mode: 'cpanel-api', apiBaseUrl: 'api.udink.xyz', autoSync: false });
    assert.equal(healthErr.ok, false);
    assert.match(healthErr.message, /allowed_origins/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
