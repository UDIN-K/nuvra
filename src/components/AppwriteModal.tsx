import React, { useEffect, useState } from 'react';
import { Check, Copy, Eye, EyeOff, Shield, X } from 'lucide-react';
import appwriteFunctionPackageJson from '../../backend/appwrite-function/package.json?raw';
import appwriteFunctionMainJs from '../../backend/appwrite-function/src/main.js?raw';
import {
  fetchAvailableModels,
  testAppwriteConnection,
  validateAppwriteConfig,
} from '../services/appwriteClient';
import type {
  AppwriteConfig,
  AppwriteConnectionMode,
  NvidiaModel,
} from '../types/chat';

interface AppwriteModalProps {
  isOpen: boolean;
  config: AppwriteConfig;
  onSave: (config: AppwriteConfig) => void;
  onModelsSynced?: (models: NvidiaModel[]) => void;
  onClose: () => void;
}

export const AppwriteModal: React.FC<AppwriteModalProps> = ({
  isOpen,
  config,
  onSave,
  onModelsSynced,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'connection' | 'function-code'>(
    'connection'
  );
  const [draft, setDraft] = useState<AppwriteConfig>(config);
  const [errors, setErrors] = useState<
    Partial<Record<'functionUrl' | 'endpoint' | 'projectId' | 'functionId', string>>
  >({});
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [isSyncingModels, setIsSyncingModels] = useState(false);
  const [copiedCode, setCopiedCode] = useState<'main' | 'pkg' | null>(null);
  const [showProxySecret, setShowProxySecret] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setErrors({});
      setTestResult(null);
      setShowProxySecret(false);
    }
  }, [isOpen, config]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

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
    const res = await fetchAvailableModels(draft);
    if (res.error) {
      setTestResult({ ok: false, message: res.error });
    } else if (res.fromLive) {
      onModelsSynced?.(res.models);
      setTestResult({
        ok: true,
        message: `Synced ${res.models.length} live models from your upstream proxy.`,
      });
    } else {
      setTestResult({
        ok: true,
        message: `Preview mode uses ${res.models.length} built-in models. Connect Appwrite to fetch live models from your proxy.`,
      });
    }
    setIsSyncingModels(false);
  };

  const handleCopySnippet = async (which: 'main' | 'pkg', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(which);
      setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="appwrite-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-[#17191C]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div>
            <h2
              id="appwrite-modal-title"
              className="text-base font-semibold text-zinc-950 dark:text-zinc-50"
            >
              Appwrite &amp; NVIDIA NIM Connection
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Keep your NVIDIA API key securely inside an Appwrite Function and fetch from this static app.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Appwrite settings"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-1 border-b border-zinc-200 px-6 pt-2 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('connection')}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'connection'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Connection Endpoint
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('function-code')}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'function-code'
                ? 'border-emerald-600 text-zinc-950 dark:border-emerald-400 dark:text-white'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            Appwrite Function Code
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'connection' ? (
            <form id="appwrite-config-form" onSubmit={handleSave} className="space-y-5">
              <div>
                <span className="mb-2 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Fetch Mode
                </span>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: 'preview',
                        label: 'Preview Mode',
                        desc: 'Local interactive simulation',
                      },
                      {
                        id: 'function-url',
                        label: 'Function URL',
                        desc: 'Direct Appwrite domain fetch',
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

              {draft.mode === 'preview' && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-300">
                  Preview Mode lets you explore the chat interface, reasoning traces, and live HTML/SVG Artifacts without deploying an Appwrite Function yet. Switch to <strong>Function URL</strong> or <strong>Execution API</strong> once your Appwrite Function is live.
                </div>
              )}

              {draft.mode === 'function-url' && (
                <div>
                  <label
                    htmlFor="appwrite-function-url"
                    className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Appwrite Function Domain URL
                  </label>
                  <input
                    id="appwrite-function-url"
                    type="url"
                    value={draft.functionUrl}
                    onChange={(e) => {
                      setDraft((prev) => ({ ...prev, functionUrl: e.target.value }));
                      setErrors({});
                    }}
                    placeholder="https://67a1b2c3d4e5.appwrite.global/"
                    className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-600 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  {errors.functionUrl && (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {errors.functionUrl}
                    </p>
                  )}
                  <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    The static app sends a POST request with model, messages, temperature, and max_tokens to this URL.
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

              {draft.mode !== 'preview' && (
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
                  Optional variables: <code className="font-mono">PROXY_SECRET</code> (require <code className="font-mono">X-Proxy-Secret</code>), <code className="font-mono">UPSTREAM_BASE_URL</code> &amp; <code className="font-mono">UPSTREAM_API_KEY</code> (any OpenAI-compatible <code className="font-mono">https://.../v1</code> provider), and <code className="font-mono">UPSTREAM_TIMEOUT_MS</code> (<code className="font-mono">5000</code>&ndash;<code className="font-mono">120000</code>).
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
        <div className="flex items-center justify-between border-t border-zinc-200 px-6 py-3.5 dark:border-zinc-800">
          {activeTab === 'connection' ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={isTesting || isSyncingModels}
                  className="rounded-xl border border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                >
                  {isTesting ? 'Testing…' : 'Test Connection'}
                </button>
                {draft.mode !== 'preview' && (
                  <button
                    type="button"
                    onClick={handleSyncModels}
                    disabled={isSyncingModels || isTesting}
                    className="rounded-xl border border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 whitespace-nowrap"
                  >
                    {isSyncingModels ? 'Syncing…' : 'Fetch Models'}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-3.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="appwrite-config-form"
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-emerald-700"
                >
                  Save Connection
                </button>
              </div>
            </>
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
