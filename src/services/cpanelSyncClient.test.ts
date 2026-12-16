import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCpanelEndpoint,
  changeUserPassword,
  loginDemoAccount,
  loginUser,
  mergeWorkspaceSnapshots,
  pullWorkspaceSync,
  pushWorkspaceSync,
  registerUser,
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
