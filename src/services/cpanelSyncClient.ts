import type {
  AuthSession,
  Conversation,
  CpanelSyncConfig,
  HermesSkill,
  PromptTemplate,
  UserAccount,
} from '../types/chat';

export const LOCAL_USERS_STORAGE_KEY = 'nuvra_studio_local_users_v1';
export const LOCAL_USER_SYNC_PREFIX = 'nuvra_studio_user_sync_v1_';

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

export function validateCpanelConfig(
  config: CpanelSyncConfig
): CpanelConfigValidationResult {
  if (config.mode === 'local-fallback') {
    return { valid: true };
  }
  const url = config.apiBaseUrl.trim();
  if (!url) {
    return {
      valid: false,
      error: 'Enter your cPanel API base URL (e.g. https://yourdomain.com/api or /api).',
    };
  }
  if (!/^(https?:\/\/.+|\/[a-zA-Z0-9._~/-]*)$/.test(url)) {
    return {
      valid: false,
      error: 'Enter a valid https:// URL or relative /api path on your cPanel domain.',
    };
  }
  return { valid: true };
}

export function buildCpanelEndpoint(baseUrl: string, routePath: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanRoute = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${cleanBase}${cleanRoute}`;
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
        error: err instanceof Error ? err.message : 'Unable to reach cPanel auth endpoint.',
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
        error: err instanceof Error ? err.message : 'Unable to reach cPanel login endpoint.',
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
  patch: { name: string; avatarColor: string },
  storage?: StorageLike
): Promise<{ ok: boolean; session?: AuthSession; error?: string }> {
  const cleanName = patch.name.trim();
  if (cleanName.length < 2) {
    return { ok: false, error: 'Display name must be at least 2 characters.' };
  }

  if (config.mode === 'cpanel-api') {
    const cfgCheck = validateCpanelConfig(config);
    if (!cfgCheck.valid) return { ok: false, error: cfgCheck.error };

    try {
      const res = await fetch(buildCpanelEndpoint(config.apiBaseUrl, '/auth/profile'), {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${session.token}`,
        },
        body: JSON.stringify({ name: cleanName, avatarColor: patch.avatarColor }),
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
      const nextUser: UserAccount = (data as { user?: UserAccount }).user || {
        ...session.user,
        name: cleanName,
        avatarColor: patch.avatarColor,
      };
      return { ok: true, session: { ...session, user: nextUser } };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to reach cPanel profile endpoint.',
      };
    }
  }

  const users = loadLocalUsers(storage);
  const idx = users.findIndex((u) => u.user.id === session.user.id);
  const updatedUser: UserAccount = {
    ...session.user,
    name: cleanName,
    avatarColor: patch.avatarColor,
  };
  if (idx >= 0) {
    users[idx] = { ...users[idx], user: updatedUser };
    saveLocalUsers(users, storage);
  }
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
        error: err instanceof Error ? err.message : 'Unable to reach cPanel password endpoint.',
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
    return { ok: true, message: `cPanel API reachable (HTTP ${res.status}).` };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Could not reach cPanel API endpoint.',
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
        error: err instanceof Error ? err.message : 'Network error syncing to cPanel.',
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
        error: err instanceof Error ? err.message : 'Network error pulling from cPanel.',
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

GET    /sync/state          (Header: Authorization: Bearer <token>)
  -> 200 { "conversations": [...], "customPrompts": [...], "customSkills": [...], "installedSkillIds": [...], "updatedAt": number }

PUT    /sync/state          (Header: Authorization: Bearer <token>)
  Body: { "conversations": [...], "customPrompts": [...], "customSkills": [...], "installedSkillIds": [...], "updatedAt": number }
  -> 200 { "ok": true, "updatedAt": number }

GET    /uploads             (Header: Authorization: Bearer <token>)
POST   /uploads             (Header: Authorization: Bearer <token>, multipart/form-data: file)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`;
