import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  Cloud,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  LogOut,
  Plus,
  RefreshCw,
  Shield,
  Star,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  testAppwriteConnection,
  type ProxyKeyRoutingInfo,
} from '../services/appwriteClient';
import { processAvatarImageFile } from '../utils/avatarImage';
import { UserAvatar } from './UserAvatar';
import {
  addUserApiKeys,
  AVATAR_COLORS,
  changeUserPassword,
  CPANEL_API_SPEC,
  CPANEL_MYSQL_SCHEMA,
  deleteUserApiKey,
  getUserInitials,
  listUserApiKeys,
  normalizeCpanelBaseUrl,
  parseBulkApiKeysInput,
  testCpanelHealth,
  updateUserApiKey,
  updateUserProfile,
  validateCpanelConfig,
  validatePasswordChangeInput,
} from '../services/cpanelSyncClient';
import type {
  AppwriteConfig,
  AuthSession,
  CpanelSyncConfig,
  SyncStateStatus,
  UserApiKeyItem,
  UserApiKeyProvider,
} from '../types/chat';
import {
  getDefaultCpanelSyncConfig,
  resetCpanelSyncConfig,
} from '../utils/chatStorage';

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
  onApiKeysChanged?: () => void;
  appwriteConfig?: AppwriteConfig;
  onOpenConnectionSettings?: () => void;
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
  onApiKeysChanged,
  appwriteConfig,
  onOpenConnectionSettings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'sync' | 'developer'>(
    'profile'
  );
  const [showServerSync, setShowServerSync] = useState(
    syncConfig.mode === 'cpanel-api'
  );
  const [showBackendContract, setShowBackendContract] = useState(false);

  // Profile form state
  const [displayName, setDisplayName] = useState(session?.user.name || '');
  const [avatarColor, setAvatarColor] = useState(
    session?.user.avatarColor || AVATAR_COLORS[0]
  );
  const [avatarUrlDraft, setAvatarUrlDraft] = useState<string | undefined>(
    session?.user.avatarUrl
  );
  const [isProcessingAvatar, setIsProcessingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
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

  // Per-user API keys state
  const [apiKeys, setApiKeys] = useState<UserApiKeyItem[]>([]);
  const [isLoadingKeys, setIsLoadingKeys] = useState(false);
  const [keyInputMode, setKeyInputMode] = useState<'single' | 'bulk'>('single');
  const [singleKeyLabel, setSingleKeyLabel] = useState('');
  const [singleKeyValue, setSingleKeyValue] = useState('');
  const [showSingleKey, setShowSingleKey] = useState(false);
  const [bulkKeysText, setBulkKeysText] = useState('');
  const [keyProvider, setKeyProvider] = useState<UserApiKeyProvider>('nvidia');
  const [isSavingKeys, setIsSavingKeys] = useState(false);
  const [keysFeedback, setKeysFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [proxyRoutingCheck, setProxyRoutingCheck] = useState<{
    supportsUserKeys?: boolean;
    keyRouting?: ProxyKeyRoutingInfo;
  } | null>(null);

  useEffect(() => {
    if (isOpen && session) {
      setDisplayName(session.user.name);
      setAvatarColor(session.user.avatarColor || AVATAR_COLORS[0]);
      setAvatarUrlDraft(session.user.avatarUrl);
      setIsProcessingAvatar(false);
      setProfileFeedback(null);
      setPasswordFeedback(null);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setDraftSync(syncConfig);
      setSyncFeedback(null);
      setKeysFeedback(null);
      setSingleKeyLabel('');
      setSingleKeyValue('');
      setShowSingleKey(false);
      setBulkKeysText('');
      setProxyRoutingCheck(null);

      setIsLoadingKeys(true);
      listUserApiKeys(syncConfig, session)
        .then((res) => {
          if (res.ok) {
            setApiKeys(res.keys);
          } else if (res.error) {
            setKeysFeedback({ ok: false, message: res.error });
          }
        })
        .finally(() => setIsLoadingKeys(false));
    }
  }, [isOpen, session, syncConfig]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'developer' || !appwriteConfig) return;
    let cancelled = false;
    testAppwriteConnection(appwriteConfig).then((res) => {
      if (cancelled || !res.ok) return;
      if (res.supportsUserKeys !== undefined || res.keyRouting) {
        setProxyRoutingCheck({
          supportsUserKeys: res.supportsUserKeys,
          keyRouting: res.keyRouting,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab, appwriteConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !session) return null;

  const handleSelectAvatarFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileFeedback(null);
    setIsProcessingAvatar(true);
    try {
      const processed = await processAvatarImageFile(file);
      setAvatarUrlDraft(processed);
      setProfileFeedback({
        ok: true,
        message: 'Foto siap! Klik "Simpan Profil" untuk menerapkan perubahan.',
      });
    } catch (err) {
      setProfileFeedback({
        ok: false,
        message:
          err instanceof Error ? err.message : 'Gagal memproses foto profil.',
      });
    } finally {
      setIsProcessingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);
    setIsSavingProfile(true);
    const res = await updateUserProfile(syncConfig, session, {
      name: displayName,
      avatarColor,
      avatarUrl: avatarUrlDraft ?? null,
    });
    setIsSavingProfile(false);
    if (!res.ok || !res.session) {
      setProfileFeedback({
        ok: false,
        message: res.error || 'Tidak dapat menyimpan profil.',
      });
      return;
    }
    onUpdateSession(res.session);
    setProfileFeedback({ ok: true, message: 'Profil & foto berhasil disimpan.' });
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
    const cleaned: CpanelSyncConfig = {
      ...draftSync,
      apiBaseUrl: normalizeCpanelBaseUrl(draftSync.apiBaseUrl),
    };
    const check = validateCpanelConfig(cleaned);
    if (!check.valid) {
      setSyncFeedback({ ok: false, message: check.error || 'Invalid URL.' });
      return null;
    }
    setDraftSync(cleaned);
    onUpdateSyncConfig(cleaned);
    setSyncFeedback({
      ok: true,
      message:
        cleaned.mode === 'cpanel-api'
          ? 'Cloud server sync settings saved.'
          : 'Saved to browser-only storage.',
    });
    return cleaned;
  };

  const handleTestApi = async () => {
    const cleaned: CpanelSyncConfig = {
      ...draftSync,
      apiBaseUrl: normalizeCpanelBaseUrl(draftSync.apiBaseUrl),
    };
    const check = validateCpanelConfig(cleaned);
    if (!check.valid) {
      setSyncFeedback({ ok: false, message: check.error || 'Invalid URL.' });
      return;
    }
    setDraftSync(cleaned);
    setSyncFeedback(null);
    setIsTestingApi(true);
    const res = await testCpanelHealth(cleaned);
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

  const refreshApiKeys = async () => {
    setIsLoadingKeys(true);
    const res = await listUserApiKeys(syncConfig, session);
    setIsLoadingKeys(false);
    if (res.ok) {
      setApiKeys(res.keys);
    } else if (res.error) {
      setKeysFeedback({ ok: false, message: res.error });
    }
  };

  const handleAddKeysSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setKeysFeedback(null);

    let entries: Array<{
      label?: string;
      apiKey: string;
      provider?: UserApiKeyProvider;
    }> = [];
    if (keyInputMode === 'single') {
      entries = [
        {
          label: singleKeyLabel.trim() || `NVIDIA Key #${apiKeys.length + 1}`,
          apiKey: singleKeyValue.trim(),
          provider: keyProvider,
        },
      ];
    } else {
      const parsed = parseBulkApiKeysInput(bulkKeysText, keyProvider);
      if (parsed.entries.length === 0) {
        setKeysFeedback({
          ok: false,
          message: 'Paste at least one valid API key (one per line, or "Label | nvapi-...").',
        });
        return;
      }
      entries = parsed.entries.map((entry, idx) => ({
        ...entry,
        label:
          entry.label && !entry.label.startsWith('NVIDIA Key #')
            ? entry.label
            : `NVIDIA Key #${apiKeys.length + idx + 1}`,
      }));
    }

    setIsSavingKeys(true);
    const res = await addUserApiKeys(syncConfig, session, entries);
    setIsSavingKeys(false);

    if (!res.ok) {
      setKeysFeedback({
        ok: false,
        message: res.error || 'Could not save API key(s).',
      });
      return;
    }

    setSingleKeyLabel('');
    setSingleKeyValue('');
    setBulkKeysText('');
    await refreshApiKeys();
    onApiKeysChanged?.();
    setKeysFeedback({
      ok: true,
      message: `Added ${res.keys.length} API ${res.keys.length === 1 ? 'key' : 'keys'} to your account.`,
    });
  };

  const handleToggleKeyActive = async (item: UserApiKeyItem) => {
    setKeysFeedback(null);
    const res = await updateUserApiKey(syncConfig, session, item.id, {
      isActive: !item.isActive,
    });
    if (!res.ok) {
      setKeysFeedback({ ok: false, message: res.error || 'Update failed.' });
      return;
    }
    await refreshApiKeys();
    onApiKeysChanged?.();
  };

  const handleMakeKeyPrimary = async (item: UserApiKeyItem) => {
    setKeysFeedback(null);
    const res = await updateUserApiKey(syncConfig, session, item.id, {
      makePrimary: true,
      isActive: true,
    });
    if (!res.ok) {
      setKeysFeedback({ ok: false, message: res.error || 'Could not set primary key.' });
      return;
    }
    await refreshApiKeys();
    onApiKeysChanged?.();
  };

  const handleDeleteKey = async (item: UserApiKeyItem) => {
    setKeysFeedback(null);
    const res = await deleteUserApiKey(syncConfig, session, item.id);
    if (!res.ok) {
      setKeysFeedback({ ok: false, message: res.error || 'Could not delete API key.' });
      return;
    }
    await refreshApiKeys();
    onApiKeysChanged?.();
  };

  const formattedLastSync = syncConfig.lastSyncedAt
    ? new Date(syncConfig.lastSyncedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Not yet synced';

  return (
    <div
      className="nuvra-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="nuvra-modal-in flex max-h-[94dvh] sm:max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#17191C]">
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-zinc-300/80 dark:bg-zinc-700/80 sm:hidden"
        />
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2.5 border-b border-zinc-200 px-4 py-3 sm:px-6 sm:py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
            <UserAvatar
              name={displayName || session.user.name}
              avatarColor={avatarColor}
              avatarUrl={avatarUrlDraft}
              sizeClassName="h-9 w-9 sm:h-11 sm:w-11"
              textClassName="text-xs sm:text-sm"
              roundedClassName="rounded-xl"
              className="ring-1 ring-zinc-200 dark:ring-white/10"
            />
            <div className="min-w-0">
              <h2
                id="account-modal-title"
                className="truncate text-[15px] sm:text-base font-semibold text-zinc-950 dark:text-zinc-50"
              >
                {session.user.name}
              </h2>
              <p className="truncate text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400">
                {session.user.email} ·{' '}
                {session.source === 'cpanel-api'
                  ? 'Tersinkron ke Cloud'
                  : 'Tersimpan di browser ini'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan akun"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Menu pengaturan akun"
          className="flex shrink-0 items-center gap-1 overflow-x-auto no-scrollbar border-b border-zinc-200 px-4 pt-1.5 sm:px-6 sm:pt-2 dark:border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            onClick={() => setActiveTab('profile')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'profile'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            <span>Profil &amp; Foto</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sync'}
            onClick={() => setActiveTab('sync')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'sync'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>Backup &amp; Sinkronisasi</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'developer'}
            onClick={() => setActiveTab('developer')}
            className={`inline-flex min-h-[38px] items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'developer'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>
              Kunci API Pribadi{apiKeys.filter((k) => k.isActive).length > 0 ? ` (${apiKeys.filter((k) => k.isActive).length})` : ''}
            </span>
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {activeTab === 'profile' && (
            <div key="tab-profile" className="nuvra-tab-in space-y-4 sm:space-y-6">
              <p className="text-[11.5px] sm:text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Atur foto profil, nama tampilan, warna avatar, dan kata sandi akun kamu.
              </p>

              <form onSubmit={handleSaveProfile} className="space-y-4 sm:space-y-5">
                {/* Profile Picture Picker */}
                <div className="flex flex-row items-start sm:items-center gap-3.5 sm:gap-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 sm:p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                  <div className="relative shrink-0">
                    <UserAvatar
                      name={displayName || session.user.name}
                      avatarColor={avatarColor}
                      avatarUrl={avatarUrlDraft}
                      sizeClassName="h-14 w-14 sm:h-20 sm:w-20"
                      textClassName="text-base sm:text-xl"
                      roundedClassName="rounded-xl sm:rounded-2xl"
                      className="ring-2 ring-white shadow-sm dark:ring-zinc-800"
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={isProcessingAvatar}
                      aria-label="Pilih foto profil baru"
                      title="Pilih foto profil"
                      className="absolute -right-1 -bottom-1 inline-flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 shadow-sm transition-transform hover:scale-105 hover:text-emerald-700 active:scale-95 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:text-emerald-400"
                    >
                      <Camera className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                    </button>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
                    <div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Foto Profil
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                        Unggah gambar (JPG, PNG, atau WebP) untuk mengganti inisial di pojok kanan atas. Otomatis dipotong persegi.
                      </p>
                    </div>

                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleSelectAvatarFile}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={isProcessingAvatar}
                        className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-2.5 sm:px-3 py-1.5 text-[11.5px] sm:text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          {isProcessingAvatar
                            ? 'Memproses foto…'
                            : avatarUrlDraft
                            ? 'Ganti foto'
                            : 'Pilih foto'}
                        </span>
                      </button>

                      {avatarUrlDraft && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarUrlDraft(undefined);
                            setProfileFeedback({
                              ok: true,
                              message:
                                'Foto dihapus. Klik "Simpan Profil" untuk kembali ke avatar inisial.',
                            });
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11.5px] sm:text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Hapus foto</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4">
                  <div>
                    <label
                      htmlFor="account-display-name"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Nama tampilan
                    </label>
                    <input
                      id="account-display-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-[13px] sm:px-3.5 sm:text-sm text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="account-email-readonly"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Alamat email
                    </label>
                    <input
                      id="account-email-readonly"
                      type="email"
                      value={session.user.email}
                      disabled
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[13px] sm:px-3.5 sm:text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-400"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Warna latar inisial
                  </span>
                  <p className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Dipakai saat belum memakai foto profil.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {AVATAR_COLORS.map((color) => {
                      const selected = avatarColor === color;
                      return (
                        <button
                          key={color}
                          type="button"
                          onClick={() => setAvatarColor(color)}
                          aria-label={`Pilih warna avatar ${color}`}
                          aria-pressed={selected}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition-transform ${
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
                    disabled={isSavingProfile || isProcessingAvatar}
                    className="min-h-[40px] rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50"
                  >
                    {isSavingProfile ? 'Menyimpan…' : 'Simpan Profil'}
                  </button>
                </div>
              </form>

              <div className="border-t border-zinc-200 pt-5 dark:border-zinc-800">
                <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  <Shield className="h-3.5 w-3.5 text-zinc-500" />
                  <span>Ganti Kata Sandi</span>
                </div>
                <p className="mb-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Perbarui kata sandi akun kamu secara berkala agar tetap aman.
                </p>

                <form onSubmit={handlePasswordSubmit} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="account-current-pw"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Kata sandi saat ini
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
                        Kata sandi baru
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
                        Ulangi sandi baru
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
                    className="min-h-[38px] rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {isSavingPassword ? 'Memperbarui…' : 'Perbarui Kata Sandi'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {activeTab === 'sync' && (
            <div key="tab-sync" className="nuvra-tab-in space-y-5">
              <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Simpan cadangan semua riwayat chat ke file JSON agar aman saat ganti perangkat atau hapus cache browser.
              </p>
              {/* Saved Workspace Snapshot Metrics */}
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

              {/* Consumer-friendly Backup & Restore */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Backup &amp; Restore
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Download a copy of your chats, prompts, and skills, or import from another device.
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
                          message: 'Backup downloaded as JSON.',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Export backup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => backupInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>Import backup</span>
                    </button>
                  </div>
                </div>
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

              {/* Collapsible Self-Hosted Server Sync */}
              <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <button
                  type="button"
                  aria-expanded={showServerSync}
                  onClick={() => setShowServerSync((prev) => !prev)}
                  className="flex w-full items-center justify-between text-left text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  <span>Advanced: Self-hosted cloud sync (optional)</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      showServerSync ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showServerSync && (
                  <div className="mt-4 space-y-4">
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
                          Browser Only (Default)
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Saved directly on this browser without an external server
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
                          Custom Sync Server (cPanel)
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Connect your own MySQL REST API endpoint
                        </div>
                      </button>
                    </div>

                    {draftSync.mode === 'cpanel-api' && (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between gap-2">
                          <label
                            htmlFor="sync-cpanel-base-url"
                            className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                          >
                            Server API Base URL
                          </label>
                          {(() => {
                            const def = getDefaultCpanelSyncConfig();
                            return def.apiBaseUrl &&
                              draftSync.apiBaseUrl.trim() !== def.apiBaseUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftSync((prev) => ({
                                    ...prev,
                                    apiBaseUrl: def.apiBaseUrl,
                                  }))
                                }
                                className="text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                              >
                                Use hosting default
                              </button>
                            ) : null;
                          })()}
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row">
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
                          const saved = handleSaveSyncConfig();
                          if (saved) {
                            await onPushSync(saved);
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
                          const saved = handleSaveSyncConfig();
                          if (saved) {
                            await onPullSync(saved);
                          }
                        }}
                        className="rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                      >
                        Pull &amp; merge
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = resetCpanelSyncConfig();
                          setDraftSync(next);
                          onUpdateSyncConfig(next);
                          setSyncFeedback({
                            ok: true,
                            message:
                              next.mode === 'cpanel-api'
                                ? `Reset to hosting default (${next.apiBaseUrl}).`
                                : 'Reset to default (Browser Only).',
                          });
                        }}
                        className="rounded-xl px-3 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800 whitespace-nowrap"
                      >
                        Reset default
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'developer' && (
            <div key="tab-developer" className="nuvra-tab-in space-y-5">
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
                <p className="mb-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Opsional: jika tidak diisi, aplikasi tetap berjalan memakai kunci server bawaan. Tambahkan kunci NVIDIA NIM sendiri jika ingin memakai kuota pribadi.
                </p>
                {session.source === 'cpanel-api' ? (
                  <span>
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Prioritas otomatis:
                    </strong>{' '}
                    kunci aktif di akunmu (Primary lebih dulu) diprioritaskan sebelum server bawaan, dan otomatis pindah ke kunci cadangan jika limit habis.
                  </span>
                ) : (
                  <span>
                    <strong className="font-semibold text-zinc-900 dark:text-zinc-100">
                      Prioritas otomatis:
                    </strong>{' '}
                    kunci aktifmu (Primary lebih dulu) diprioritaskan sebelum server bawaan dan otomatis pindah saat limit. Tersimpan aman di browser ini.
                  </span>
                )}
              </div>

              {apiKeys.some((k) => k.isActive) &&
                proxyRoutingCheck &&
                (proxyRoutingCheck.supportsUserKeys === false ||
                  (session.source === 'cpanel-api' &&
                    proxyRoutingCheck.keyRouting?.authApiConfigured === false) ||
                  (session.source === 'local-fallback' &&
                    proxyRoutingCheck.keyRouting?.allowClientKey === false)) && (
                  <div
                    role="note"
                    className="flex flex-wrap items-start justify-between gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/75 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:border-amber-400/20 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300"
                        aria-hidden="true"
                      />
                      <span>
                        {session.source === 'cpanel-api'
                          ? 'Your deployed Appwrite proxy does not have AUTH_API_URL enabled yet, so requests still fall back to the default server key. Set AUTH_API_URL and redeploy the function.'
                          : 'Your deployed Appwrite proxy currently ignores client-supplied keys (ALLOW_CLIENT_API_KEY is off). Redeploy the updated function or enable ALLOW_CLIENT_API_KEY=true.'}
                      </span>
                    </div>
                    {onOpenConnectionSettings && (
                      <button
                        type="button"
                        onClick={onOpenConnectionSettings}
                        className="shrink-0 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-950 transition-colors hover:bg-amber-100/60 dark:border-amber-400/30 dark:bg-amber-950/50 dark:text-amber-100 dark:hover:bg-amber-900/50"
                      >
                        Connection settings
                      </button>
                    )}
                  </div>
                )}

              {/* Add Single or Bulk Keys */}
              <form
                onSubmit={handleAddKeysSubmit}
                className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setKeyInputMode('single')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        keyInputMode === 'single'
                          ? 'bg-emerald-600 text-white'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      Single Key
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeyInputMode('bulk')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        keyInputMode === 'bulk'
                          ? 'bg-emerald-600 text-white'
                          : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      Bulk Import (Many Keys)
                    </button>
                  </div>

                  <select
                    aria-label="API Key Provider"
                    value={keyProvider}
                    onChange={(e) =>
                      setKeyProvider(e.target.value as UserApiKeyProvider)
                    }
                    className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs text-zinc-800 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="nvidia">NVIDIA NIM</option>
                    <option value="openai-compatible">OpenAI-Compatible</option>
                  </select>
                </div>

                {keyInputMode === 'single' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="user-key-label"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        Label
                      </label>
                      <input
                        id="user-key-label"
                        type="text"
                        value={singleKeyLabel}
                        onChange={(e) => setSingleKeyLabel(e.target.value)}
                        placeholder={`NVIDIA Key #${apiKeys.length + 1}`}
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="user-key-value"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                      >
                        API Key *
                      </label>
                      <div className="relative">
                        <input
                          id="user-key-value"
                          type={showSingleKey ? 'text' : 'password'}
                          value={singleKeyValue}
                          onChange={(e) => setSingleKeyValue(e.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder="nvapi-xxxxxxxxxxxxxxxxxxxx"
                          className="w-full rounded-xl border border-zinc-300 bg-white py-2 pr-9 pl-3 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSingleKey((prev) => !prev)}
                          aria-label={showSingleKey ? 'Hide key' : 'Show key'}
                          className="absolute top-1/2 right-2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        >
                          {showSingleKey ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="user-keys-bulk"
                      className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                    >
                      Paste multiple keys (one per line, or <code className="font-mono">Label | nvapi-...</code>)
                    </label>
                    <textarea
                      id="user-keys-bulk"
                      rows={4}
                      value={bulkKeysText}
                      onChange={(e) => setBulkKeysText(e.target.value)}
                      spellCheck={false}
                      placeholder={
                        'Main Key | nvapi-xxxxxxxxxxxx\nBackup Key 1 | nvapi-yyyyyyyyyyyy\nnvapi-zzzzzzzzzzzz'
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-white p-3 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                )}

                {keysFeedback && (
                  <p
                    className={`text-xs ${
                      keysFeedback.ok
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {keysFeedback.message}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    Active keys rotate &amp; fail over automatically on 401/403/429.
                  </span>
                  <button
                    type="submit"
                    disabled={isSavingKeys}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {isSavingKeys
                        ? 'Saving…'
                        : keyInputMode === 'bulk'
                        ? 'Import Keys'
                        : 'Add Key'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Saved Key Pool */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Your Key Pool ({apiKeys.length})
                  </h3>
                  <button
                    type="button"
                    onClick={refreshApiKeys}
                    disabled={isLoadingKeys}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isLoadingKeys ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh</span>
                  </button>
                </div>

                {apiKeys.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 px-4 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                    {isLoadingKeys
                      ? 'Loading saved API keys…'
                      : 'No API keys added yet. Add one or bulk-import keys above.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {apiKeys.map((item, idx) => {
                      const firstActiveKeyId = apiKeys.find((k) => k.isActive)?.id;
                      const isEffectivePrimary = item.isActive && item.id === firstActiveKeyId;
                      return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                              {item.label}
                            </span>
                            {isEffectivePrimary && (
                              <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                                Primary
                              </span>
                            )}
                            {!item.isActive && (
                              <span className="rounded-md bg-zinc-200 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                                Paused
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {item.keyHint} · {item.provider}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {idx > 0 && !isEffectivePrimary && (
                            <button
                              type="button"
                              onClick={() => handleMakeKeyPrimary(item)}
                              title="Set as primary key"
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              <Star className="h-3 w-3" />
                              <span>Primary</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleKeyActive(item)}
                            className="rounded-lg border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            {item.isActive ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteKey(item)}
                            aria-label={`Delete ${item.label}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Collapsible Backend Contract & SQL Schema */}
              <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <button
                  type="button"
                  aria-expanded={showBackendContract}
                  onClick={() => setShowBackendContract((prev) => !prev)}
                  className="flex w-full items-center justify-between text-left text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
                >
                  <span>Self-hosting reference: REST API &amp; MySQL schema</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      showBackendContract ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showBackendContract && (
                  <div className="mt-3 space-y-4 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                    <p>
                      Use this endpoint contract and MySQL schema when hosting your own cPanel backend (PHP 8+ / Node).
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
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-200 px-4 py-3 sm:px-6 sm:py-3.5 dark:border-zinc-800">
          <button
            type="button"
            onClick={async () => {
              await onSignOut();
              onClose();
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Keluar Akun</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] rounded-xl border border-zinc-300 px-4 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
};
