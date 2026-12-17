import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import appwriteFunctionPackageJson from '../../backend/appwrite-function/package.json?raw';
import appwriteFunctionMainJs from '../../backend/appwrite-function/src/main.js?raw';
import {
  fetchAvailableModels,
  testAppwriteConnection,
  validateAppwriteConfig,
} from '../services/appwriteClient';
import {
  normalizeCpanelBaseUrl,
  testCpanelHealth,
  validateCpanelConfig,
} from '../services/cpanelSyncClient';
import {
  DEFAULT_APPWRITE_FUNCTION_URL,
  getDefaultCpanelSyncConfig,
} from '../utils/chatStorage';
import type {
  AppwriteConfig,
  AppwriteConnectionMode,
  CpanelSyncConfig,
  NvidiaModel,
} from '../types/chat';
import {
  APPWRITE_NODE_RUNTIMES,
  buildAppwriteBundleFiles,
  createAppwriteBundleZip,
  generateProxySecret,
  UPSTREAM_PROVIDER_PRESETS,
  validateAppwriteBundleOptions,
  type AppwriteBundleOptions,
  type AppwriteBundleValidationResult,
  type AppwriteExecuteAccess,
  type AppwriteNodeRuntime,
  type UpstreamProviderPresetId,
} from '../utils/appwriteBundle';

function getBrowserOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
}

function createInitialBundleOptions(
  config: AppwriteConfig,
  defaultAuthApiUrl = ''
): AppwriteBundleOptions {
  return {
    endpoint: config.endpoint || 'https://cloud.appwrite.io/v1',
    projectId: config.projectId || '',
    functionId: config.functionId || 'nuvra-ai-proxy',
    functionName: 'Nuvra AI Proxy',
    runtime: 'node-22.0',
    executeAccess: 'any',
    upstreamPreset: 'nvidia-nim',
    upstreamBaseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKey: '',
    allowedOrigin: getBrowserOrigin() || '*',
    proxySecret: config.proxySecret || '',
    authApiUrl: defaultAuthApiUrl || '',
    authBridgeSecret: '',
    allowClientApiKey: true,
    requireUserApiKey: false,
    timeoutMs: 90000,
    allowLocalUpstream: false,
    embedSecretsInBundle: true,
  };
}

interface AppwriteModalProps {
  isOpen: boolean;
  config: AppwriteConfig;
  syncConfig?: CpanelSyncConfig;
  defaultAuthApiUrl?: string;
  userAuth?: {
    authToken?: string;
    clientApiKeys?: string[];
  };
  onSave: (config: AppwriteConfig) => void;
  onSaveSyncConfig?: (config: CpanelSyncConfig) => void;
  onResetSyncConfig?: () => CpanelSyncConfig;
  onModelsSynced?: (models: NvidiaModel[]) => void;
  onClose: () => void;
}

export const AppwriteModal: React.FC<AppwriteModalProps> = ({
  isOpen,
  config,
  syncConfig,
  defaultAuthApiUrl,
  userAuth,
  onSave,
  onSaveSyncConfig,
  onResetSyncConfig,
  onModelsSynced,
  onClose,
}) => {
  const defaultSyncConfig = useMemo(() => getDefaultCpanelSyncConfig(), []);
  const [activeTab, setActiveTab] = useState<
    'connection' | 'cpanel' | 'bundle-zip' | 'function-code'
  >('connection');
  const [draft, setDraft] = useState<AppwriteConfig>(config);
  const [draftSync, setDraftSync] = useState<CpanelSyncConfig>(
    syncConfig || defaultSyncConfig
  );
  const [cpanelError, setCpanelError] = useState<string | null>(null);
  const [cpanelTestResult, setCpanelTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isTestingCpanel, setIsTestingCpanel] = useState(false);
  const [errors, setErrors] = useState<
    Partial<Record<'functionUrl' | 'endpoint' | 'projectId' | 'functionId', string>>
  >({});
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncingModels, setIsSyncingModels] = useState(false);
  const [copiedCode, setCopiedCode] = useState<'main' | 'pkg' | 'preview' | 'origin' | null>(null);
  const [showProxySecret, setShowProxySecret] = useState(false);

  const [bundleOpts, setBundleOpts] = useState<AppwriteBundleOptions>(() =>
    createInitialBundleOptions(config, defaultAuthApiUrl)
  );
  const [bundleErrors, setBundleErrors] = useState<
    AppwriteBundleValidationResult['errors']
  >({});
  const [showBundleApiKey, setShowBundleApiKey] = useState(false);
  const [showBundleProxySecret, setShowBundleProxySecret] = useState(false);
  const [isBuildingZip, setIsBuildingZip] = useState(false);
  const [bundleNotice, setBundleNotice] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [previewFilePath, setPreviewFilePath] = useState<string>('appwrite.config.json');

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setDraftSync(syncConfig || defaultSyncConfig);
      setCpanelError(null);
      setCpanelTestResult(null);
      setIsTestingCpanel(false);
      setErrors({});
      setTestResult(null);
      setShowProxySecret(false);
      setBundleOpts(createInitialBundleOptions(config, defaultAuthApiUrl));
      setBundleErrors({});
      setShowBundleApiKey(false);
      setShowBundleProxySecret(false);
      setBundleNotice(null);
    }
  }, [isOpen, config, syncConfig, defaultSyncConfig, defaultAuthApiUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const generatedFiles = useMemo(
    () =>
      buildAppwriteBundleFiles(
        bundleOpts,
        appwriteFunctionMainJs,
        appwriteFunctionPackageJson
      ),
    [bundleOpts]
  );

  if (!isOpen) return null;

  const handleModeChange = (mode: AppwriteConnectionMode) => {
    setDraft((prev) => ({ ...prev, mode }));
    setErrors({});
    setTestResult(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateAppwriteConfig(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }
    onSave({
      ...draft,
      proxySecret: draft.proxySecret?.trim() || undefined,
    });
    onClose();
  };

  const handleTest = async () => {
    const validation = validateAppwriteConfig(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      setTestResult(null);
      return;
    }
    setErrors({});
    setIsTesting(true);
    const result = await testAppwriteConnection(draft);
    setTestResult(result);
    setIsTesting(false);
  };

  const handleSyncModels = async () => {
    const validation = validateAppwriteConfig(draft);
    if (!validation.valid) {
      setErrors(validation.errors);
      setTestResult(null);
      return;
    }
    setErrors({});
    setIsSyncingModels(true);
    const res = await fetchAvailableModels(draft, userAuth);
    if (res.error) {
      setTestResult({ ok: false, message: res.error });
    } else {
      onModelsSynced?.(res.models);
      setTestResult({
        ok: true,
        message: `Synced ${res.models.length} live models from your upstream proxy.`,
      });
    }
    setIsSyncingModels(false);
  };

  const isDraftSyncCustom =
    draftSync.mode !== defaultSyncConfig.mode ||
    draftSync.apiBaseUrl.trim() !== defaultSyncConfig.apiBaseUrl.trim() ||
    draftSync.autoSync !== defaultSyncConfig.autoSync;

  const handleSaveCpanel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: CpanelSyncConfig = {
      ...draftSync,
      apiBaseUrl: normalizeCpanelBaseUrl(draftSync.apiBaseUrl),
    };
    const check = validateCpanelConfig(cleaned);
    if (!check.valid) {
      setCpanelError(check.error || 'Enter a valid cPanel API URL.');
      return;
    }
    setDraftSync(cleaned);
    setCpanelError(null);
    onSaveSyncConfig?.(cleaned);
    onClose();
  };

  const handleTestCpanel = async () => {
    const cleaned: CpanelSyncConfig = {
      ...draftSync,
      apiBaseUrl: normalizeCpanelBaseUrl(draftSync.apiBaseUrl),
    };
    const check = validateCpanelConfig(cleaned);
    if (!check.valid) {
      setCpanelError(check.error || 'Enter a valid cPanel API URL.');
      setCpanelTestResult(null);
      return;
    }
    setDraftSync(cleaned);
    setCpanelError(null);
    setIsTestingCpanel(true);
    const res = await testCpanelHealth(cleaned);
    setCpanelTestResult(res);
    setIsTestingCpanel(false);
  };

  const handleResetCpanelDefault = () => {
    const next = onResetSyncConfig ? onResetSyncConfig() : getDefaultCpanelSyncConfig();
    setDraftSync(next);
    setCpanelError(null);
    setCpanelTestResult({
      ok: true,
      message:
        next.mode === 'cpanel-api'
          ? `Restored hosting default (${next.apiBaseUrl}).`
          : 'Restored default (Browser Only).',
    });
  };

  const handleCopySnippet = async (
    which: 'main' | 'pkg' | 'preview' | 'origin',
    text: string
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(which);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePresetChange = (presetId: UpstreamProviderPresetId) => {
    const preset = UPSTREAM_PROVIDER_PRESETS.find((p) => p.id === presetId);
    setBundleOpts((prev) => ({
      ...prev,
      upstreamPreset: presetId,
      upstreamBaseUrl:
        presetId === 'custom' ? prev.upstreamBaseUrl : preset?.baseUrl || '',
    }));
    setBundleErrors((prev) => ({ ...prev, upstreamBaseUrl: undefined }));
    setBundleNotice(null);
  };

  const syncBundleIdsToConnection = (nextOpts: AppwriteBundleOptions) => {
    setDraft((prev) => ({
      ...prev,
      endpoint: nextOpts.endpoint.trim() || prev.endpoint,
      projectId: nextOpts.projectId.trim() || prev.projectId,
      functionId: nextOpts.functionId.trim() || prev.functionId,
      proxySecret: nextOpts.proxySecret.trim() || prev.proxySecret,
    }));
  };

  const handleDownloadZip = async () => {
    const validation = validateAppwriteBundleOptions(bundleOpts);
    if (!validation.valid) {
      setBundleErrors(validation.errors);
      setBundleNotice(null);
      return;
    }
    setBundleErrors({});
    setIsBuildingZip(true);
    setBundleNotice(null);

    try {
      syncBundleIdsToConnection(bundleOpts);
      const blob = await createAppwriteBundleZip(
        bundleOpts,
        appwriteFunctionMainJs,
        appwriteFunctionPackageJson
      );
      const fileSlug =
        bundleOpts.functionId
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9._-]+/g, '-') || 'nuvra-appwrite-function';
      const filename = `${fileSlug}-appwrite.zip`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      setBundleNotice({
        ok: true,
        message: `Downloaded ${filename} with pre-configured Appwrite manifest & proxy code. Extract and run "npx appwrite-cli push functions" or upload to Appwrite.`,
      });
    } catch (err) {
      setBundleNotice({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Could not generate Appwrite deployment ZIP.',
      });
    } finally {
      setIsBuildingZip(false);
    }
  };

  return (
    <div
      className="nuvra-backdrop-in fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appwrite-modal-title"
    >
      <div className="nuvra-modal-in flex max-h-[94dvh] sm:max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#17191C]">
        <div
          aria-hidden="true"
          className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-zinc-300/80 dark:bg-zinc-700/80 sm:hidden"
        />
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2.5 border-b border-zinc-200 px-4 py-3 sm:px-6 sm:py-4 dark:border-zinc-800">
          <div className="min-w-0 flex-1">
            <h2
              id="appwrite-modal-title"
              className="text-[15px] sm:text-base font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Koneksi Server AI &amp; Akun
            </h2>
            <p className="mt-0.5 line-clamp-2 sm:line-clamp-none text-[11px] sm:text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Untuk pengguna biasa, pengaturan bawaan sudah langsung siap dipakai. Ubah bagian ini hanya jika ingin menghubungkan server pribadi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connection settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl sm:rounded-lg bg-zinc-100/80 sm:bg-transparent text-zinc-500 transition-[background-color,color,transform] hover:bg-zinc-200/70 hover:text-zinc-900 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 dark:bg-white/[0.06] dark:sm:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex shrink-0 items-center gap-1 overflow-x-auto no-scrollbar border-b border-zinc-200 px-4 pt-1.5 sm:px-6 sm:pt-2 dark:border-zinc-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'connection'}
            onClick={() => setActiveTab('connection')}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'connection'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            AI Endpoint
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'cpanel'}
            onClick={() => setActiveTab('cpanel')}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'cpanel'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>Account &amp; Login (cPanel)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'bundle-zip'}
            onClick={() => {
              setBundleOpts((prev) => ({
                ...prev,
                endpoint: draft.endpoint || prev.endpoint,
                projectId: draft.projectId || prev.projectId,
                functionId: draft.functionId || prev.functionId,
                proxySecret: draft.proxySecret ?? prev.proxySecret,
                authApiUrl:
                  draftSync.mode === 'cpanel-api'
                    ? draftSync.apiBaseUrl.trim()
                    : prev.authApiUrl,
              }));
              setActiveTab('bundle-zip');
            }}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'bundle-zip'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <FileArchive className="h-3.5 w-3.5" />
            <span>Deploy ZIP Builder</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'function-code'}
            onClick={() => setActiveTab('function-code')}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'function-code'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Function Source
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {activeTab === 'connection' ? (
            <form id="appwrite-config-form" onSubmit={handleSave} className="space-y-5">
              <div>
                <span className="mb-2 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Fetch Mode
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: 'function-url',
                        label: 'Function URL',
                        desc: 'Direct Appwrite domain fetch with streaming',
                      },
                      {
                        id: 'appwrite-sdk',
                        label: 'Execution API',
                        desc: 'Appwrite /v1/functions endpoint',
                      },
                    ] as const
                  ).map((item) => {
                    const selected = draft.mode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleModeChange(item.id)}
                        className={`rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                          selected
                            ? 'border-emerald-600 bg-emerald-50/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                            : 'border-zinc-200 bg-zinc-50/50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {item.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {draft.mode === 'function-url' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="appwrite-function-url"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Appwrite Function Domain URL
                    </label>
                    {draft.functionUrl.trim() !== DEFAULT_APPWRITE_FUNCTION_URL && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft((prev) => ({
                            ...prev,
                            functionUrl: DEFAULT_APPWRITE_FUNCTION_URL,
                          }));
                          setErrors({});
                          setTestResult(null);
                        }}
                        className="text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        Use default URL
                      </button>
                    )}
                  </div>
                  <input
                    id="appwrite-function-url"
                    type="url"
                    value={draft.functionUrl}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, functionUrl: e.target.value }));
                      setErrors({});
                    }}
                    placeholder={DEFAULT_APPWRITE_FUNCTION_URL}
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {errors.functionUrl && (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {errors.functionUrl}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Sends POST requests with model, messages, temperature, and max_tokens directly to your Appwrite Function.
                  </p>
                </div>
              )}

              {draft.mode === 'appwrite-sdk' && (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="appwrite-endpoint"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Appwrite API Endpoint
                    </label>
                    <input
                      id="appwrite-endpoint"
                      type="url"
                      value={draft.endpoint}
                      onChange={(e) => {
                        setDraft((prev) => ({ ...prev, endpoint: e.target.value }));
                        setErrors((prev) => ({ ...prev, endpoint: undefined }));
                      }}
                      placeholder="https://cloud.appwrite.io/v1"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    {errors.endpoint && (
                      <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                        {errors.endpoint}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="appwrite-project-id"
                        className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Project ID
                      </label>
                      <input
                        id="appwrite-project-id"
                        type="text"
                        value={draft.projectId}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, projectId: e.target.value }));
                          setErrors((prev) => ({ ...prev, projectId: undefined }));
                        }}
                        placeholder="67a1b2c3001122334455"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      {errors.projectId && (
                        <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                          {errors.projectId}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="appwrite-function-id"
                        className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Function ID
                      </label>
                      <input
                        id="appwrite-function-id"
                        type="text"
                        value={draft.functionId}
                        onChange={(e) => {
                          setDraft((prev) => ({ ...prev, functionId: e.target.value }));
                          setErrors((prev) => ({ ...prev, functionId: undefined }));
                        }}
                        placeholder="nvidia-nim-proxy"
                        className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      {errors.functionId && (
                        <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                          {errors.functionId}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="appwrite-proxy-secret"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  <Shield className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Proxy Access Token (optional · X-Proxy-Secret)</span>
                </label>
                <div className="relative">
                  <input
                    id="appwrite-proxy-secret"
                    type={showProxySecret ? 'text' : 'password'}
                    value={draft.proxySecret || ''}
                    onChange={(e) => {
                      setDraft((prev) => ({
                        ...prev,
                        proxySecret: e.target.value,
                      }));
                      setTestResult(null);
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="Leave blank if PROXY_SECRET is not set on your Function"
                    className="w-full rounded-xl border border-zinc-300 bg-white py-2.5 pr-10 pl-3.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowProxySecret((prev) => !prev)}
                    aria-label={
                      showProxySecret ? 'Hide proxy access token' : 'Show proxy access token'
                    }
                    className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    {showProxySecret ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Matches your Appwrite Function&apos;s <code className="font-mono">PROXY_SECRET</code> gate (not your server-side <code className="font-mono">NVIDIA_API_KEY</code>). Kept strictly in session memory and cleared on page refresh — never saved to <code className="font-mono">localStorage</code>.
                </p>
              </div>

              {getBrowserOrigin() && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-zinc-700 dark:text-zinc-200">
                      Current Origin (<code className="font-mono">ALLOWED_ORIGIN</code>):
                    </span>{' '}
                    <code className="font-mono text-zinc-900 dark:text-zinc-100">
                      {getBrowserOrigin()}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopySnippet('origin', getBrowserOrigin())}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {copiedCode === 'origin' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy origin</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {testResult && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    testResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {testResult.message}
                </div>
              )}
            </form>
          ) : activeTab === 'cpanel' ? (
            <form id="cpanel-config-form" onSubmit={handleSaveCpanel} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3.5 py-2.5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
                <div className="min-w-0">
                  <span className="font-medium text-zinc-800 dark:text-zinc-100">
                    {defaultSyncConfig.mode === 'cpanel-api'
                      ? 'Hosting default: '
                      : 'Hosting default: '}
                  </span>
                  {defaultSyncConfig.mode === 'cpanel-api' ? (
                    <code className="break-all font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      {defaultSyncConfig.apiBaseUrl}
                    </code>
                  ) : (
                    <span className="text-zinc-500 dark:text-zinc-400">
                      Browser Only (or configure <code className="font-mono">VITE_CPANEL_API_URL</code> on your hosting build)
                    </span>
                  )}
                </div>
                {isDraftSyncCustom && (
                  <button
                    type="button"
                    onClick={handleResetCpanelDefault}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset to default</span>
                  </button>
                )}
              </div>

              <div>
                <span className="mb-2 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Account &amp; Login Destination
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {(
                    [
                      {
                        id: 'cpanel-api',
                        label: 'cPanel Server API',
                        desc: 'Route sign-in, signup, and sync to your cPanel PHP + MySQL API',
                      },
                      {
                        id: 'local-fallback',
                        label: 'Browser Only (Local)',
                        desc: 'Store accounts and chat history directly in this browser',
                      },
                    ] as const
                  ).map((item) => {
                    const selected = draftSync.mode === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setDraftSync((prev) => ({ ...prev, mode: item.id }));
                          setCpanelError(null);
                          setCpanelTestResult(null);
                        }}
                        className={`rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                          selected
                            ? 'border-emerald-600 bg-emerald-50/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                            : 'border-zinc-200 bg-zinc-50/50 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/50 dark:hover:border-zinc-700'
                        }`}
                      >
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {item.label}
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {item.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {draftSync.mode === 'cpanel-api' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="settings-cpanel-base-url"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      cPanel API Base URL
                    </label>
                    {defaultSyncConfig.apiBaseUrl &&
                      draftSync.apiBaseUrl.trim() !== defaultSyncConfig.apiBaseUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setDraftSync((prev) => ({
                              ...prev,
                              apiBaseUrl: defaultSyncConfig.apiBaseUrl,
                            }));
                            setCpanelError(null);
                            setCpanelTestResult(null);
                          }}
                          className="text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                        >
                          Use hosting default
                        </button>
                      )}
                  </div>
                  <input
                    id="settings-cpanel-base-url"
                    type="text"
                    value={draftSync.apiBaseUrl}
                    onChange={(e) => {
                      setDraftSync((prev) => ({
                        ...prev,
                        apiBaseUrl: e.target.value,
                      }));
                      setCpanelError(null);
                      setCpanelTestResult(null);
                    }}
                    placeholder={
                      defaultSyncConfig.apiBaseUrl || 'https://api.yourdomain.com or /api'
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {cpanelError && (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {cpanelError}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Sign in, account creation, and workspace sync will connect to{' '}
                    <code className="font-mono">/auth/*</code> and{' '}
                    <code className="font-mono">/sync/state</code> under this URL.
                  </p>
                </div>
              )}

              <label
                htmlFor="settings-cpanel-autosync"
                className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 px-4 py-3 dark:border-zinc-800"
              >
                <div>
                  <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    Auto-sync workspace changes
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Keep conversations, custom prompts, and skills synced when signed in
                  </div>
                </div>
                <input
                  id="settings-cpanel-autosync"
                  type="checkbox"
                  checked={draftSync.autoSync}
                  onChange={(e) =>
                    setDraftSync((prev) => ({
                      ...prev,
                      autoSync: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 shrink-0 accent-emerald-600"
                />
              </label>

              {draftSync.mode === 'cpanel-api' && getBrowserOrigin() && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-3 py-2 text-[11px] text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-300">
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-zinc-700 dark:text-zinc-200">
                      Current Origin (<code className="font-mono">allowed_origins</code>):
                    </span>{' '}
                    <code className="font-mono text-zinc-900 dark:text-zinc-100">
                      {getBrowserOrigin()}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopySnippet('origin', getBrowserOrigin())}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    {copiedCode === 'origin' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-500" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        <span>Copy origin</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {cpanelTestResult && (
                <div
                  role={cpanelTestResult.ok ? 'status' : 'alert'}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed [overflow-wrap:anywhere] ${
                    cpanelTestResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {cpanelTestResult.message}
                </div>
              )}
            </form>
          ) : activeTab === 'bundle-zip' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/25 dark:text-emerald-200">
                Fill in your Appwrite Project ID, Function ID, and provider settings below to export a ready-to-deploy <strong>.zip</strong> package (<code className="font-mono">src/main.js</code>, <code className="font-mono">src/runtime-config.json</code>, <code className="font-mono">package.json</code>, <code className="font-mono">appwrite.config.json</code>, and <code className="font-mono">DEPLOY.md</code>).
              </div>

              {/* Project & Function Identity */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="bundle-project-id"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Appwrite Project ID *
                  </label>
                  <input
                    id="bundle-project-id"
                    type="text"
                    value={bundleOpts.projectId}
                    onChange={(e) => {
                      setBundleOpts((prev) => ({ ...prev, projectId: e.target.value }));
                      setBundleErrors((prev) => ({ ...prev, projectId: undefined }));
                      setBundleNotice(null);
                    }}
                    placeholder="67a1b2c3001122334455"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {bundleErrors.projectId && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                      {bundleErrors.projectId}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="bundle-function-id"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Function ID *
                  </label>
                  <input
                    id="bundle-function-id"
                    type="text"
                    value={bundleOpts.functionId}
                    onChange={(e) => {
                      setBundleOpts((prev) => ({ ...prev, functionId: e.target.value }));
                      setBundleErrors((prev) => ({ ...prev, functionId: undefined }));
                      setBundleNotice(null);
                    }}
                    placeholder="nuvra-ai-proxy"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {bundleErrors.functionId && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                      {bundleErrors.functionId}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="bundle-function-name"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Function Name *
                  </label>
                  <input
                    id="bundle-function-name"
                    type="text"
                    value={bundleOpts.functionName}
                    onChange={(e) => {
                      setBundleOpts((prev) => ({ ...prev, functionName: e.target.value }));
                      setBundleErrors((prev) => ({ ...prev, functionName: undefined }));
                    }}
                    placeholder="Nuvra AI Proxy"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {bundleErrors.functionName && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                      {bundleErrors.functionName}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="bundle-endpoint"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Appwrite API Endpoint *
                  </label>
                  <input
                    id="bundle-endpoint"
                    type="url"
                    value={bundleOpts.endpoint}
                    onChange={(e) => {
                      setBundleOpts((prev) => ({ ...prev, endpoint: e.target.value }));
                      setBundleErrors((prev) => ({ ...prev, endpoint: undefined }));
                    }}
                    placeholder="https://cloud.appwrite.io/v1"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {bundleErrors.endpoint && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                      {bundleErrors.endpoint}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="bundle-runtime"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Node.js Runtime
                  </label>
                  <select
                    id="bundle-runtime"
                    value={bundleOpts.runtime}
                    onChange={(e) =>
                      setBundleOpts((prev) => ({
                        ...prev,
                        runtime: e.target.value as AppwriteNodeRuntime,
                      }))
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {APPWRITE_NODE_RUNTIMES.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        {rt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="bundle-execute-access"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Execute Access
                  </label>
                  <select
                    id="bundle-execute-access"
                    value={bundleOpts.executeAccess}
                    onChange={(e) =>
                      setBundleOpts((prev) => ({
                        ...prev,
                        executeAccess: e.target.value as AppwriteExecuteAccess,
                      }))
                    }
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="any">Any (public SPA + CORS / Proxy Secret)</option>
                    <option value="users">Authenticated Appwrite Users only</option>
                  </select>
                </div>
              </div>

              {/* Upstream AI Provider */}
              <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="bundle-provider-preset"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Upstream AI Provider
                    </label>
                    <select
                      id="bundle-provider-preset"
                      value={bundleOpts.upstreamPreset}
                      onChange={(e) =>
                        handlePresetChange(e.target.value as UpstreamProviderPresetId)
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    >
                      {UPSTREAM_PROVIDER_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="bundle-timeout-ms"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Upstream Timeout (ms)
                    </label>
                    <input
                      id="bundle-timeout-ms"
                      type="number"
                      min={5000}
                      max={600000}
                      step={1000}
                      value={bundleOpts.timeoutMs}
                      onChange={(e) => {
                        setBundleOpts((prev) => ({
                          ...prev,
                          timeoutMs: Number(e.target.value) || 90000,
                        }));
                        setBundleErrors((prev) => ({ ...prev, timeoutMs: undefined }));
                      }}
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    {bundleErrors.timeoutMs && (
                      <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                        {bundleErrors.timeoutMs}
                      </p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="bundle-upstream-url"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Upstream Base URL (<code className="font-mono">UPSTREAM_BASE_URL</code>)
                  </label>
                  <input
                    id="bundle-upstream-url"
                    type="url"
                    value={bundleOpts.upstreamBaseUrl}
                    onChange={(e) => {
                      setBundleOpts((prev) => ({
                        ...prev,
                        upstreamPreset: 'custom',
                        upstreamBaseUrl: e.target.value,
                      }));
                      setBundleErrors((prev) => ({ ...prev, upstreamBaseUrl: undefined }));
                    }}
                    placeholder="https://integrate.api.nvidia.com/v1"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {bundleErrors.upstreamBaseUrl && (
                    <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                      {bundleErrors.upstreamBaseUrl}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="bundle-api-key"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Upstream API Key (optional · never saved in browser)
                  </label>
                  <div className="relative">
                    <input
                      id="bundle-api-key"
                      type={showBundleApiKey ? 'text' : 'password'}
                      value={bundleOpts.apiKey}
                      onChange={(e) =>
                        setBundleOpts((prev) => ({ ...prev, apiKey: e.target.value }))
                      }
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={
                        UPSTREAM_PROVIDER_PRESETS.find(
                          (p) => p.id === bundleOpts.upstreamPreset
                        )?.keyPlaceholder || 'nvapi-...'
                      }
                      className="w-full rounded-xl border border-zinc-300 bg-white py-2 pr-10 pl-3 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBundleApiKey((prev) => !prev)}
                      aria-label={showBundleApiKey ? 'Hide API key' : 'Show API key'}
                      className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      {showBundleApiKey ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* CORS & Security */}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="bundle-allowed-origin"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Allowed CORS Origin
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const origin = getBrowserOrigin();
                        if (origin) {
                          setBundleOpts((prev) => ({ ...prev, allowedOrigin: origin }));
                        }
                      }}
                      className="text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Use current origin
                    </button>
                  </div>
                  <input
                    id="bundle-allowed-origin"
                    type="text"
                    value={bundleOpts.allowedOrigin}
                    onChange={(e) =>
                      setBundleOpts((prev) => ({ ...prev, allowedOrigin: e.target.value }))
                    }
                    placeholder="https://yourdomain.com"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="bundle-proxy-secret"
                      className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Proxy Secret (<code className="font-mono">X-Proxy-Secret</code>)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setBundleOpts((prev) => ({
                          ...prev,
                          proxySecret: generateProxySecret(24),
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Generate</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="bundle-proxy-secret"
                      type={showBundleProxySecret ? 'text' : 'password'}
                      value={bundleOpts.proxySecret}
                      onChange={(e) =>
                        setBundleOpts((prev) => ({ ...prev, proxySecret: e.target.value }))
                      }
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Optional shared secret"
                      className="w-full rounded-xl border border-zinc-300 bg-white py-2 pr-10 pl-3 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowBundleProxySecret((prev) => !prev)}
                      aria-label={
                        showBundleProxySecret ? 'Hide proxy secret' : 'Show proxy secret'
                      }
                      className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    >
                      {showBundleProxySecret ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Per-User Login Key Lookup */}
              <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
                <div className="space-y-0.5">
                  <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    Per-User Key Lookup &amp; Priority Routing
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Priority: 1) Logged-in account keys → 2) Local-account key header (if enabled) → 3) Default server key fallback.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="bundle-auth-api-url"
                      className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      User Auth / cPanel API URL (<code className="font-mono">AUTH_API_URL</code>)
                    </label>
                    <input
                      id="bundle-auth-api-url"
                      type="url"
                      value={bundleOpts.authApiUrl}
                      onChange={(e) => {
                        setBundleOpts((prev) => ({
                          ...prev,
                          authApiUrl: e.target.value,
                        }));
                        setBundleErrors((prev) => ({ ...prev, authApiUrl: undefined }));
                      }}
                      placeholder="https://api.yourdomain.com"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    {bundleErrors.authApiUrl && (
                      <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
                        {bundleErrors.authApiUrl}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label
                        htmlFor="bundle-auth-bridge-secret"
                        className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                      >
                        Bridge Secret (<code className="font-mono">AUTH_BRIDGE_SECRET</code>)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setBundleOpts((prev) => ({
                            ...prev,
                            authBridgeSecret: generateProxySecret(24),
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>Generate</span>
                      </button>
                    </div>
                    <input
                      id="bundle-auth-bridge-secret"
                      type="text"
                      value={bundleOpts.authBridgeSecret}
                      onChange={(e) =>
                        setBundleOpts((prev) => ({
                          ...prev,
                          authBridgeSecret: e.target.value,
                        }))
                      }
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="cPanel config.php bridge_secret"
                      className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bundleOpts.allowClientApiKey}
                      onChange={(e) =>
                        setBundleOpts((prev) => ({
                          ...prev,
                          allowClientApiKey: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
                    />
                    <span>
                      Allow local-account key header (<code className="font-mono">ALLOW_CLIENT_API_KEY=true</code>) when testing without a cPanel auth server
                    </span>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bundleOpts.requireUserApiKey}
                      onChange={(e) =>
                        setBundleOpts((prev) => ({
                          ...prev,
                          requireUserApiKey: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
                    />
                    <span>
                      Require user&apos;s own login API key (<code className="font-mono">REQUIRE_USER_API_KEY=true</code>, disable server fallback key)
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex flex-col gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bundleOpts.embedSecretsInBundle}
                    onChange={(e) =>
                      setBundleOpts((prev) => ({
                        ...prev,
                        embedSecretsInBundle: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
                  />
                  <span>
                    Include API key &amp; Proxy Secret inside <code className="font-mono">src/runtime-config.json</code> and <code className="font-mono">.env</code> so the function works immediately on upload (added to <code className="font-mono">.gitignore</code> — only use for direct/private deploy).
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bundleOpts.allowLocalUpstream}
                    onChange={(e) =>
                      setBundleOpts((prev) => ({
                        ...prev,
                        allowLocalUpstream: e.target.checked,
                      }))
                    }
                    className="mt-0.5 h-3.5 w-3.5 rounded border-zinc-300 accent-emerald-600"
                  />
                  <span>
                    Allow local/HTTP upstream (<code className="font-mono">ALLOW_LOCAL_UPSTREAM=true</code>)
                  </span>
                </label>
              </div>

              {bundleNotice && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    bundleNotice.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300'
                  }`}
                >
                  {bundleNotice.message}
                </div>
              )}

              {/* Generated Bundle Preview */}
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-300">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {Object.keys(generatedFiles).map((filePath) => (
                      <button
                        key={filePath}
                        type="button"
                        onClick={() => setPreviewFilePath(filePath)}
                        className={`rounded-md px-2 py-1 font-mono text-[11px] whitespace-nowrap transition-colors ${
                          previewFilePath === filePath
                            ? 'bg-zinc-800 text-emerald-400'
                            : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                        }`}
                      >
                        {filePath}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCopySnippet(
                        'preview',
                        generatedFiles[previewFilePath] || ''
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-zinc-800"
                  >
                    {copiedCode === 'preview' ? (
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
                <pre className="max-h-44 overflow-auto p-3.5 font-mono text-[11px] text-zinc-100">
                  <code>{generatedFiles[previewFilePath] || ''}</code>
                </pre>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              <ol className="list-decimal space-y-1.5 pl-4">
                <li>
                  In your Appwrite Console, create a new <strong>Function</strong> using the <strong>Node.js 18+</strong> runtime, set entrypoint to <code className="font-mono">src/main.js</code>, and set <strong>Execute access</strong> to <code className="font-mono">Any</code> (or authenticated users).
                </li>
                <li>
                  Under Function <strong>Settings &rarr; Variables</strong>, add <code className="font-mono">NVIDIA_API_KEY</code> (from build.nvidia.com) and restrict <code className="font-mono">ALLOWED_ORIGIN</code> to your site domain.
                </li>
                <li>
                  Optional variables: <code className="font-mono">PROXY_SECRET</code> (require <code className="font-mono">X-Proxy-Secret</code>), <code className="font-mono">UPSTREAM_BASE_URL</code> &amp; <code className="font-mono">UPSTREAM_API_KEY</code> (any OpenAI-compatible <code className="font-mono">https://.../v1</code> provider), and <code className="font-mono">UPSTREAM_TIMEOUT_MS</code> (<code className="font-mono">5000</code>&ndash;<code className="font-mono">600000</code> idle/first-byte timeout).
                </li>
                <li>
                  Deploy the two files below (loaded directly from <code className="font-mono">backend/appwrite-function/</code>), then paste the generated Function domain URL into <strong>Connection Endpoint</strong>.
                </li>
              </ol>

              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3.5 py-2 text-zinc-300">
                  <span className="font-mono">src/main.js</span>
                  <button
                    type="button"
                    onClick={() => handleCopySnippet('main', appwriteFunctionMainJs)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-zinc-800"
                  >
                    {copiedCode === 'main' ? (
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
                <pre className="max-h-60 overflow-auto p-3.5 font-mono text-[12px] text-zinc-100">
                  <code>{appwriteFunctionMainJs}</code>
                </pre>
              </div>

              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
                <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900 px-3.5 py-2 text-zinc-300">
                  <span className="font-mono">package.json</span>
                  <button
                    type="button"
                    onClick={() => handleCopySnippet('pkg', appwriteFunctionPackageJson)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs hover:bg-zinc-800"
                  >
                    {copiedCode === 'pkg' ? (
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
                <pre className="overflow-auto p-3.5 font-mono text-[12px] text-zinc-100">
                  <code>{appwriteFunctionPackageJson}</code>
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-zinc-200 px-4 py-3 sm:px-6 sm:py-3.5 dark:border-zinc-800">
          {activeTab === 'connection' ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={isTesting || isSyncingModels}
                  className="rounded-xl border border-zinc-300 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  {isTesting ? 'Testing…' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  onClick={handleSyncModels}
                  disabled={isSyncingModels || isTesting}
                  className="rounded-xl border border-zinc-300 px-2.5 sm:px-3 py-2 text-[11.5px] sm:text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  {isSyncingModels ? 'Syncing…' : 'Fetch Models'}
                </button>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-3 sm:px-3.5 py-2 text-[11.5px] sm:text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="appwrite-config-form"
                  className="rounded-xl bg-emerald-600 px-3.5 sm:px-4 py-2 text-[11.5px] sm:text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  Save Connection
                </button>
              </div>
            </>
          ) : activeTab === 'cpanel' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestCpanel}
                  disabled={isTestingCpanel}
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-[11.5px] sm:text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  {isTestingCpanel ? 'Testing…' : 'Test Server'}
                </button>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-3 sm:px-3.5 py-2 text-[11.5px] sm:text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="cpanel-config-form"
                  className="rounded-xl bg-emerald-600 px-3.5 sm:px-4 py-2 text-[11.5px] sm:text-xs font-medium text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  Save Account Server
                </button>
              </div>
            </>
          ) : activeTab === 'bundle-zip' ? (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  syncBundleIdsToConnection(bundleOpts);
                  setActiveTab('connection');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-3 py-2 text-[11.5px] sm:text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Apply IDs to Connection</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                disabled={isBuildingZip}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 sm:px-4 py-2 text-[11.5px] sm:text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isBuildingZip ? 'Building ZIP…' : 'Download Deploy ZIP'}</span>
              </button>
            </div>
          ) : (
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={() => setActiveTab('connection')}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
              >
                Back to Connection
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
