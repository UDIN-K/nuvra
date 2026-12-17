export type AppwriteNodeRuntime = 'node-22.0' | 'node-20.0' | 'node-18.0';
export type AppwriteExecuteAccess = 'any' | 'users';
export type UpstreamProviderPresetId =
  | 'nvidia-nim'
  | 'openai'
  | 'groq'
  | 'openrouter'
  | 'custom';

export interface UpstreamProviderPreset {
  id: UpstreamProviderPresetId;
  label: string;
  baseUrl: string;
  keyEnvName: 'NVIDIA_API_KEY' | 'UPSTREAM_API_KEY';
  keyPlaceholder: string;
}

export const UPSTREAM_PROVIDER_PRESETS: UpstreamProviderPreset[] = [
  {
    id: 'nvidia-nim',
    label: 'NVIDIA NIM (Default)',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keyEnvName: 'NVIDIA_API_KEY',
    keyPlaceholder: 'nvapi-xxxxxxxxxxxxxxxxxxxx',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keyEnvName: 'UPSTREAM_API_KEY',
    keyPlaceholder: 'sk-xxxxxxxxxxxxxxxxxxxx',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyEnvName: 'UPSTREAM_API_KEY',
    keyPlaceholder: 'gsk_xxxxxxxxxxxxxxxxxxxx',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyEnvName: 'UPSTREAM_API_KEY',
    keyPlaceholder: 'sk-or-v1-xxxxxxxxxxxxxxxx',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    baseUrl: '',
    keyEnvName: 'UPSTREAM_API_KEY',
    keyPlaceholder: 'Optional for local servers (e.g. Ollama)',
  },
];

export const APPWRITE_NODE_RUNTIMES: Array<{
  id: AppwriteNodeRuntime;
  label: string;
}> = [
  { id: 'node-22.0', label: 'Node.js 22 (Recommended)' },
  { id: 'node-20.0', label: 'Node.js 20' },
  { id: 'node-18.0', label: 'Node.js 18' },
];

export interface AppwriteBundleOptions {
  endpoint: string;
  projectId: string;
  functionId: string;
  functionName: string;
  runtime: AppwriteNodeRuntime;
  executeAccess: AppwriteExecuteAccess;
  upstreamPreset: UpstreamProviderPresetId;
  upstreamBaseUrl: string;
  apiKey: string;
  allowedOrigin: string;
  proxySecret: string;
  authApiUrl: string;
  authBridgeSecret: string;
  allowClientApiKey: boolean;
  requireUserApiKey: boolean;
  timeoutMs: number;
  allowLocalUpstream: boolean;
  embedSecretsInBundle: boolean;
}

export interface AppwriteBundleValidationResult {
  valid: boolean;
  errors: Partial<
    Record<
      | 'endpoint'
      | 'projectId'
      | 'functionId'
      | 'functionName'
      | 'upstreamBaseUrl'
      | 'authApiUrl'
      | 'timeoutMs',
      string
    >
  >;
}

const SAFE_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;

export function validateAppwriteBundleOptions(
  opts: AppwriteBundleOptions
): AppwriteBundleValidationResult {
  const errors: AppwriteBundleValidationResult['errors'] = {};

  const endpoint = opts.endpoint.trim();
  if (!endpoint || !/^https?:\/\/.+/i.test(endpoint)) {
    errors.endpoint = 'Valid Appwrite endpoint is required (e.g. https://cloud.appwrite.io/v1).';
  }

  const projectId = opts.projectId.trim();
  if (!projectId) {
    errors.projectId = 'Project ID is required.';
  } else if (!SAFE_ID_RE.test(projectId)) {
    errors.projectId = 'Project ID may only contain letters, numbers, dots, dashes, and underscores.';
  }

  const functionId = opts.functionId.trim();
  if (!functionId) {
    errors.functionId = 'Function ID is required.';
  } else if (!SAFE_ID_RE.test(functionId)) {
    errors.functionId = 'Function ID may only contain letters, numbers, dots, dashes, and underscores.';
  }

  if (!opts.functionName.trim()) {
    errors.functionName = 'Function name is required.';
  }

  const upstreamBaseUrl = opts.upstreamBaseUrl.trim();
  if (upstreamBaseUrl) {
    try {
      const parsed = new URL(upstreamBaseUrl);
      const isHttps = parsed.protocol === 'https:';
      const isHttp = parsed.protocol === 'http:';
      if (!isHttps && !(opts.allowLocalUpstream && isHttp)) {
        errors.upstreamBaseUrl = opts.allowLocalUpstream
          ? 'Upstream URL must use http:// or https://.'
          : 'Upstream URL must use https:// (enable local HTTP toggle for localhost/LAN).';
      }
    } catch {
      errors.upstreamBaseUrl = 'Enter a valid upstream base URL (e.g. https://integrate.api.nvidia.com/v1).';
    }
  } else if (opts.upstreamPreset === 'custom') {
    errors.upstreamBaseUrl = 'Custom upstream base URL is required.';
  }

  const authApiUrl = opts.authApiUrl.trim();
  if (authApiUrl) {
    try {
      const parsed = new URL(authApiUrl);
      const isHttps = parsed.protocol === 'https:';
      const isHttp = parsed.protocol === 'http:';
      if (!isHttps && !(opts.allowLocalUpstream && isHttp)) {
        errors.authApiUrl = opts.allowLocalUpstream
          ? 'Auth API URL must use http:// or https://.'
          : 'Auth API URL must use https://.';
      }
    } catch {
      errors.authApiUrl = 'Enter a valid Auth / cPanel API base URL (e.g. https://api.yourdomain.com).';
    }
  }

  if (
    !Number.isFinite(opts.timeoutMs) ||
    opts.timeoutMs < 5000 ||
    opts.timeoutMs > 600000
  ) {
    errors.timeoutMs = 'Timeout must be between 5000 ms and 600000 ms.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function generateProxySecret(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function clampTimeoutMs(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 90000;
  return Math.min(600000, Math.max(5000, Math.floor(value)));
}

function formatEnvLine(key: string, value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (!clean) return `${key}=`;
  if (/[\s#"']/.test(clean)) {
    return `${key}="${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return `${key}=${clean}`;
}

export function buildAppwriteBundleFiles(
  opts: AppwriteBundleOptions,
  mainJsSource: string,
  packageJsonSource: string
): Record<string, string> {
  const endpoint = opts.endpoint.trim().replace(/\/+$/, '') || 'https://cloud.appwrite.io/v1';
  const projectId = opts.projectId.trim();
  const functionId = opts.functionId.trim() || 'nuvra-ai-proxy';
  const functionName = opts.functionName.trim() || 'Nuvra AI Proxy';
  const preset =
    UPSTREAM_PROVIDER_PRESETS.find((p) => p.id === opts.upstreamPreset) ||
    UPSTREAM_PROVIDER_PRESETS[0];
  const upstreamBaseUrl = (
    opts.upstreamBaseUrl.trim() || preset.baseUrl
  ).replace(/\/+$/, '');
  const allowedOrigin = opts.allowedOrigin.trim() || '*';
  const timeoutMs = clampTimeoutMs(opts.timeoutMs);
  const timeoutSeconds = Math.max(15, Math.min(900, Math.ceil(timeoutMs / 1000) + 5));
  const apiKey = opts.apiKey.trim();
  const proxySecret = opts.proxySecret.trim();
  const authApiUrl = opts.authApiUrl.trim().replace(/\/+$/, '');
  const authBridgeSecret = opts.authBridgeSecret.trim();
  const isDefaultNvidia =
    upstreamBaseUrl === 'https://integrate.api.nvidia.com/v1';
  const apiKeyVarName = isDefaultNvidia ? 'NVIDIA_API_KEY' : 'UPSTREAM_API_KEY';

  let customizedPackageJson = packageJsonSource;
  try {
    const pkg = JSON.parse(packageJsonSource) as Record<string, unknown>;
    pkg.name = functionId.toLowerCase().replace(/[^a-z0-9._-]/g, '-') || 'nuvra-appwrite-proxy';
    pkg.description = `${functionName} — Nuvra Studio Appwrite Function proxy`;
    customizedPackageJson = `${JSON.stringify(pkg, null, 2)}\n`;
  } catch {
    // Keep original package.json if parsing fails
  }

  const runtimeConfig: Record<string, string> = {
    ALLOWED_ORIGIN: allowedOrigin,
    UPSTREAM_TIMEOUT_MS: String(timeoutMs),
  };

  if (!isDefaultNvidia && upstreamBaseUrl) {
    runtimeConfig.UPSTREAM_BASE_URL = upstreamBaseUrl;
  }
  if (authApiUrl) {
    runtimeConfig.AUTH_API_URL = authApiUrl;
  }
  runtimeConfig.ALLOW_CLIENT_API_KEY = opts.allowClientApiKey ? 'true' : 'false';
  if (opts.requireUserApiKey) {
    runtimeConfig.REQUIRE_USER_API_KEY = 'true';
  }
  if (opts.allowLocalUpstream) {
    runtimeConfig.ALLOW_LOCAL_UPSTREAM = 'true';
  }
  if (opts.embedSecretsInBundle) {
    if (apiKey) {
      runtimeConfig[apiKeyVarName] = apiKey;
    }
    if (proxySecret) {
      runtimeConfig.PROXY_SECRET = proxySecret;
    }
    if (authBridgeSecret) {
      runtimeConfig.AUTH_BRIDGE_SECRET = authBridgeSecret;
    }
  }

  const appwriteConfig = {
    projectId,
    projectName: 'Nuvra Studio',
    endpoint,
    functions: [
      {
        $id: functionId,
        name: functionName,
        runtime: opts.runtime,
        execute: [opts.executeAccess],
        events: [],
        schedule: '',
        timeout: timeoutSeconds,
        enabled: true,
        logging: true,
        entrypoint: 'src/main.js',
        commands: '',
        scopes: [],
        path: '.',
      },
    ],
  };

  const envExampleLines = [
    formatEnvLine(apiKeyVarName, ''),
    formatEnvLine('ALLOWED_ORIGIN', allowedOrigin),
    formatEnvLine('PROXY_SECRET', ''),
    formatEnvLine('AUTH_API_URL', authApiUrl),
    formatEnvLine('AUTH_BRIDGE_SECRET', ''),
    formatEnvLine('ALLOW_CLIENT_API_KEY', opts.allowClientApiKey ? 'true' : 'false'),
    formatEnvLine('REQUIRE_USER_API_KEY', opts.requireUserApiKey ? 'true' : ''),
    formatEnvLine('UPSTREAM_BASE_URL', isDefaultNvidia ? '' : upstreamBaseUrl),
    formatEnvLine('UPSTREAM_TIMEOUT_MS', String(timeoutMs)),
    formatEnvLine('ALLOW_LOCAL_UPSTREAM', opts.allowLocalUpstream ? 'true' : ''),
  ];

  const envLines = [
    formatEnvLine(apiKeyVarName, opts.embedSecretsInBundle ? apiKey : ''),
    formatEnvLine('ALLOWED_ORIGIN', allowedOrigin),
    formatEnvLine('PROXY_SECRET', opts.embedSecretsInBundle ? proxySecret : ''),
    formatEnvLine('AUTH_API_URL', authApiUrl),
    formatEnvLine('AUTH_BRIDGE_SECRET', opts.embedSecretsInBundle ? authBridgeSecret : ''),
    formatEnvLine('ALLOW_CLIENT_API_KEY', opts.allowClientApiKey ? 'true' : 'false'),
    formatEnvLine('REQUIRE_USER_API_KEY', opts.requireUserApiKey ? 'true' : ''),
    formatEnvLine('UPSTREAM_BASE_URL', isDefaultNvidia ? '' : upstreamBaseUrl),
    formatEnvLine('UPSTREAM_TIMEOUT_MS', String(timeoutMs)),
    formatEnvLine('ALLOW_LOCAL_UPSTREAM', opts.allowLocalUpstream ? 'true' : ''),
  ];

  const gitignoreLines = [
    'node_modules/',
    '.env',
    '.env.local',
    ...(opts.embedSecretsInBundle ? ['src/runtime-config.json'] : []),
  ];

  const deployGuide = `# ${functionName} — Appwrite Deployment Guide

Pre-configured for Project \`${projectId}\` and Function \`${functionId}\` (\`${opts.runtime}\`).

## Included Files
- \`src/main.js\` — Zero-dependency Node.js AI proxy for Nuvra Studio
- \`src/runtime-config.json\` — Pre-filled runtime defaults (\`process.env\` always overrides)
- \`package.json\` — ESM module manifest (zero npm dependencies required)
- \`appwrite.config.json\` — Pre-configured Appwrite CLI manifest
- \`.env\` / \`.env.example\` — Environment variable reference

## Option 1: Deploy via Appwrite CLI (Recommended)
1. Extract this ZIP archive and open a terminal inside the folder.
2. Login once if needed:
   \`\`\`bash
   npx appwrite-cli login
   \`\`\`
3. Push & deploy the pre-configured function:
   \`\`\`bash
   npx appwrite-cli push functions
   \`\`\`
${
  opts.embedSecretsInBundle && (apiKey || proxySecret)
    ? '4. Your secrets were included in `src/runtime-config.json` (and `.env`). Do not commit those files to a public repository.\n'
    : `4. In Appwrite Console -> Functions -> **${functionName}** -> **Settings -> Variables**, add:\n   - \`${apiKeyVarName}\`\n${proxySecret ? '   - `PROXY_SECRET`\n' : ''}`
}
## Option 2: Manual Console Upload (.tar.gz)
Appwrite Console manual upload expects a \`.tar.gz\` archive with \`package.json\` and \`src/\` at the root:
\`\`\`bash
tar -czf ${functionId}.tar.gz package.json src
\`\`\`
Upload \`${functionId}.tar.gz\` under **Functions -> ${functionName} -> Create deployment**, with entrypoint \`src/main.js\`.

## Connect Back to Nuvra Studio
1. Copy the Function **Domain URL** (e.g. \`https://<id>.appwrite.global\`) from Appwrite Console -> Domains.
2. Open **Appwrite Connection** in Nuvra Studio, paste the URL (or use Execution API with Project ID \`${projectId}\` & Function ID \`${functionId}\`), click **Test Connection**, then **Fetch Models**.
`;

  return {
    'src/main.js': mainJsSource,
    'src/runtime-config.json': `${JSON.stringify(runtimeConfig, null, 2)}\n`,
    'package.json': customizedPackageJson,
    'appwrite.config.json': `${JSON.stringify(appwriteConfig, null, 2)}\n`,
    '.env': `${envLines.join('\n')}\n`,
    '.env.example': `${envExampleLines.join('\n')}\n`,
    '.gitignore': `${gitignoreLines.join('\n')}\n`,
    'DEPLOY.md': deployGuide,
  };
}

export async function createAppwriteBundleZip(
  opts: AppwriteBundleOptions,
  mainJsSource: string,
  packageJsonSource: string
): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const files = buildAppwriteBundleFiles(opts, mainJsSource, packageJsonSource);

  for (const [filePath, content] of Object.entries(files)) {
    zip.file(filePath, content);
  }

  return zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}
