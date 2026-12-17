import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  buildAppwriteBundleFiles,
  createAppwriteBundleZip,
  generateProxySecret,
  validateAppwriteBundleOptions,
  type AppwriteBundleOptions,
} from './appwriteBundle';

const MAIN_JS_FIXTURE = readFileSync(
  new URL('../../backend/appwrite-function/src/main.js', import.meta.url),
  'utf8'
);
const PACKAGE_JSON_FIXTURE = readFileSync(
  new URL('../../backend/appwrite-function/package.json', import.meta.url),
  'utf8'
);

const BASE_OPTS: AppwriteBundleOptions = {
  endpoint: 'https://cloud.appwrite.io/v1',
  projectId: 'proj-nuvra-123',
  functionId: 'nuvra-proxy',
  functionName: 'Nuvra Proxy',
  runtime: 'node-22.0',
  executeAccess: 'any',
  upstreamPreset: 'nvidia-nim',
  upstreamBaseUrl: 'https://integrate.api.nvidia.com/v1',
  apiKey: 'nvapi-test-secret-1234',
  allowedOrigin: 'https://nuvra.example.com',
  proxySecret: 'proxy-token-5678',
  authApiUrl: 'https://api.example.com',
  authBridgeSecret: 'bridge-secret-999',
  allowClientApiKey: false,
  requireUserApiKey: true,
  timeoutMs: 55000,
  allowLocalUpstream: false,
  embedSecretsInBundle: true,
};

test('validateAppwriteBundleOptions validates required IDs and URLs', () => {
  assert.equal(validateAppwriteBundleOptions(BASE_OPTS).valid, true);
  assert.equal(
    validateAppwriteBundleOptions({ ...BASE_OPTS, timeoutMs: 300000 }).valid,
    true
  );

  const overMax = validateAppwriteBundleOptions({
    ...BASE_OPTS,
    timeoutMs: 700000,
  });
  assert.equal(overMax.valid, false);
  assert.ok(overMax.errors.timeoutMs);

  const invalid = validateAppwriteBundleOptions({
    ...BASE_OPTS,
    projectId: '',
    functionId: 'bad id with spaces',
    endpoint: 'ftp://invalid',
    authApiUrl: 'http://insecure.example.com',
    timeoutMs: 1000,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.projectId);
  assert.ok(invalid.errors.functionId);
  assert.ok(invalid.errors.endpoint);
  assert.ok(invalid.errors.authApiUrl);
  assert.ok(invalid.errors.timeoutMs);
});

test('buildAppwriteBundleFiles builds pre-configured appwrite.config.json and runtime-config.json', () => {
  const files = buildAppwriteBundleFiles(
    BASE_OPTS,
    MAIN_JS_FIXTURE,
    PACKAGE_JSON_FIXTURE
  );

  assert.ok(files['src/main.js'].includes('loadOptionalRuntimeConfig'));
  assert.ok(files['DEPLOY.md'].includes('proj-nuvra-123'));

  const appwriteCfg = JSON.parse(files['appwrite.config.json']);
  assert.equal(appwriteCfg.projectId, 'proj-nuvra-123');
  assert.equal(appwriteCfg.endpoint, 'https://cloud.appwrite.io/v1');
  assert.equal(appwriteCfg.functions[0].$id, 'nuvra-proxy');
  assert.equal(appwriteCfg.functions[0].runtime, 'node-22.0');
  assert.deepEqual(appwriteCfg.functions[0].execute, ['any']);

  const runtimeCfg = JSON.parse(files['src/runtime-config.json']);
  assert.equal(runtimeCfg.ALLOWED_ORIGIN, 'https://nuvra.example.com');
  assert.equal(runtimeCfg.NVIDIA_API_KEY, 'nvapi-test-secret-1234');
  assert.equal(runtimeCfg.PROXY_SECRET, 'proxy-token-5678');
  assert.equal(runtimeCfg.AUTH_API_URL, 'https://api.example.com');
  assert.equal(runtimeCfg.AUTH_BRIDGE_SECRET, 'bridge-secret-999');
  assert.equal(runtimeCfg.ALLOW_CLIENT_API_KEY, 'false');
  assert.equal(runtimeCfg.REQUIRE_USER_API_KEY, 'true');
  assert.equal(runtimeCfg.UPSTREAM_BASE_URL, undefined);
  assert.ok(files['.gitignore'].includes('src/runtime-config.json'));

  const enabledFiles = buildAppwriteBundleFiles(
    { ...BASE_OPTS, allowClientApiKey: true },
    MAIN_JS_FIXTURE,
    PACKAGE_JSON_FIXTURE
  );
  const enabledRuntimeCfg = JSON.parse(enabledFiles['src/runtime-config.json']);
  assert.equal(enabledRuntimeCfg.ALLOW_CLIENT_API_KEY, 'true');
});

test('buildAppwriteBundleFiles omits secrets when embedSecretsInBundle is false', () => {
  const files = buildAppwriteBundleFiles(
    {
      ...BASE_OPTS,
      upstreamPreset: 'groq',
      upstreamBaseUrl: 'https://api.groq.com/openai/v1',
      embedSecretsInBundle: false,
    },
    MAIN_JS_FIXTURE,
    PACKAGE_JSON_FIXTURE
  );

  const runtimeCfg = JSON.parse(files['src/runtime-config.json']);
  assert.equal(runtimeCfg.UPSTREAM_BASE_URL, 'https://api.groq.com/openai/v1');
  assert.equal(runtimeCfg.NVIDIA_API_KEY, undefined);
  assert.equal(runtimeCfg.UPSTREAM_API_KEY, undefined);
  assert.equal(runtimeCfg.PROXY_SECRET, undefined);
  assert.ok(!files['.gitignore'].includes('src/runtime-config.json'));
});

test('createAppwriteBundleZip generates a valid non-empty zip blob and generateProxySecret produces 48 hex chars', async () => {
  const secret = generateProxySecret(24);
  assert.match(secret, /^[0-9a-f]{48}$/);

  const blob = await createAppwriteBundleZip(
    BASE_OPTS,
    MAIN_JS_FIXTURE,
    PACKAGE_JSON_FIXTURE
  );
  assert.ok(blob.size > 1000);
});
