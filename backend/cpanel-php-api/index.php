<?php
declare(strict_types=1);

/**
 * Nuvra Studio — cPanel PHP 8+ & MySQL REST API
 * Zero-dependency (PDO only) backend for shared hosting without SSH.
 */

$configPath = __DIR__ . '/config.php';
if (!is_file($configPath)) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Backend not configured: copy config.example.php to config.php.']);
    exit;
}

/** @var array<string, mixed> $config */
$config = require $configPath;

// -----------------------------------------------------------------------------
// CORS Enforcement (Explicit Origin Allowlist, Never '*' on Auth Endpoints)
// -----------------------------------------------------------------------------
$rawOrigin = trim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''));
$normalizedOrigin = strtolower(rtrim($rawOrigin, '/'));
$rawAllowed = $config['allowed_origins'] ?? [];
if (is_string($rawAllowed)) {
    $rawAllowed = explode(',', $rawAllowed);
}
$allowedOrigins = [];
if (is_array($rawAllowed)) {
    foreach ($rawAllowed as $entry) {
        if (!is_string($entry)) {
            continue;
        }
        $clean = strtolower(rtrim(trim($entry), '/'));
        if ($clean !== '' && $clean !== '*') {
            $allowedOrigins[] = $clean;
        }
    }
}

if (
    $normalizedOrigin !== ''
    && !preg_match('/[\r\n]/', $rawOrigin)
    && in_array($normalizedOrigin, $allowedOrigins, true)
) {
    header("Access-Control-Allow-Origin: {$rawOrigin}");
    header('Vary: Origin');
}
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, Accept, X-Bridge-Secret');
header('X-Content-Type-Options: nosniff');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    header('Access-Control-Max-Age: 600');
    http_response_code(204);
    exit;
}

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------
function sendJson(int $status, array $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonInput(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        sendJson(400, ['error' => 'Invalid JSON request body.']);
    }
    return $decoded;
}

function getBearerToken(): ?string
{
    $auth = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? '';
    if ($auth === '' && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        foreach ($headers as $k => $v) {
            if (strcasecmp((string) $k, 'Authorization') === 0) {
                $auth = (string) $v;
                break;
            }
        }
    }
    if (preg_match('/Bearer\s+([A-Za-z0-9_\-\.]+)/i', $auth, $matches)) {
        return $matches[1];
    }
    return null;
}

function nowMs(): int
{
    return (int) floor(microtime(true) * 1000);
}

function pickAvatarColor(string $seed): string
{
    $palette = ['#059669', '#2563EB', '#7C3AED', '#D97706', '#DC2626', '#0D9488'];
    $sum = crc32(strtolower($seed));
    return $palette[abs($sum) % count($palette)];
}

function sanitizeUserRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'email' => (string) $row['email'],
        'role' => (string) ($row['role'] ?? 'user'),
        'avatarColor' => (string) ($row['avatar_color'] ?? '#059669'),
        'createdAt' => (int) $row['created_at'],
    ];
}

function maskApiKeyHint(string $rawKey): string
{
    $clean = trim($rawKey);
    $len = strlen($clean);
    if ($len <= 8) {
        return str_repeat('*', max(4, $len));
    }
    $prefix = str_starts_with($clean, 'nvapi-') ? 'nvapi-' : substr($clean, 0, 4);
    $tail = substr($clean, -4);
    return $prefix . '••••' . $tail;
}

function getApiKeyEncryptionKey(array $config): string
{
    $configured = trim((string) ($config['api_key_encryption_secret'] ?? ''));
    if ($configured === '' || str_starts_with($configured, 'CHANGE_ME')) {
        $configured = (string) ($config['db_name'] ?? '') . '|'
            . (string) ($config['db_user'] ?? '') . '|'
            . (string) ($config['db_pass'] ?? '');
    }
    return hash('sha256', $configured, true);
}

function encryptUserApiKey(string $plaintext, array $config): string
{
    if (!function_exists('openssl_encrypt')) {
        sendJson(500, ['error' => 'Server PHP OpenSSL extension is required for API key storage.']);
    }
    $key = getApiKeyEncryptionKey($config);
    $iv = random_bytes(12);
    $tag = '';
    $cipher = openssl_encrypt($plaintext, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
    if ($cipher === false || $tag === '') {
        sendJson(500, ['error' => 'Could not encrypt API key.']);
    }
    return base64_encode($iv . $tag . $cipher);
}

function decryptUserApiKey(string $encoded, array $config): ?string
{
    if (!function_exists('openssl_decrypt')) {
        return null;
    }
    $raw = base64_decode($encoded, true);
    if ($raw === false || strlen($raw) < 29) {
        return null;
    }
    $iv = substr($raw, 0, 12);
    $tag = substr($raw, 12, 16);
    $cipher = substr($raw, 28);
    $key = getApiKeyEncryptionKey($config);
    $plain = openssl_decrypt($cipher, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
    return $plain === false ? null : $plain;
}

function sanitizeApiKeyRow(array $row): array
{
    return [
        'id' => (string) $row['id'],
        'label' => (string) $row['label'],
        'provider' => (string) ($row['provider'] ?? 'nvidia'),
        'keyHint' => (string) $row['key_hint'],
        'isActive' => ((int) $row['is_active']) === 1,
        'priority' => (int) $row['priority'],
        'lastUsedAt' => $row['last_used_at'] !== null ? (int) $row['last_used_at'] : null,
        'createdAt' => (int) $row['created_at'],
    ];
}

function getPdo(array $config): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = (string) ($config['db_host'] ?? 'localhost');
    $db = (string) ($config['db_name'] ?? '');
    $user = (string) ($config['db_user'] ?? '');
    $pass = (string) ($config['db_pass'] ?? '');
    $charset = (string) ($config['db_charset'] ?? 'utf8mb4');

    $dsn = "mysql:host={$host};dbname={$db};charset={$charset}";
    try {
        $pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    } catch (Throwable $e) {
        sendJson(500, ['error' => 'Database connection failed. Check config.php.']);
    }
    return $pdo;
}

function requireAuthenticatedUser(PDO $pdo): array
{
    $rawToken = getBearerToken();
    if ($rawToken === null) {
        sendJson(401, ['error' => 'Authentication required.']);
    }

    $tokenHash = hash('sha256', $rawToken);
    $stmt = $pdo->prepare(
        'SELECT u.id, u.name, u.email, u.role, u.avatar_color, u.created_at, s.expires_at
         FROM user_sessions s
         INNER JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?
         LIMIT 1'
    );
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();

    if (!$row) {
        sendJson(401, ['error' => 'Invalid or expired session token.']);
    }

    if ((int) $row['expires_at'] < nowMs()) {
        $del = $pdo->prepare('DELETE FROM user_sessions WHERE token_hash = ?');
        $del->execute([$tokenHash]);
        sendJson(401, ['error' => 'Session expired. Please sign in again.']);
    }

    return [
        'tokenHash' => $tokenHash,
        'user' => sanitizeUserRow($row),
    ];
}

function resolveUploadDir(array $config): string
{
    $configured = trim((string) ($config['upload_dir'] ?? ''));
    $base = $configured !== '' ? $configured : (__DIR__ . '/uploads');
    if (!is_dir($base)) {
        // 0755: Apache must be able to traverse the directory (0750 breaks
        // /uploads route lookups with core:crit permission errors).
        mkdir($base, 0755, true);
    }
    $real = realpath($base);
    if ($real === false) {
        sendJson(500, ['error' => 'Upload directory is unavailable.']);
    }
    return $real;
}

function formatBytesLabel(int $bytes): string
{
    if ($bytes < 1024) {
        return $bytes . ' B';
    }
    if ($bytes < 1048576) {
        return round($bytes / 1024, 1) . ' KB';
    }
    if ($bytes < 1073741824) {
        $mb = $bytes / 1048576;
        return ($mb >= 100 ? (string) round($mb) : (string) round($mb, 1)) . ' MB';
    }
    return round($bytes / 1073741824, 2) . ' GB';
}

function parseIniBytes(string $raw): int
{
    $trimmed = trim($raw);
    if ($trimmed === '' || $trimmed === '-1') {
        return 0;
    }
    $unit = strtolower(substr($trimmed, -1));
    $value = (float) $trimmed;
    return match ($unit) {
        'g' => (int) round($value * 1073741824),
        'm' => (int) round($value * 1048576),
        'k' => (int) round($value * 1024),
        default => (int) round($value),
    };
}

function resolveConfiguredUploadMaxBytes(array $config): int
{
    $raw = (int) ($config['upload_max_bytes'] ?? 104857600);
    return max(1024, min(524288000, $raw));
}

function resolveEffectiveUploadMaxBytes(array $config): int
{
    $limit = resolveConfiguredUploadMaxBytes($config);
    $iniUpload = parseIniBytes((string) (ini_get('upload_max_filesize') ?: ''));
    $iniPost = parseIniBytes((string) (ini_get('post_max_size') ?: ''));
    if ($iniUpload > 0) {
        $limit = min($limit, $iniUpload);
    }
    if ($iniPost > 0) {
        $limit = min($limit, $iniPost);
    }
    return $limit;
}

// -----------------------------------------------------------------------------
// Route Resolution
// -----------------------------------------------------------------------------
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$scriptDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '')), '/');

if ($scriptDir !== '' && $scriptDir !== '/' && str_starts_with($requestPath, $scriptDir)) {
    $requestPath = substr($requestPath, strlen($scriptDir));
}
$route = '/' . ltrim($requestPath, '/');
// Apache's DirectoryIndex redirects /collection -> /collection/ for real
// directories (the uploads/ dir matches the API route). Normalize the trailing
// slash so /uploads/ and /uploads resolve to the same route.
if (strlen($route) > 1 && str_ends_with($route, '/')) {
    $route = rtrim($route, '/');
}
// Normalize optional /api prefix if mounted at domain root
if ($route === '/api') {
    $route = '/';
} elseif (str_starts_with($route, '/api/')) {
    $route = substr($route, 4);
}

// -----------------------------------------------------------------------------
// Routes
// -----------------------------------------------------------------------------
if ($method === 'GET' && ($route === '/health' || $route === '/')) {
    $pdo = getPdo($config);
    $pdo->query('SELECT 1');
    sendJson(200, [
        'ok' => true,
        'service' => 'nuvra-cpanel-php-api',
        'uploadMaxBytes' => resolveEffectiveUploadMaxBytes($config),
    ]);
}

if ($method === 'POST' && $route === '/auth/register') {
    $body = readJsonInput();
    $name = trim((string) ($body['name'] ?? ''));
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
        sendJson(422, ['error' => 'Name must be between 2 and 120 characters.']);
    }
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 191) {
        sendJson(422, ['error' => 'Enter a valid email address.']);
    }
    if (strlen($password) < 8) {
        sendJson(422, ['error' => 'Password must be at least 8 characters.']);
    }

    $pdo = getPdo($config);
    $dupStmt = $pdo->prepare('SELECT id FROM users WHERE email = ? LIMIT 1');
    $dupStmt->execute([$email]);
    if ($dupStmt->fetch()) {
        sendJson(409, ['error' => 'An account with this email already exists.']);
    }

    $userId = 'usr_' . bin2hex(random_bytes(8));
    $avatarColor = pickAvatarColor($email);
    $createdAt = nowMs();
    $passwordHash = password_hash($password, PASSWORD_BCRYPT);

    $insUser = $pdo->prepare(
        'INSERT INTO users (id, name, email, password_hash, role, avatar_color, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    $insUser->execute([$userId, $name, $email, $passwordHash, 'user', $avatarColor, $createdAt]);

    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $ttlMs = ((int) ($config['session_ttl_seconds'] ?? 2592000)) * 1000;
    $expiresAt = $createdAt + $ttlMs;

    $insSess = $pdo->prepare(
        'INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    );
    $insSess->execute([$tokenHash, $userId, $expiresAt, $createdAt]);

    sendJson(201, [
        'token' => $rawToken,
        'user' => [
            'id' => $userId,
            'name' => $name,
            'email' => $email,
            'role' => 'user',
            'avatarColor' => $avatarColor,
            'createdAt' => $createdAt,
        ],
    ]);
}

if ($method === 'POST' && $route === '/auth/login') {
    $body = readJsonInput();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
        sendJson(422, ['error' => 'Valid email and password are required.']);
    }

    $pdo = getPdo($config);
    $stmt = $pdo->prepare(
        'SELECT id, name, email, password_hash, role, avatar_color, created_at
         FROM users WHERE email = ? LIMIT 1'
    );
    $stmt->execute([$email]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($password, (string) $row['password_hash'])) {
        sendJson(401, ['error' => 'Incorrect email or password.']);
    }

    $rawToken = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $rawToken);
    $now = nowMs();
    $ttlMs = ((int) ($config['session_ttl_seconds'] ?? 2592000)) * 1000;
    $expiresAt = $now + $ttlMs;

    $insSess = $pdo->prepare(
        'INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
    );
    $insSess->execute([$tokenHash, $row['id'], $expiresAt, $now]);

    sendJson(200, [
        'token' => $rawToken,
        'user' => sanitizeUserRow($row),
    ]);
}

if ($method === 'POST' && $route === '/auth/logout') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $del = $pdo->prepare('DELETE FROM user_sessions WHERE token_hash = ?');
    $del->execute([$auth['tokenHash']]);
    sendJson(200, ['ok' => true]);
}

if ($method === 'GET' && $route === '/auth/me') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    sendJson(200, ['user' => $auth['user']]);
}

if ($method === 'PUT' && $route === '/auth/profile') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $body = readJsonInput();

    $name = trim((string) ($body['name'] ?? ''));
    $avatarColor = trim((string) ($body['avatarColor'] ?? $auth['user']['avatarColor']));

    if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
        sendJson(422, ['error' => 'Display name must be between 2 and 120 characters.']);
    }
    if (!preg_match('/^#[0-9A-Fa-f]{6}$/', $avatarColor)) {
        $avatarColor = $auth['user']['avatarColor'];
    }

    $upd = $pdo->prepare('UPDATE users SET name = ?, avatar_color = ? WHERE id = ?');
    $upd->execute([$name, $avatarColor, $auth['user']['id']]);

    $updated = $auth['user'];
    $updated['name'] = $name;
    $updated['avatarColor'] = $avatarColor;
    sendJson(200, ['user' => $updated]);
}

if ($method === 'PUT' && $route === '/auth/password') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $body = readJsonInput();

    $current = (string) ($body['currentPassword'] ?? '');
    $newPw = (string) ($body['newPassword'] ?? '');

    if ($current === '' || strlen($newPw) < 8) {
        sendJson(422, ['error' => 'Provide current password and a new password (min. 8 characters).']);
    }

    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$auth['user']['id']]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($current, (string) $row['password_hash'])) {
        sendJson(401, ['error' => 'Current password is incorrect.']);
    }

    $newHash = password_hash($newPw, PASSWORD_BCRYPT);
    $upd = $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    $upd->execute([$newHash, $auth['user']['id']]);
    sendJson(200, ['ok' => true]);
}

// -----------------------------------------------------------------------------
// Per-User NVIDIA / Upstream API Key Vault (Multi-Key Pool)
// -----------------------------------------------------------------------------
if ($method === 'GET' && $route === '/auth/api-keys/resolve') {
    $expectedBridge = trim((string) ($config['bridge_secret'] ?? ''));
    if ($expectedBridge !== '') {
        $suppliedBridge = trim((string) ($_SERVER['HTTP_X_BRIDGE_SECRET'] ?? ''));
        if ($suppliedBridge === '' || !hash_equals($expectedBridge, $suppliedBridge)) {
            sendJson(401, ['error' => 'Unauthorized bridge request.']);
        }
    }

    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $stmt = $pdo->prepare(
        'SELECT id, label, provider, key_ciphertext, priority, last_used_at, created_at
         FROM user_api_keys
         WHERE user_id = ? AND is_active = 1
         ORDER BY priority ASC, COALESCE(last_used_at, 0) ASC, created_at ASC
         LIMIT 25'
    );
    $stmt->execute([$auth['user']['id']]);
    $rows = $stmt->fetchAll();

    $resolved = [];
    foreach ($rows as $row) {
        $plain = decryptUserApiKey((string) $row['key_ciphertext'], $config);
        if ($plain !== null && trim($plain) !== '') {
            $resolved[] = [
                'id' => (string) $row['id'],
                'label' => (string) $row['label'],
                'provider' => (string) ($row['provider'] ?? 'nvidia'),
                'apiKey' => trim($plain),
            ];
        }
    }

    if (count($resolved) > 0) {
        $touch = $pdo->prepare('UPDATE user_api_keys SET last_used_at = ? WHERE id = ? AND user_id = ?');
        $touch->execute([nowMs(), $resolved[0]['id'], $auth['user']['id']]);
    }

    sendJson(200, [
        'userId' => $auth['user']['id'],
        'keys' => $resolved,
    ]);
}

if ($method === 'GET' && $route === '/auth/api-keys') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $stmt = $pdo->prepare(
        'SELECT id, label, provider, key_hint, is_active, priority, last_used_at, created_at
         FROM user_api_keys
         WHERE user_id = ?
         ORDER BY priority ASC, created_at ASC
         LIMIT 100'
    );
    $stmt->execute([$auth['user']['id']]);
    $rows = $stmt->fetchAll();
    sendJson(200, [
        'keys' => array_map('sanitizeApiKeyRow', $rows),
    ]);
}

if ($method === 'POST' && $route === '/auth/api-keys') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $body = readJsonInput();

    $entries = [];
    if (isset($body['keys']) && is_array($body['keys'])) {
        $entries = $body['keys'];
    } elseif (isset($body['apiKey'])) {
        $entries = [[
            'label' => $body['label'] ?? 'NVIDIA Key',
            'apiKey' => $body['apiKey'],
            'provider' => $body['provider'] ?? 'nvidia',
        ]];
    }

    if (count($entries) === 0 || count($entries) > 50) {
        sendJson(422, ['error' => 'Provide between 1 and 50 API keys per request.']);
    }

    $maxPriorityStmt = $pdo->prepare('SELECT COALESCE(MAX(priority), -1) AS max_p FROM user_api_keys WHERE user_id = ?');
    $maxPriorityStmt->execute([$auth['user']['id']]);
    $nextPriority = ((int) ($maxPriorityStmt->fetch()['max_p'] ?? -1)) + 1;

    $ins = $pdo->prepare(
        'INSERT INTO user_api_keys (id, user_id, label, provider, key_ciphertext, key_hint, is_active, priority, last_used_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)'
    );

    $created = [];
    $now = nowMs();
    foreach ($entries as $idx => $entry) {
        if (!is_array($entry)) {
            continue;
        }
        $rawKey = trim((string) ($entry['apiKey'] ?? ''));
        if (strlen($rawKey) < 8 || strlen($rawKey) > 512 || preg_match('/\s/', $rawKey)) {
            sendJson(422, ['error' => 'Each API key must be 8–512 characters with no whitespace.']);
        }
        $label = trim((string) ($entry['label'] ?? ''));
        if ($label === '') {
            $label = 'NVIDIA Key #' . ($nextPriority + 1);
        }
        $label = mb_substr($label, 0, 120);
        $provider = (($entry['provider'] ?? 'nvidia') === 'openai-compatible')
            ? 'openai-compatible'
            : 'nvidia';

        $keyId = 'key_' . bin2hex(random_bytes(8));
        $hint = maskApiKeyHint($rawKey);
        $ciphertext = encryptUserApiKey($rawKey, $config);
        $priority = $nextPriority;
        $nextPriority += 1;

        $ins->execute([
            $keyId,
            $auth['user']['id'],
            $label,
            $provider,
            $ciphertext,
            $hint,
            1,
            $priority,
            $now + $idx,
        ]);

        $created[] = [
            'id' => $keyId,
            'label' => $label,
            'provider' => $provider,
            'keyHint' => $hint,
            'isActive' => true,
            'priority' => $priority,
            'lastUsedAt' => null,
            'createdAt' => $now + $idx,
        ];
    }

    sendJson(201, ['keys' => $created]);
}

if (preg_match('#^/auth/api-keys/(key_[a-f0-9]+)$#', $route, $km)) {
    $keyId = $km[1];
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);

    $existingStmt = $pdo->prepare(
        'SELECT id, label, provider, key_hint, is_active, priority, last_used_at, created_at
         FROM user_api_keys
         WHERE id = ? AND user_id = ?
         LIMIT 1'
    );
    $existingStmt->execute([$keyId, $auth['user']['id']]);
    $row = $existingStmt->fetch();

    if (!$row) {
        sendJson(404, ['error' => 'API key not found.']);
    }

    if ($method === 'DELETE') {
        $del = $pdo->prepare('DELETE FROM user_api_keys WHERE id = ? AND user_id = ?');
        $del->execute([$keyId, $auth['user']['id']]);
        sendJson(200, ['ok' => true]);
    }

    if ($method === 'PUT') {
        $body = readJsonInput();
        $label = isset($body['label']) ? mb_substr(trim((string) $body['label']), 0, 120) : (string) $row['label'];
        if ($label === '') {
            $label = (string) $row['label'];
        }
        $isActive = array_key_exists('isActive', $body)
            ? ((bool) $body['isActive'] ? 1 : 0)
            : (int) $row['is_active'];
        $priority = isset($body['priority']) ? (int) $body['priority'] : (int) $row['priority'];

        if (!empty($body['makePrimary'])) {
            $shift = $pdo->prepare('UPDATE user_api_keys SET priority = priority + 1 WHERE user_id = ? AND id <> ?');
            $shift->execute([$auth['user']['id'], $keyId]);
            $priority = 0;
        }

        $upd = $pdo->prepare(
            'UPDATE user_api_keys SET label = ?, is_active = ?, priority = ? WHERE id = ? AND user_id = ?'
        );
        $upd->execute([$label, $isActive, $priority, $keyId, $auth['user']['id']]);

        $row['label'] = $label;
        $row['is_active'] = $isActive;
        $row['priority'] = $priority;
        sendJson(200, ['key' => sanitizeApiKeyRow($row)]);
    }
}

if ($method === 'GET' && $route === '/sync/state') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);

    $stmt = $pdo->prepare('SELECT payload, updated_at FROM workspace_states WHERE user_id = ? LIMIT 1');
    $stmt->execute([$auth['user']['id']]);
    $row = $stmt->fetch();

    if (!$row) {
        sendJson(404, ['error' => 'No saved workspace state yet.']);
    }

    $decoded = json_decode((string) $row['payload'], true);
    if (!is_array($decoded)) {
        sendJson(500, ['error' => 'Stored workspace state is invalid JSON.']);
    }
    $decoded['updatedAt'] = (int) $row['updated_at'];
    sendJson(200, $decoded);
}

if ($method === 'PUT' && $route === '/sync/state') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);
    $body = readJsonInput();

    if (!isset($body['conversations']) || !is_array($body['conversations'])) {
        sendJson(422, ['error' => 'Payload must include conversations array.']);
    }

    $snapshot = [
        'conversations' => $body['conversations'],
        'customPrompts' => is_array($body['customPrompts'] ?? null) ? $body['customPrompts'] : [],
        'customSkills' => is_array($body['customSkills'] ?? null) ? $body['customSkills'] : [],
        'installedSkillIds' => is_array($body['installedSkillIds'] ?? null) ? $body['installedSkillIds'] : [],
    ];
    $encoded = json_encode($snapshot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($encoded === false) {
        sendJson(422, ['error' => 'Could not encode workspace snapshot.']);
    }

    $updatedAt = nowMs();
    $upsert = $pdo->prepare(
        'INSERT INTO workspace_states (user_id, payload, updated_at)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE payload = VALUES(payload), updated_at = VALUES(updated_at)'
    );
    $upsert->execute([$auth['user']['id'], $encoded, $updatedAt]);
    sendJson(200, ['ok' => true, 'updatedAt' => $updatedAt]);
}

// -----------------------------------------------------------------------------
// User File Uploads (Stored on cPanel Unlimited Disk, Owned by User)
// -----------------------------------------------------------------------------
if ($method === 'GET' && $route === '/uploads') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);

    $stmt = $pdo->prepare(
        'SELECT id, original_name, mime_type, size_bytes, created_at
         FROM user_uploads
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 100'
    );
    $stmt->execute([$auth['user']['id']]);
    $items = $stmt->fetchAll();

    sendJson(200, [
        'uploads' => array_map(static function (array $row): array {
            return [
                'id' => (string) $row['id'],
                'name' => (string) $row['original_name'],
                'mimeType' => (string) $row['mime_type'],
                'size' => (int) $row['size_bytes'],
                'createdAt' => (int) $row['created_at'],
            ];
        }, $items),
    ]);
}

if ($method === 'POST' && $route === '/uploads') {
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);

    $contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
    if ($contentLength > 0 && empty($_FILES) && empty($_POST)) {
        $uploadMaxRaw = (string) (ini_get('upload_max_filesize') ?: 'unknown');
        $postMaxRaw = (string) (ini_get('post_max_size') ?: 'unknown');
        sendJson(413, [
            'error' => "File exceeds the cPanel PHP upload limit (upload_max_filesize={$uploadMaxRaw}, post_max_size={$postMaxRaw}). Set upload_max_filesize = 100M and post_max_size = 105M in cPanel MultiPHP INI Editor (or .user.ini).",
        ]);
    }

    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        sendJson(422, ['error' => 'Missing multipart file field.']);
    }

    $file = $_FILES['file'];
    $uploadErr = (int) ($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($uploadErr === UPLOAD_ERR_INI_SIZE || $uploadErr === UPLOAD_ERR_FORM_SIZE) {
        $uploadMaxRaw = (string) (ini_get('upload_max_filesize') ?: 'unknown');
        sendJson(413, [
            'error' => "File exceeds PHP upload_max_filesize ({$uploadMaxRaw}). Set upload_max_filesize = 100M and post_max_size = 105M in cPanel MultiPHP INI Editor (or .user.ini).",
        ]);
    }
    if ($uploadErr !== UPLOAD_ERR_OK) {
        sendJson(422, ['error' => 'File upload failed (error code ' . $uploadErr . ').']);
    }

    $maxBytes = resolveConfiguredUploadMaxBytes($config);
    $sizeBytes = (int) ($file['size'] ?? 0);
    if ($sizeBytes <= 0) {
        sendJson(422, ['error' => 'Uploaded file must not be empty.']);
    }
    if ($sizeBytes > $maxBytes) {
        sendJson(413, [
            'error' => 'File exceeds the maximum upload size of ' . formatBytesLabel($maxBytes) . '.',
        ]);
    }

    $tmpPath = (string) ($file['tmp_name'] ?? '');
    if ($tmpPath === '' || !is_uploaded_file($tmpPath)) {
        sendJson(422, ['error' => 'Invalid uploaded file payload.']);
    }

    $originalName = basename(str_replace(["\0", '\\'], ['', '/'], (string) ($file['name'] ?? 'upload.bin')));
    $originalName = preg_replace('/[\x00-\x1F\x7F]+/', '', $originalName) ?: 'upload.bin';
    $ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
    $allowedExtensions = [
        'png' => 'image/png',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'webp' => 'image/webp',
        'gif' => 'image/gif',
        'pdf' => 'application/pdf',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'pptx' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'zip' => 'application/zip',
        'txt' => 'text/plain',
        'md' => 'text/markdown',
        'json' => 'application/json',
        'csv' => 'text/csv',
        'xml' => 'application/xml',
        'yaml' => 'text/yaml',
        'yml' => 'text/yaml',
        'log' => 'text/plain',
        'sql' => 'application/sql',
        'ts' => 'text/typescript',
        'tsx' => 'text/typescript',
        'js' => 'text/javascript',
        'jsx' => 'text/javascript',
        'py' => 'text/x-python',
        'css' => 'text/css',
        'html' => 'text/html',
        'htm' => 'text/html',
        'svg' => 'image/svg+xml',
    ];

    if ($ext === '' || !array_key_exists($ext, $allowedExtensions)) {
        sendJson(422, ['error' => 'Unsupported file extension.']);
    }

    $handle = fopen($tmpPath, 'rb');
    if ($handle === false) {
        sendJson(500, ['error' => 'Could not inspect uploaded file.']);
    }
    $headerBytes = (string) fread($handle, 8192);
    fclose($handle);

    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $detectedMime = strtolower((string) $finfo->file($tmpPath));
    $expectedMime = $allowedExtensions[$ext];

    $rasterExts = ['png', 'jpg', 'jpeg', 'webp', 'gif'];
    $zipExts = ['docx', 'xlsx', 'pptx', 'zip'];
    $textExts = [
        'txt', 'md', 'json', 'csv', 'xml', 'yaml', 'yml', 'log', 'sql',
        'ts', 'tsx', 'js', 'jsx', 'py', 'css', 'html', 'htm', 'svg',
    ];

    $mimeOk = false;
    if ($ext === 'pdf') {
        $mimeOk = str_starts_with($headerBytes, '%PDF-') && $detectedMime === 'application/pdf';
    } elseif (in_array($ext, $zipExts, true)) {
        $hasPkMagic = str_starts_with($headerBytes, "PK\x03\x04") || str_starts_with($headerBytes, "PK\x05\x06");
        $mimeOk = $hasPkMagic && in_array($detectedMime, [
            $expectedMime,
            'application/zip',
            'application/x-zip-compressed',
            'application/octet-stream',
        ], true);
    } elseif (in_array($ext, $rasterExts, true)) {
        $mimeOk = $detectedMime === $expectedMime;
    } elseif (in_array($ext, $textExts, true)) {
        $hasNoNul = !str_contains($headerBytes, "\0");
        $textMimeAllowed = str_starts_with($detectedMime, 'text/')
            || in_array($detectedMime, [
                'application/json',
                'application/xml',
                'application/javascript',
                'application/x-javascript',
                'application/sql',
                'application/csv',
                'application/x-ndjson',
                'application/x-yaml',
                'inode/x-empty',
            ], true)
            || ($ext === 'svg' && $detectedMime === 'image/svg+xml');
        $mimeOk = $hasNoNul && $textMimeAllowed;
    }

    if (!$mimeOk) {
        sendJson(422, ['error' => 'File contents do not match the allowed file type.']);
    }

    $uploadDir = resolveUploadDir($config);
    $uploadId = 'upl_' . bin2hex(random_bytes(8));
    // Store all uploads with an opaque non-executable .dat extension
    $storedName = $uploadId . '_' . bin2hex(random_bytes(8)) . '.dat';
    $destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;

    if (!move_uploaded_file($tmpPath, $destPath)) {
        sendJson(500, ['error' => 'Could not save uploaded file.']);
    }

    $createdAt = nowMs();
    try {
        $ins = $pdo->prepare(
            'INSERT INTO user_uploads (id, user_id, original_name, stored_name, mime_type, size_bytes, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $uploadId,
            $auth['user']['id'],
            mb_substr($originalName, 0, 255),
            $storedName,
            $expectedMime,
            $sizeBytes,
            $createdAt,
        ]);
    } catch (Throwable $e) {
        if (is_file($destPath)) {
            @unlink($destPath);
        }
        sendJson(500, ['error' => 'Could not record uploaded file metadata.']);
    }

    sendJson(201, [
        'upload' => [
            'id' => $uploadId,
            'name' => $originalName,
            'mimeType' => $expectedMime,
            'size' => $sizeBytes,
            'createdAt' => $createdAt,
        ],
    ]);
}

if (preg_match('#^/uploads/(upl_[a-f0-9]+)$#', $route, $m)) {
    $uploadId = $m[1];
    $pdo = getPdo($config);
    $auth = requireAuthenticatedUser($pdo);

    $stmt = $pdo->prepare(
        'SELECT id, original_name, stored_name, mime_type, size_bytes
         FROM user_uploads
         WHERE id = ? AND user_id = ?
         LIMIT 1'
    );
    $stmt->execute([$uploadId, $auth['user']['id']]);
    $row = $stmt->fetch();

    if (!$row) {
        sendJson(404, ['error' => 'File not found.']);
    }

    $uploadDir = resolveUploadDir($config);
    $targetPath = realpath($uploadDir . DIRECTORY_SEPARATOR . (string) $row['stored_name']);
    $isInsideBase = $targetPath !== false
        && str_starts_with($targetPath, $uploadDir . DIRECTORY_SEPARATOR);

    if ($method === 'DELETE') {
        if ($isInsideBase && is_file($targetPath)) {
            unlink($targetPath);
        }
        $del = $pdo->prepare('DELETE FROM user_uploads WHERE id = ? AND user_id = ?');
        $del->execute([$uploadId, $auth['user']['id']]);
        sendJson(200, ['ok' => true]);
    }

    if ($method === 'GET') {
        if (!$isInsideBase || !is_file($targetPath)) {
            sendJson(404, ['error' => 'Stored file missing on disk.']);
        }
        $storedMime = strtolower(trim((string) $row['mime_type']));
        $activeMimes = [
            'text/html',
            'application/xhtml+xml',
            'image/svg+xml',
            'application/javascript',
            'text/javascript',
            'application/x-javascript',
        ];
        $safeMime = in_array($storedMime, $activeMimes, true)
            ? 'text/plain; charset=utf-8'
            : ($storedMime !== '' ? $storedMime : 'application/octet-stream');

        $inlineSafeMimes = [
            'image/png',
            'image/jpeg',
            'image/webp',
            'image/gif',
            'application/pdf',
        ];
        $disposition = in_array($safeMime, $inlineSafeMimes, true) ? 'inline' : 'attachment';

        $rawName = basename((string) $row['original_name']);
        $asciiFallback = preg_replace('/[\x00-\x1F\x7F"\\\\;]+/', '_', $rawName) ?: 'download';
        $asciiFallback = preg_replace('/[^\x20-\x7E]+/', '_', $asciiFallback) ?: 'download';
        $utf8Name = rawurlencode(preg_replace('/[\x00-\x1F\x7F]+/', '', $rawName) ?: 'download');
        $diskSize = filesize($targetPath);
        $length = $diskSize !== false ? (string) $diskSize : (string) $row['size_bytes'];

        while (ob_get_level() > 0) {
            ob_end_clean();
        }
        header('X-Content-Type-Options: nosniff');
        header('Content-Security-Policy: sandbox');
        header('Content-Type: ' . $safeMime);
        header('Content-Length: ' . $length);
        header("Content-Disposition: {$disposition}; filename=\"{$asciiFallback}\"; filename*=UTF-8''{$utf8Name}");
        readfile($targetPath);
        exit;
    }
}

sendJson(404, ['error' => 'Endpoint not found.']);
