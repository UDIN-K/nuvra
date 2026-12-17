import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addUserApiKeys,
  buildCpanelEndpoint,
  changeUserPassword,
  deleteUserApiKey,
  getLocalActiveApiKeys,
  listUserApiKeys,
  loginDemoAccount,
  loginUser,
  maskApiKeyHint,
  mergeWorkspaceSnapshots,
  parseBulkApiKeysInput,
  pullWorkspaceSync,
  pushWorkspaceSync,
  registerUser,
  updateUserApiKey,
  updateUserProfile,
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
    { name: 'Sari Kusuma', avatarColor: '#2563EB' },
    store
  );
  assert.equal(updated.ok, true);
  assert.equal(updated.session?.user.name, 'Sari Kusuma');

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
