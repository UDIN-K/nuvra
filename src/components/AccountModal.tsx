import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  LogOut,
  RefreshCw,
  Shield,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  AVATAR_COLORS,
  changeUserPassword,
  CPANEL_API_SPEC,
  CPANEL_MYSQL_SCHEMA,
  getUserInitials,
  testCpanelHealth,
  updateUserProfile,
  validateCpanelConfig,
  validatePasswordChangeInput,
} from '../services/cpanelSyncClient';
import type {
  AuthSession,
  CpanelSyncConfig,
  SyncStateStatus,
} from '../types/chat';

interface AccountModalProps {
  isOpen: boolean;
  session: AuthSession | null;
  syncConfig: CpanelSyncConfig;
  syncStatus: SyncStateStatus;
  stats: {
    conversationCount: number;
    messageCount: number;
    installedSkillCount: number;
    customPromptCount: number;
  };
  onUpdateSession: (session: AuthSession) => void;
  onUpdateSyncConfig: (config: CpanelSyncConfig) => void;
  onPushSync: (configOverride?: CpanelSyncConfig) => Promise<void>;
  onPullSync: (configOverride?: CpanelSyncConfig) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (file: File) => Promise<{ ok: boolean; message: string }>;
  onSignOut: () => Promise<void>;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  session,
  syncConfig,
  syncStatus,
  stats,
  onUpdateSession,
  onUpdateSyncConfig,
  onPushSync,
  onPullSync,
  onExportBackup,
  onImportBackup,
  onSignOut,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'sync' | 'contract'>(
    'profile'
  );

  // Profile form state
  const [displayName, setDisplayName] = useState(session?.user.name || '');
  const [avatarColor, setAvatarColor] = useState(
    session?.user.avatarColor || AVATAR_COLORS[0]
  );
  const [profileFeedback, setProfileFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordFeedback, setPasswordFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  // Sync form state
  const [draftSync, setDraftSync] = useState<CpanelSyncConfig>(syncConfig);
  const [syncFeedback, setSyncFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [copiedBlock, setCopiedBlock] = useState<'spec' | 'sql' | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && session) {
      setDisplayName(session.user.name);
      setAvatarColor(session.user.avatarColor || AVATAR_COLORS[0]);
      setProfileFeedback(null);
      setPasswordFeedback(null);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setDraftSync(syncConfig);
      setSyncFeedback(null);
    }
  }, [isOpen, session, syncConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !session) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);
    setIsSavingProfile(true);
    const res = await updateUserProfile(syncConfig, session, {
      name: displayName,
      avatarColor,
    });
    setIsSavingProfile(false);
    if (!res.ok || !res.session) {
      setProfileFeedback({
        ok: false,
        message: res.error || 'Could not update profile.',
      });
      return;
    }
    onUpdateSession(res.session);
    setProfileFeedback({ ok: true, message: 'Profile updated.' });
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    const check = validatePasswordChangeInput({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!check.valid) {
      setPasswordFeedback({
        ok: false,
        message: Object.values(check.errors)[0] || 'Check password fields.',
      });
      return;
    }
    setIsSavingPassword(true);
    const res = await changeUserPassword(syncConfig, session, {
      currentPassword,
      newPassword,
      confirmPassword,
    });
    setIsSavingPassword(false);
    if (!res.ok) {
      setPasswordFeedback({
        ok: false,
        message: res.error || 'Could not update password.',
      });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordFeedback({ ok: true, message: 'Password updated.' });
  };

  const handleSaveSyncConfig = () => {
    const check = validateCpanelConfig(draftSync);
    if (!check.valid) {
      setSyncFeedback({ ok: false, message: check.error || 'Invalid URL.' });
      return false;
    }
    onUpdateSyncConfig(draftSync);
    setSyncFeedback({
      ok: true,
      message:
        draftSync.mode === 'cpanel-api'
          ? 'cPanel API sync configuration saved.'
          : 'Local browser fallback mode saved.',
    });
    return true;
  };

  const handleTestApi = async () => {
    setSyncFeedback(null);
    setIsTestingApi(true);
    const res = await testCpanelHealth(draftSync);
    setIsTestingApi(false);
    setSyncFeedback(res);
  };

  const handleCopy = async (which: 'spec' | 'sql', content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedBlock(which);
      setTimeout(() => setCopiedBlock(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const formattedLastSync = syncConfig.lastSyncedAt
    ? new Date(syncConfig.lastSyncedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Not yet synced';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#17191C]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-white"
              style={{ backgroundColor: avatarColor }}
              aria-hidden="true"
            >
              {getUserInitials(session.user.name)}
            </div>
            <div className="min-w-0">
              <h2
                id="account-modal-title"
                className="truncate text-base font-semibold text-zinc-950 dark:text-zinc-50"
              >
                {session.user.name}
              </h2>
              <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                {session.user.email} ·{' '}
                {syncConfig.mode === 'cpanel-api'
                  ? 'cPanel MySQL Sync'
                  : 'Local Preview'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Account sections"
          className="flex gap-1 overflow-x-auto border-b border-zinc-200 px-6 pt-2 dark:border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'profile'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            <span>Profile</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sync'}
            onClick={() => setActiveTab('sync')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'sync'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>cPanel Sync</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'contract'}
            onClick={() => setActiveTab('contract')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'contract'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>Backend Contract</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="account-display-name"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Display name
                    </label>
                    <input
                      id="account-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="account-email-readonly"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Email address
                    </label>
                    <input
                      id="account-email-readonly"
                      type="email"
                      value={session.user.email}
                      disabled
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Avatar accent
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {AVATAR_COLORS.map((color) => {
                      const selected = avatarColor === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setAvatarColor(color)}
                          aria-label={`Select avatar color ${color}`}
                          aria-pressed={selected}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg border transition-transform ${
                            selected
                              ? 'scale-105 border-zinc-900 ring-2 ring-emerald-500/40 dark:border-white'
                              : 'border-transparent hover:scale-105'
                          }`}
                          style={{ backgroundColor: color }}
                        >
                          {selected && <Check className="h-3.5 w-3.5 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {profileFeedback && (
                  <p
                    className={`text-xs ${
                      profileFeedback.ok
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {profileFeedback.message}
                  </p>
                )}

                <div>
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {isSavingProfile ? 'Saving…' : 'Save profile'}
                  </button>
                </div>
              </form>

              <div className="border-t border-zinc-200 pt-5 dark:border-zinc-800">
                <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <Shield className="h-3.5 w-3.5 text-zinc-500" />
                  <span>Change password</span>
                </div>

                <form onSubmit={handlePasswordSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="account-current-pw"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Current password
                      </label>
                      <input
                        id="account-current-pw"
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="account-new-pw"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        New password
                      </label>
                      <input
                        id="account-new-pw"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="account-confirm-pw"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Confirm new
                      </label>
                      <input
                        id="account-confirm-pw"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                  </div>

                  {passwordFeedback && (
                    <p
                      className={`text-xs ${
                        passwordFeedback.ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {passwordFeedback.message}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={isSavingPassword}
                    className="rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {isSavingPassword ? 'Updating…' : 'Update password'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'sync' && (
            <div className="space-y-5">
              {/* Synced Snapshot Metrics */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Chats
                  </div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.conversationCount}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Messages
                  </div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.messageCount}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Skills
                  </div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.installedSkillCount}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-800">
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Custom prompts
                  </div>
                  <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {stats.customPromptCount}
                  </div>
                </div>
              </div>

              {/* Sync Adapter Mode */}
              <div>
                <span className="mb-2 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Database Storage Target
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSync((prev) => ({
                        ...prev,
                        mode: 'local-fallback',
                      }))
                    }
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      draftSync.mode === 'local-fallback'
                        ? 'border-emerald-600 bg-emerald-50/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-zinc-200 bg-zinc-50/50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Local Browser Fallback
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Per-user snapshot stored locally until cPanel API is live
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDraftSync((prev) => ({ ...prev, mode: 'cpanel-api' }))
                    }
                    className={`rounded-xl border p-3 text-left transition-colors ${
                      draftSync.mode === 'cpanel-api'
                        ? 'border-emerald-600 bg-emerald-50/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-zinc-200 bg-zinc-50/50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      cPanel MySQL REST API
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Sync auth &amp; workspace state with your cPanel endpoint
                    </div>
                  </button>
                </div>
              </div>

              {draftSync.mode === 'cpanel-api' && (
                <div>
                  <label
                    htmlFor="sync-cpanel-base-url"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    cPanel REST API Base URL
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="sync-cpanel-base-url"
                      type="text"
                      value={draftSync.apiBaseUrl}
                      onChange={(e) =>
                        setDraftSync((prev) => ({
                          ...prev,
                          apiBaseUrl: e.target.value,
                        }))
                      }
                      placeholder="https://yourdomain.com/api"
                      className="min-w-0 flex-1 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={handleTestApi}
                      disabled={isTestingApi}
                      className="rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
                    >
                      {isTestingApi ? 'Testing…' : 'Test API'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <div>
                  <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    Auto-sync workspace changes
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Last sync: {formattedLastSync} · Status: {syncStatus}
                  </div>
                </div>
                <input
                  id="sync-auto-toggle"
                  type="checkbox"
                  checked={draftSync.autoSync}
                  onChange={(e) => {
                    const next = { ...draftSync, autoSync: e.target.checked };
                    setDraftSync(next);
                    onUpdateSyncConfig(next);
                  }}
                  aria-label="Auto-sync workspace changes"
                  className="h-4 w-4 accent-emerald-600"
                />
              </div>

              {syncFeedback && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    syncFeedback.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {syncFeedback.message}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveSyncConfig}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  Save sync settings
                </button>
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={async () => {
                    if (handleSaveSyncConfig()) {
                      await onPushSync(draftSync);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      syncStatus === 'syncing' ? 'animate-spin' : ''
                    }`}
                  />
                  <span>Sync now</span>
                </button>
                <button
                  type="button"
                  disabled={syncStatus === 'syncing'}
                  onClick={async () => {
                    if (handleSaveSyncConfig()) {
                      await onPullSync(draftSync);
                    }
                  }}
                  className="rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  Pull &amp; merge
                </button>
              </div>

              <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      Local JSON Backup
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Download or merge chats, custom prompts, and skills (excludes secrets and image blobs).
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={backupInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        const res = await onImportBackup(file);
                        setSyncFeedback(res);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onExportBackup();
                        setSyncFeedback({
                          ok: true,
                          message: 'Workspace backup exported as JSON.',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => backupInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Import JSON</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'contract' && (
            <div className="space-y-4 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              <p>
                Use this endpoint contract and MySQL schema when implementing your cPanel backend (PHP 8+ / Node) to connect directly with this UI.
              </p>

              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3.5 py-2 text-zinc-300">
                  <span className="font-mono">REST API Endpoints</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('spec', CPANEL_API_SPEC)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-zinc-800"
                  >
                    {copiedBlock === 'spec' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto p-3.5 font-mono text-[11px] text-zinc-100">
                  <code>{CPANEL_API_SPEC}</code>
                </pre>
              </div>

              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3.5 py-2 text-zinc-300">
                  <span className="font-mono">schema.sql (MySQL / MariaDB)</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('sql', CPANEL_MYSQL_SCHEMA)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-zinc-800"
                  >
                    {copiedBlock === 'sql' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-56 overflow-auto p-3.5 font-mono text-[11px] text-zinc-100">
                  <code>{CPANEL_MYSQL_SCHEMA}</code>
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-zinc-200 px-6 py-3.5 dark:border-zinc-800">
          <button
            type="button"
            onClick={async () => {
              await onSignOut();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
