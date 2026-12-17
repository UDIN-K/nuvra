import type {
  AuthSession,
  Conversation,
  CpanelSyncConfig,
  HermesSkill,
  PromptTemplate,
  UserAccount,
  UserApiKeyItem,
  UserApiKeyProvider,
} from '../types/chat';
import {
  formatFileSize,
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_LABEL,
} from '../utils/documentHelpers';
import { isSafeAvatarUrl } from '../utils/avatarImage';

export const LOCAL_USERS_STORAGE_KEY = 'nuvra_studio_local_users_v1';
export const LOCAL_USER_SYNC_PREFIX = 'nuvra_studio_user_sync_v1_';
export const LOCAL_USER_API_KEYS_PREFIX = 'nuvra_studio_user_api_keys_v1_';
export const LOCAL_USER_AVATAR_PREFIX = 'nuvra_studio_user_avatar_v1_';

export const AVATAR_COLORS = [
  '#059669',
  '#2563EB',
  '#7C3AED',
  '#D97706',
  '#DC2626',
  '#0D9488',
];

export interface AuthValidationErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface CpanelConfigValidationResult {
  valid: boolean;
  error?: string;
}

export interface WorkspaceSnapshot {
  conversations: Conversation[];
  customPrompts: PromptTemplate[];
  customSkills: HermesSkill[];
  installedSkillIds: string[];
  updatedAt: number;
}

export interface StoredLocalUser {
  user: UserAccount;
  passwordHash: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getBrowserStorage(override?: StorageLike): StorageLike | null {
  if (override) return override;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // Ignore unavailable storage
  }
  return null;
}

function getCachedUserAvatar(userId: string, storage?: StorageLike): string | undefined {
  const store = getBrowserStorage(storage);
  if (!store || !userId) return undefined;
  try {
    const raw = store.getItem(`${LOCAL_USER_AVATAR_PREFIX}${userId}`);
    return raw && isSafeAvatarUrl(raw) ? raw : undefined;
  } catch {
    return undefined;
  }
}

function saveCachedUserAvatar(
  userId: string,
  avatarUrl: string | undefined,
  storage?: StorageLike
): void {
  const store = getBrowserStorage(storage);
  if (!store || !userId) return;
  try {
    const key = `${LOCAL_USER_AVATAR_PREFIX}${userId}`;
    if (avatarUrl && isSafeAvatarUrl(avatarUrl)) {
      store.setItem(key, avatarUrl);
    } else {
      store.removeItem(key);
    }
  } catch {
    // Ignore quota failures
  }
}

export function getUserInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function simpleLocalDigest(raw: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `loc_${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}

export function normalizeCpanelBaseUrl(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('/')) {
    return trimmed === '/' ? '/' : trimmed.replace(/\/+$/, '');
  }
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)) {
    return `http://${trimmed}`.replace(/\/+$/, '');
  }
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d+(?:\/|$))/.test(trimmed)) {
    return `https://${trimmed}`.replace(/\/+$/, '');
  }
  return trimmed.replace(/\/+$/, '');
}

export function validateCpanelConfig(
  config: CpanelSyncConfig
): CpanelConfigValidationResult {
  if (config.mode === 'local-fallback') {
    return { valid: true };
  }
  const url = normalizeCpanelBaseUrl(config.apiBaseUrl);
  if (!url) {
    return {
      valid: false,
      error: 'Enter your cPanel API base URL (e.g. https://yourdomain.com/api or /api).',
    };
  }
  if (url.startsWith('/')) {
    if (url.startsWith('//') || !/^\/[a-zA-Z0-9._~/-]*$/.test(url)) {
      return {
        valid: false,
        error: 'Enter a valid https:// URL or relative /api path on your cPanel domain.',
      };
    }
    return { valid: true };
  }
  if (/\s/.test(url)) {
    return {
      valid: false,
      error: 'cPanel API URL cannot contain spaces.',
    };
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        error: 'Enter a valid https:// URL or relative /api path on your cPanel domain.',
      };
    }
    if (parsed.username || parsed.password) {
      return {
        valid: false,
        error: 'cPanel API URL must not include a username or password.',
      };
    }
    if (!parsed.hostname || (parsed.hostname !== 'localhost' && !parsed.hostname.includes('.'))) {
      return {
        valid: false,
        error: 'Enter a valid domain name (e.g. https://api.yourdomain.com).',
      };
    }
    return { valid: true };
  } catch {
    return {
      valid: false,
      error: 'Enter a valid https:// URL or relative /api path on your cPanel domain.',
    };
  }
}

export function buildCpanelEndpoint(baseUrl: string, routePath: string): string {
  const cleanBase = normalizeCpanelBaseUrl(baseUrl).replace(/\/+$/, '');
  const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${cleanBase}${cleanRoute}`;
}

export function formatCpanelFetchError(
  err: unknown,
  targetUrl: string,
  browserOrigin = typeof window !== 'undefined' ? window.location?.origin || '' : ''
): string {
  const raw =
    err instanceof Error ? err.message : String(err || 'Unable to reach cPanel API.');
  if (/networkerror|failed to fetch|load failed|cors/i.test(raw)) {
    const cleanTarget = normalizeCpanelBaseUrl(targetUrl) || 'cPanel API';
    if (browserOrigin.startsWith('https://') && cleanTarget.startsWith('http://')) {
      return `Blocked mixed content reaching ${cleanTarget}. This app is served over HTTPS, so use https:// for your cPanel API URL.`;
    }
    const originHint = browserOrigin
      ? ` Add '${browserOrigin}' to 'allowed_origins' in your cPanel config.php (without a trailing slash).`
      : " Check that 'allowed_origins' in your cPanel config.php includes your frontend origin.";
    return `CORS / Network blocked reaching ${cleanTarget}.${originHint}`;
  }
  return raw || 'Unable to reach cPanel API.';
}

export function validateLoginInput(input: {
  email: string;
  password: string;
}): { valid: boolean; errors: AuthValidationErrors } {
  const errors: AuthValidationErrors = {};
  const email = input.email.trim();
  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  if (!input.password) {
    errors.password = 'Password is required.';
  } else if (input.password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateRegisterInput(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): { valid: boolean; errors: AuthValidationErrors } {
  const base = validateLoginInput({ email: input.email, password: input.password });
  const errors: AuthValidationErrors = { ...base.errors };

  if (!input.name.trim()) {
    errors.name = 'Full name is required.';
  } else if (input.name.trim().length < 2) {
    errors.name = 'Name must be at least 2 characters.';
  }

  if (input.password && input.password.length < 8) {
    errors.password = 'Use at least 8 characters for your password.';
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Confirm your password.';
  } else if (input.password !== input.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validatePasswordChangeInput(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): { valid: boolean; errors: AuthValidationErrors } {
  const errors: AuthValidationErrors = {};
  if (!input.currentPassword) {
    errors.currentPassword = 'Enter your current password.';
  }
  if (!input.newPassword) {
    errors.newPassword = 'Enter a new password.';
  } else if (input.newPassword.length < 8) {
    errors.newPassword = 'New password must be at least 8 characters.';
  }
  if (!input.confirmPassword) {
    errors.confirmPassword = 'Confirm your new password.';
  } else if (input.newPassword !== input.confirmPassword) {
    errors.confirmPassword = 'New passwords do not match.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

function loadLocalUsers(storage?: StorageLike): StoredLocalUser[] {
  const store = getBrowserStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(LOCAL_USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalUsers(users: StoredLocalUser[], storage?: StorageLike): void {
  const store = getBrowserStorage(storage);
  if (!store) return;
  try {
    store.setItem(LOCAL_USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Ignore quota failure
  }
}

function createToken(userId: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `nv_${userId}_${rand}`;
}

export async function registerUser(
  config: CpanelSyncConfig,
  input: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
  },
  storage?: StorageLike
): Promise<{ ok: boolean; session?: AuthSession; error?: string }> {
  const check = validateRegisterInput(input);
  if (!check.valid) {
    const first = Object.values(check.errors)[0] || 'Invalid registration details.';
    return { ok: false, error: first };
  }

  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanName = input.name.trim();

  if (config.mode === 'cpanel-api') {
    const cfgCheck = validateCpanelConfig(config);
    if (!cfgCheck.valid) return { ok: false, error: cfgCheck.error };

    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/register'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: normalizedEmail,
          password: input.password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error:
            (data as { error?: string; message?: string })?.error ||
            (data as { message?: string })?.message ||
            `Registration failed (HTTP ${res.status}).`,
        };
      }
      const typed = data as { token?: string; user?: UserAccount };
      if (!typed.token || !typed.user) {
        return { ok: false, error: 'cPanel API returned an incomplete auth session.' };
      }
      return {
        ok: true,
        session: {
          token: typed.token,
          user: typed.user,
          source: 'cpanel-api',
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  // Local fallback registration
  const users = loadLocalUsers(storage);
  if (users.some((u) => u.user.email.toLowerCase() === normalizedEmail)) {
    return { ok: false, error: 'An account with this email already exists.' };
  }

  const userId = `usr_${Date.now().toString(36)}`;
  const user: UserAccount = {
    id: userId,
    name: cleanName,
    email: normalizedEmail,
    role: 'user',
    avatarColor: pickAvatarColor(normalizedEmail),
    createdAt: Date.now(),
  };

  users.push({
    user,
    passwordHash: simpleLocalDigest(input.password),
  });
  saveLocalUsers(users, storage);

  return {
    ok: true,
    session: {
      token: createToken(userId),
      user,
      source: 'local-fallback',
    },
  };
}

export async function loginUser(
  config: CpanelSyncConfig,
  input: { email: string; password: string },
  storage?: StorageLike
): Promise<{ ok: boolean; session?: AuthSession; error?: string }> {
  const check = validateLoginInput(input);
  if (!check.valid) {
    const first = Object.values(check.errors)[0] || 'Invalid credentials.';
    return { ok: false, error: first };
  }

  const normalizedEmail = input.email.trim().toLowerCase();

  if (config.mode === 'cpanel-api') {
    const cfgCheck = validateCpanelConfig(config);
    if (!cfgCheck.valid) return { ok: false, error: cfgCheck.error };

    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: normalizedEmail,
          password: input.password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error:
            (data as { error?: string; message?: string })?.error ||
            (data as { message?: string })?.message ||
            `Login failed (HTTP ${res.status}).`,
        };
      }
      const typed = data as { token?: string; user?: UserAccount };
      if (!typed.token || !typed.user) {
        return { ok: false, error: 'cPanel API returned an incomplete auth session.' };
      }
      const hydratedAvatar =
        typed.user.avatarUrl && isSafeAvatarUrl(typed.user.avatarUrl)
          ? typed.user.avatarUrl
          : getCachedUserAvatar(typed.user.id, storage);
      return {
        ok: true,
        session: {
          token: typed.token,
          user: {
            ...typed.user,
            ...(hydratedAvatar ? { avatarUrl: hydratedAvatar } : {}),
          },
          source: 'cpanel-api',
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const users = loadLocalUsers(storage);
  const found = users.find((u) => u.user.email.toLowerCase() === normalizedEmail);
  if (!found || found.passwordHash !== simpleLocalDigest(input.password)) {
    return { ok: false, error: 'Incorrect email or password.' };
  }

  return {
    ok: true,
    session: {
      token: createToken(found.user.id),
      user: found.user,
      source: 'local-fallback',
    },
  };
}

export async function loginDemoAccount(
  storage?: StorageLike
): Promise<AuthSession> {
  const demoEmail = 'demo@nuvra.studio';
  const users = loadLocalUsers(storage);
  let found = users.find((u) => u.user.email === demoEmail);
  if (!found) {
    found = {
      user: {
        id: 'usr_demo',
        name: 'Studio Member',
        email: demoEmail,
        role: 'user',
        avatarColor: '#059669',
        createdAt: Date.now(),
      },
      passwordHash: simpleLocalDigest('demo12345'),
    };
    users.push(found);
    saveLocalUsers(users, storage);
  }
  return {
    token: createToken(found.user.id),
    user: found.user,
    source: 'local-fallback',
  };
}

export async function updateUserProfile(
  config: CpanelSyncConfig,
  session: AuthSession,
  patch: { name: string; avatarColor: string; avatarUrl?: string | null },
  storage?: StorageLike
): Promise<{ ok: boolean; session?: AuthSession; error?: string }> {
  const cleanName = patch.name.trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.' };
  }

  let nextAvatarUrl: string | undefined = session.user.avatarUrl;
  if (patch.avatarUrl === null) {
    nextAvatarUrl = undefined;
  } else if (typeof patch.avatarUrl === 'string') {
    const trimmedUrl = patch.avatarUrl.trim();
    if (!trimmedUrl) {
      nextAvatarUrl = undefined;
    } else if (!isSafeAvatarUrl(trimmedUrl)) {
      return {
        ok: false,
        error: 'Format foto profil tidak valid. Gunakan JPG, PNG, atau WebP.',
      };
    } else {
      nextAvatarUrl = trimmedUrl;
    }
  }

  if (config.mode === 'cpanel-api') {
    const cfgCheck = validateCpanelConfig(config);
    if (!cfgCheck.valid) return { ok: false, error: cfgCheck.error };

    try {
      const payload: Record<string, unknown> = {
        name: cleanName,
        avatarColor: patch.avatarColor,
      };
      if (patch.avatarUrl !== undefined) {
        payload.avatarUrl = nextAvatarUrl ?? null;
      }

      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/profile'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error:
            (data as { error?: string })?.error ||
            `Profile update failed (HTTP ${res.status}).`,
        };
      }
      saveCachedUserAvatar(session.user.id, nextAvatarUrl, storage);
      const serverUser = (data as { user?: UserAccount }).user;
      const nextUser: UserAccount = {
        ...(serverUser || session.user),
        name: serverUser?.name || cleanName,
        avatarColor: serverUser?.avatarColor || patch.avatarColor,
        avatarUrl:
          patch.avatarUrl === null
            ? undefined
            : serverUser?.avatarUrl && isSafeAvatarUrl(serverUser.avatarUrl)
            ? serverUser.avatarUrl
            : nextAvatarUrl,
      };
      return { ok: true, session: { ...session, user: nextUser } };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const users = loadLocalUsers(storage);
  const idx = users.findIndex((u) => u.user.id === session.user.id);
  const updatedUser: UserAccount = {
    ...session.user,
    name: cleanName,
    avatarColor: patch.avatarColor,
    avatarUrl: nextAvatarUrl,
  };
  if (idx >= 0) {
    users[idx] = { ...users[idx], user: updatedUser };
    saveLocalUsers(users, storage);
  }
  saveCachedUserAvatar(session.user.id, nextAvatarUrl, storage);
  return { ok: true, session: { ...session, user: updatedUser } };
}

export async function changeUserPassword(
  config: CpanelSyncConfig,
  session: AuthSession,
  input: { currentPassword: string; newPassword: string; confirmPassword: string },
  storage?: StorageLike
): Promise<{ ok: boolean; error?: string }> {
  const check = validatePasswordChangeInput(input);
  if (!check.valid) {
    return {
      ok: false,
      error: Object.values(check.errors)[0] || 'Invalid password input.',
    };
  }

  if (config.mode === 'cpanel-api') {
    const cfgCheck = validateCpanelConfig(config);
    if (!cfgCheck.valid) return { ok: false, error: cfgCheck.error };

    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/password'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({
          currentPassword: input.currentPassword,
          newPassword: input.newPassword,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        return {
          ok: false,
          error:
            (data as { error?: string })?.error ||
            `Password update failed (HTTP ${res.status}).`,
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const users = loadLocalUsers(storage);
  const idx = users.findIndex((u) => u.user.id === session.user.id);
  if (idx < 0) {
    return { ok: false, error: 'Local user record not found.' };
  }
  if (users[idx].passwordHash !== simpleLocalDigest(input.currentPassword)) {
    return { ok: false, error: 'Current password is incorrect.' };
  }
  users[idx].passwordHash = simpleLocalDigest(input.newPassword);
  saveLocalUsers(users, storage);
  return { ok: true };
}

export async function logoutUser(
  config: CpanelSyncConfig,
  session: AuthSession | null
): Promise<void> {
  if (!session || config.mode !== 'cpanel-api' || !config.apiBaseUrl.trim()) {
    return;
  }
  try {
    await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/logout'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        Accept: 'application/json',
      },
    });
  } catch {
    // Always allow client-side sign-out even if server is unreachable
  }
}

export async function testCpanelHealth(
  config: CpanelSyncConfig
): Promise<{ ok: boolean; message: string }> {
  if (config.mode === 'local-fallback') {
    return {
      ok: true,
      message: 'Local fallback mode active — accounts and snapshots are stored in this browser.',
    };
  }
  const check = validateCpanelConfig(config);
  if (!check.valid) {
    return { ok: false, message: check.error || 'Invalid cPanel API URL.' };
  }

  try {
    const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/health'), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { ok: false, message: `cPanel API responded with HTTP ${res.status}.` };
    }
    const data = (await res.json().catch(() => null)) as { uploadMaxBytes?: number } | null;
    const maxBytes = typeof data?.uploadMaxBytes === 'number' ? data.uploadMaxBytes : 0;
    const limitNote = maxBytes > 0 ? ` · max upload ${formatFileSize(maxBytes)}` : '';
    return { ok: true, message: `cPanel API reachable (HTTP ${res.status}${limitNote}).` };
  } catch (err) {
    return {
      ok: false,
      message: formatCpanelFetchError(err, config.apiBaseUrl),
    };
  }
}

export function mergeWorkspaceSnapshots(
  local: WorkspaceSnapshot,
  remote: WorkspaceSnapshot
): WorkspaceSnapshot {
  const convMap = new Map<string, Conversation>();
  for (const item of remote.conversations) {
    convMap.set(item.id, item);
  }
  for (const item of local.conversations) {
    const existing = convMap.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      convMap.set(item.id, item);
    }
  }

  const promptMap = new Map<string, PromptTemplate>();
  for (const p of [...remote.customPrompts, ...local.customPrompts]) {
    promptMap.set(p.id, p);
  }

  const skillMap = new Map<string, HermesSkill>();
  for (const s of [...remote.customSkills, ...local.customSkills]) {
    skillMap.set(s.id, s);
  }

  const installedSkillIds = Array.from(
    new Set([...remote.installedSkillIds, ...local.installedSkillIds])
  );

  return {
    conversations: Array.from(convMap.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    ),
    customPrompts: Array.from(promptMap.values()),
    customSkills: Array.from(skillMap.values()),
    installedSkillIds,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt, Date.now()),
  };
}

export async function pushWorkspaceSync(
  config: CpanelSyncConfig,
  session: AuthSession,
  snapshot: WorkspaceSnapshot,
  storage?: StorageLike
): Promise<{ ok: boolean; syncedAt?: number; error?: string }> {
  const stamped: WorkspaceSnapshot = {
    ...snapshot,
    updatedAt: Date.now(),
  };

  if (config.mode === 'cpanel-api') {
    const check = validateCpanelConfig(config);
    if (!check.valid) return { ok: false, error: check.error };

    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/sync/state'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify(stamped),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return {
          ok: false,
          error:
            (errData as { error?: string })?.error ||
            `Sync upload failed (HTTP ${res.status}).`,
        };
      }
      return { ok: true, syncedAt: stamped.updatedAt };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const store = getBrowserStorage(storage);
  if (store) {
    try {
      store.setItem(
        `${LOCAL_USER_SYNC_PREFIX}${session.user.id}`,
        JSON.stringify(stamped)
      );
    } catch {
      return { ok: false, error: 'Browser storage quota exceeded.' };
    }
  }
  return { ok: true, syncedAt: stamped.updatedAt };
}

export async function pullWorkspaceSync(
  config: CpanelSyncConfig,
  session: AuthSession,
  storage?: StorageLike
): Promise<{ ok: boolean; snapshot?: WorkspaceSnapshot; error?: string }> {
  if (config.mode === 'cpanel-api') {
    const check = validateCpanelConfig(config);
    if (!check.valid) return { ok: false, error: check.error };

    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/sync/state'), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
      });
      if (res.status === 404) {
        return { ok: true };
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        return {
          ok: false,
          error:
            (errData as { error?: string })?.error ||
            `Sync pull failed (HTTP ${res.status}).`,
        };
      }
      const data = (await res.json()) as Partial<WorkspaceSnapshot>;
      if (!Array.isArray(data.conversations)) {
        return { ok: true };
      }
      return {
        ok: true,
        snapshot: {
          conversations: data.conversations,
          customPrompts: Array.isArray(data.customPrompts) ? data.customPrompts : [],
          customSkills: Array.isArray(data.customSkills) ? data.customSkills : [],
          installedSkillIds: Array.isArray(data.installedSkillIds)
            ? data.installedSkillIds
            : [],
          updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const store = getBrowserStorage(storage);
  if (!store) return { ok: true };
  try {
    const raw = store.getItem(`${LOCAL_USER_SYNC_PREFIX}${session.user.id}`);
    if (!raw) return { ok: true };
    const parsed = JSON.parse(raw) as WorkspaceSnapshot;
    return { ok: true, snapshot: parsed };
  } catch {
    return { ok: false, error: 'Corrupted local account snapshot.' };
  }
}

// -----------------------------------------------------------------------------
// Per-User Multi-API-Key Vault (Pulled by Backend via Login Session)
// -----------------------------------------------------------------------------
export interface NewUserApiKeyEntry {
  label?: string;
  apiKey: string;
  provider?: UserApiKeyProvider;
}

interface StoredLocalUserApiKey extends UserApiKeyItem {
  rawKey: string;
}

export function maskApiKeyHint(rawKey: string): string {
  const clean = rawKey.trim();
  if (clean.length <= 8) {
    return '*'.repeat(Math.max(4, clean.length));
  }
  const prefix = clean.startsWith('nvapi-') ? 'nvapi-' : clean.slice(0, 4);
  const tail = clean.slice(-4);
  return `${prefix}••••${tail}`;
}

export function parseBulkApiKeysInput(
  rawText: string,
  defaultProvider: UserApiKeyProvider = 'nvidia'
): { entries: NewUserApiKeyEntry[]; invalidLines: number } {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  const entries: NewUserApiKeyEntry[] = [];
  let invalidLines = 0;

  for (const line of lines) {
    let label = '';
    let apiKey = line;

    const pipeIdx = line.indexOf('|');
    const commaIdx = line.indexOf(',');
    const sepIdx =
      pipeIdx > 0 ? pipeIdx : commaIdx > 0 ? commaIdx : -1;

    if (sepIdx > 0) {
      label = line.slice(0, sepIdx).trim();
      apiKey = line.slice(sepIdx + 1).trim();
    }

    if (apiKey.length < 8 || apiKey.length > 512 || /\s/.test(apiKey)) {
      invalidLines += 1;
      continue;
    }

    entries.push({
      label: label || `NVIDIA Key #${entries.length + 1}`,
      apiKey,
      provider: defaultProvider,
    });
  }

  return { entries, invalidLines };
}

function loadLocalApiKeyRecords(
  userId: string,
  storage?: StorageLike
): StoredLocalUserApiKey[] {
  const store = getBrowserStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(`${LOCAL_USER_API_KEYS_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalApiKeyRecords(
  userId: string,
  records: StoredLocalUserApiKey[],
  storage?: StorageLike
): void {
  const store = getBrowserStorage(storage);
  if (!store) return;
  try {
    store.setItem(`${LOCAL_USER_API_KEYS_PREFIX}${userId}`, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

function toPublicApiKeyItem(rec: StoredLocalUserApiKey): UserApiKeyItem {
  return {
    id: rec.id,
    label: rec.label,
    provider: rec.provider,
    keyHint: rec.keyHint,
    isActive: rec.isActive,
    priority: rec.priority,
    lastUsedAt: rec.lastUsedAt ?? null,
    createdAt: rec.createdAt,
  };
}

export function getLocalActiveApiKeys(
  session: AuthSession | null,
  storage?: StorageLike
): string[] {
  if (!session || session.source !== 'local-fallback') return [];
  return loadLocalApiKeyRecords(session.user.id, storage)
    .filter((rec) => rec.isActive && rec.rawKey.trim().length >= 8)
    .sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt)
    .map((rec) => rec.rawKey.trim());
}

export async function listUserApiKeys(
  config: CpanelSyncConfig,
  session: AuthSession,
  storage?: StorageLike
): Promise<{ ok: boolean; keys: UserApiKeyItem[]; error?: string }> {
  if (config.mode === 'cpanel-api' && session.source === 'cpanel-api') {
    const check = validateCpanelConfig(config);
    if (!check.valid) return { ok: false, keys: [], error: check.error };
    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/api-keys'), {
        headers: {
          Authorization: `Bearer ${session.token}`,
          Accept: 'application/json',
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          keys: [],
          error: (data as { error?: string })?.error || `Failed to load API keys (HTTP ${res.status}).`,
        };
      }
      const keys = Array.isArray((data as { keys?: UserApiKeyItem[] }).keys)
        ? (data as { keys: UserApiKeyItem[] }).keys
        : [];
      return { ok: true, keys };
    } catch (err) {
      return {
        ok: false,
        keys: [],
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const records = loadLocalApiKeyRecords(session.user.id, storage)
    .sort((a, b) => a.priority - b.priority || a.createdAt - b.createdAt)
    .map(toPublicApiKeyItem);
  return { ok: true, keys: records };
}

export async function addUserApiKeys(
  config: CpanelSyncConfig,
  session: AuthSession,
  entries: NewUserApiKeyEntry[],
  storage?: StorageLike
): Promise<{ ok: boolean; keys: UserApiKeyItem[]; error?: string }> {
  const cleaned = entries
    .map((entry, idx) => ({
      label: (entry.label || '').trim() || `NVIDIA Key #${idx + 1}`,
      apiKey: entry.apiKey.trim(),
      provider: entry.provider || 'nvidia',
    }))
    .filter((entry) => entry.apiKey.length >= 8 && entry.apiKey.length <= 512 && !/\s/.test(entry.apiKey));

  if (cleaned.length === 0) {
    return {
      ok: false,
      keys: [],
      error: 'Enter at least one valid API key (8+ characters, no spaces).',
    };
  }

  if (config.mode === 'cpanel-api' && session.source === 'cpanel-api') {
    const check = validateCpanelConfig(config);
    if (!check.valid) return { ok: false, keys: [], error: check.error };
    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/api-keys'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ keys: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          keys: [],
          error: (data as { error?: string })?.error || `Could not save API keys (HTTP ${res.status}).`,
        };
      }
      const created = Array.isArray((data as { keys?: UserApiKeyItem[] }).keys)
        ? (data as { keys: UserApiKeyItem[] }).keys
        : [];
      return { ok: true, keys: created };
    } catch (err) {
      return {
        ok: false,
        keys: [],
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const existing = loadLocalApiKeyRecords(session.user.id, storage);
  let nextPriority = existing.reduce((max, item) => Math.max(max, item.priority), -1) + 1;
  const now = Date.now();
  const added: StoredLocalUserApiKey[] = cleaned.map((entry, idx) => ({
    id: `key_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}_${idx}`,
    label: entry.label,
    provider: entry.provider,
    keyHint: maskApiKeyHint(entry.apiKey),
    rawKey: entry.apiKey,
    isActive: true,
    priority: nextPriority++,
    lastUsedAt: null,
    createdAt: now + idx,
  }));

  const updated = [...existing, ...added];
  saveLocalApiKeyRecords(session.user.id, updated, storage);
  return { ok: true, keys: added.map(toPublicApiKeyItem) };
}

export async function updateUserApiKey(
  config: CpanelSyncConfig,
  session: AuthSession,
  keyId: string,
  patch: { label?: string; isActive?: boolean; makePrimary?: boolean },
  storage?: StorageLike
): Promise<{ ok: boolean; key?: UserApiKeyItem; error?: string }> {
  if (config.mode === 'cpanel-api' && session.source === 'cpanel-api') {
    const check = validateCpanelConfig(config);
    if (!check.valid) return { ok: false, error: check.error };
    try {
      const res = await fetch(
        buildCpanelEndpoint(config.apiBaseUrl, `/auth/api-keys/${encodeURIComponent(keyId)}`),
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify(patch),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error: (data as { error?: string })?.error || `Could not update API key (HTTP ${res.status}).`,
        };
      }
      return { ok: true, key: (data as { key?: UserApiKeyItem }).key };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const records = loadLocalApiKeyRecords(session.user.id, storage);
  const target = records.find((r) => r.id === keyId);
  if (!target) {
    return { ok: false, error: 'API key not found.' };
  }

  const nextRecords = records.map((rec) => {
    if (rec.id !== keyId) {
      return patch.makePrimary ? { ...rec, priority: rec.priority + 1 } : rec;
    }
    return {
      ...rec,
      label: patch.label?.trim() ? patch.label.trim() : rec.label,
      isActive: patch.isActive !== undefined ? patch.isActive : rec.isActive,
      priority: patch.makePrimary ? 0 : rec.priority,
    };
  });

  saveLocalApiKeyRecords(session.user.id, nextRecords, storage);
  const updated = nextRecords.find((r) => r.id === keyId)!;
  return { ok: true, key: toPublicApiKeyItem(updated) };
}

export async function deleteUserApiKey(
  config: CpanelSyncConfig,
  session: AuthSession,
  keyId: string,
  storage?: StorageLike
): Promise<{ ok: boolean; error?: string }> {
  if (config.mode === 'cpanel-api' && session.source === 'cpanel-api') {
    const check = validateCpanelConfig(config);
    if (!check.valid) return { ok: false, error: check.error };
    try {
      const res = await fetch(
        buildCpanelEndpoint(config.apiBaseUrl, `/auth/api-keys/${encodeURIComponent(keyId)}`),
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${session.token}`,
          },
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error: (data as { error?: string })?.error || `Could not delete API key (HTTP ${res.status}).`,
        };
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: formatCpanelFetchError(err, config.apiBaseUrl),
      };
    }
  }

  const records = loadLocalApiKeyRecords(session.user.id, storage);
  const next = records.filter((r) => r.id !== keyId);
  saveLocalApiKeyRecords(session.user.id, next, storage);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// User File Uploads (cPanel Disk Storage, up to 100 MB)
// -----------------------------------------------------------------------------
export interface CpanelUploadedFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdAt: number;
}

export interface UploadUserFileOptions {
  onProgress?: (percent: number, loaded: number, total: number) => void;
  timeoutMs?: number;
}

export function canUploadToCpanel(
  config?: CpanelSyncConfig | null,
  session?: AuthSession | null
): boolean {
  if (!config || !session) return false;
  return (
    config.mode === 'cpanel-api' &&
    session.source === 'cpanel-api' &&
    Boolean(config.apiBaseUrl.trim()) &&
    Boolean(session.token.trim())
  );
}

function mapUploadHttpError(status: number, serverMessage?: string): string {
  const trimmed = serverMessage?.trim() || '';
  if (status === 413) {
    const guidance =
      'Set upload_max_filesize = 100M and post_max_size = 105M in cPanel MultiPHP INI Editor (or .user.ini).';
    if (trimmed) {
      if (trimmed.includes('upload_max_filesize')) return trimmed;
      const punctuated = /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
      return `${punctuated} ${guidance}`;
    }
    return `File exceeds the cPanel server upload limit. ${guidance}`;
  }
  if (trimmed) {
    return trimmed;
  }
  if (status === 401) {
    return 'Session expired. Sign in to cPanel again to upload files.';
  }
  return `Upload failed (HTTP ${status}).`;
}

function parseUploadResponseJson(raw: string): {
  upload?: CpanelUploadedFile;
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function uploadUserFile(
  config: CpanelSyncConfig,
  session: AuthSession,
  file: File,
  options: UploadUserFileOptions = {}
): Promise<{ ok: boolean; upload?: CpanelUploadedFile; error?: string; status?: number }> {
  if (!canUploadToCpanel(config, session)) {
    return {
      ok: false,
      error: 'Connect and sign in to your cPanel API to upload files to hosting storage.',
    };
  }
  const check = validateCpanelConfig(config);
  if (!check.valid) return { ok: false, error: check.error };

  if (file.size <= 0) {
    return { ok: false, error: `${file.name} is empty and cannot be uploaded.` };
  }
  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    return {
      ok: false,
      error: `${file.name} exceeds the ${MAX_UPLOAD_LABEL} upload limit.`,
    };
  }

  const endpoint = buildCpanelEndpoint(config.apiBaseUrl, '/uploads');
  const formData = new FormData();
  formData.append('file', file, file.name);

  if (typeof XMLHttpRequest !== 'undefined') {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', endpoint, true);
      xhr.timeout = options.timeoutMs ?? 600_000; // 10 min for 100 MB on slower uplinks
      xhr.setRequestHeader('Authorization', `Bearer ${session.token}`);
      xhr.setRequestHeader('Accept', 'application/json');

      xhr.upload.onprogress = (event) => {
        if (!options.onProgress) return;
        const total = event.lengthComputable && event.total > 0 ? event.total : file.size;
        const pct = total > 0 ? Math.min(100, Math.max(0, Math.round((event.loaded / total) * 100))) : 0;
        options.onProgress(pct, event.loaded, total);
      };

      xhr.onload = () => {
        const data = parseUploadResponseJson(xhr.responseText || '');
        if (xhr.status >= 200 && xhr.status < 300 && data.upload?.id) {
          options.onProgress?.(100, file.size, file.size);
          resolve({ ok: true, upload: data.upload, status: xhr.status });
          return;
        }
        resolve({
          ok: false,
          status: xhr.status,
          error: mapUploadHttpError(xhr.status, data.error),
        });
      };

      xhr.onerror = () => {
        resolve({
          ok: false,
          error: `${formatCpanelFetchError(new TypeError('NetworkError when attempting to fetch resource.'), config.apiBaseUrl)} Also confirm PHP upload limits allow this file size.`,
        });
      };

      xhr.ontimeout = () => {
        resolve({
          ok: false,
          error: 'Upload timed out. Check your connection or increase max_execution_time on cPanel.',
        });
      };

      xhr.onabort = () => {
        resolve({ ok: false, error: 'Upload was cancelled.' });
      };

      xhr.send(formData);
    });
  }

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${session.token}`,
        Accept: 'application/json',
      },
      body: formData,
    });
    const raw = await res.text();
    const data = parseUploadResponseJson(raw);
    if (!res.ok || !data.upload?.id) {
      return {
        ok: false,
        status: res.status,
        error: mapUploadHttpError(res.status, data.error),
      };
    }
    options.onProgress?.(100, file.size, file.size);
    return { ok: true, upload: data.upload, status: res.status };
  } catch (err) {
    return {
      ok: false,
      error: formatCpanelFetchError(err, config.apiBaseUrl),
    };
  }
}

export async function downloadUserUpload(
  config: CpanelSyncConfig,
  session: AuthSession,
  uploadId: string,
  filename: string
): Promise<{ ok: boolean; error?: string }> {
  if (!canUploadToCpanel(config, session)) {
    return { ok: false, error: 'Sign in to cPanel to download stored files.' };
  }
  if (!/^upl_[a-f0-9]+$/i.test(uploadId)) {
    return { ok: false, error: 'Invalid upload identifier.' };
  }
  const check = validateCpanelConfig(config);
  if (!check.valid) return { ok: false, error: check.error };

  try {
    const res = await fetch(
      buildCpanelEndpoint(config.apiBaseUrl, `/uploads/${encodeURIComponent(uploadId)}`),
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${session.token}`,
        },
      }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        error:
          (data as { error?: string })?.error || `Download failed (HTTP ${res.status}).`,
      };
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename || 'download';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: formatCpanelFetchError(err, config.apiBaseUrl),
    };
  }
}

export async function deleteUserUpload(
  config: CpanelSyncConfig,
  session: AuthSession,
  uploadId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!canUploadToCpanel(config, session)) {
    return { ok: false, error: 'Sign in to cPanel to delete stored files.' };
  }
  if (!/^upl_[a-f0-9]+$/i.test(uploadId)) {
    return { ok: false, error: 'Invalid upload identifier.' };
  }
  const check = validateCpanelConfig(config);
  if (!check.valid) return { ok: false, error: check.error };

  try {
    const res = await fetch(
      buildCpanelEndpoint(config.apiBaseUrl, `/uploads/${encodeURIComponent(uploadId)}`),
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${session.token}`,
          Accept: 'application/json',
        },
      }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        error:
          (data as { error?: string })?.error || `Delete failed (HTTP ${res.status}).`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: formatCpanelFetchError(err, config.apiBaseUrl),
    };
  }
}

export const CPANEL_API_SPEC = `// Ready-to-deploy PHP 8+ / MySQL API included in /backend/cpanel-php-api/
// Configure base URL in Account -> cPanel Sync or via VITE_CPANEL_API_URL

GET    /health
  -> 200 { "ok": true, "service": "nuvra-cpanel-php-api" }

POST   /auth/register
  Body: { "name": string, "email": string, "password": string }
  -> 201 { "token": string, "user": { "id", "name", "email", "role", "avatarColor", "createdAt" } }

POST   /auth/login
  Body: { "email": string, "password": string }
  -> 200 { "token": string, "user": { "id", "name", "email", "role", "avatarColor", "createdAt" } }

GET    /auth/me             (Header: Authorization: Bearer <token>)
  -> 200 { "user": { ... } }

POST   /auth/logout         (Header: Authorization: Bearer <token>)
  -> 200 { "ok": true }

PUT    /auth/profile        (Header: Authorization: Bearer <token>)
  Body: { "name": string, "avatarColor": string }
  -> 200 { "user": { ... } }

PUT    /auth/password       (Header: Authorization: Bearer <token>)
  Body: { "currentPassword": string, "newPassword": string }
  -> 200 { "ok": true }

GET    /auth/api-keys       (Header: Authorization: Bearer <token>)
  -> 200 { "keys": [{ "id", "label", "provider", "keyHint", "isActive", "priority", "lastUsedAt", "createdAt" }] }

POST   /auth/api-keys       (Header: Authorization: Bearer <token>)
  Body: { "keys": [{ "label": string, "apiKey": string, "provider": "nvidia" | "openai-compatible" }] }
  -> 201 { "keys": [...] }

PUT    /auth/api-keys/{id}  (Header: Authorization: Bearer <token>)
  Body: { "label"?: string, "isActive"?: boolean, "makePrimary"?: boolean }
  -> 200 { "key": { ... } }

DELETE /auth/api-keys/{id}  (Header: Authorization: Bearer <token>)
  -> 200 { "ok": true }

GET    /auth/api-keys/resolve (Headers: Authorization: Bearer <token>, optional X-Bridge-Secret)
  -> 200 { "userId": string, "keys": [{ "id", "label", "provider", "apiKey" }] }

GET    /sync/state          (Header: Authorization: Bearer <token>)
  -> 200 { "conversations": [...], "customPrompts": [...], "customSkills": [...], "installedSkillIds": [...], "updatedAt": number }

PUT    /sync/state          (Header: Authorization: Bearer <token>)
  Body: { "conversations": [...], "customPrompts": [...], "customSkills": [...], "installedSkillIds": [...], "updatedAt": number }
  -> 200 { "ok": true, "updatedAt": number }

GET    /uploads             (Header: Authorization: Bearer <token>)
POST   /uploads             (Header: Authorization: Bearer <token>, multipart/form-data: file, max 100 MB)
GET    /uploads/{id}        (Header: Authorization: Bearer <token>)
DELETE /uploads/{id}        (Header: Authorization: Bearer <token>)`;

export const CPANEL_MYSQL_SCHEMA = `-- Included in /backend/cpanel-php-api/schema.sql
CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  avatar_color VARCHAR(16) NOT NULL DEFAULT '#059669',
  created_at BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  expires_at BIGINT UNSIGNED NOT NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS workspace_states (
  user_id VARCHAR(64) PRIMARY KEY,
  payload LONGTEXT NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_uploads (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(128) NOT NULL,
  mime_type VARCHAR(128) NOT NULL,
  size_bytes BIGINT UNSIGNED NOT NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_api_keys (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  label VARCHAR(120) NOT NULL,
  provider VARCHAR(40) NOT NULL DEFAULT 'nvidia',
  key_ciphertext TEXT NOT NULL,
  key_hint VARCHAR(32) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  priority INT NOT NULL DEFAULT 0,
  last_used_at BIGINT UNSIGNED NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
