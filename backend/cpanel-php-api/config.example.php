<?php
// Copy this file to config.php in cPanel File Manager and fill in your MySQL credentials.
// Never expose or commit your production config.php file.

return [
    'db_host' => 'localhost',
    'db_name' => 'CHANGE_ME_CPANEL_DB_NAME',
    'db_user' => 'CHANGE_ME_CPANEL_DB_USER',
    'db_pass' => 'CHANGE_ME_CPANEL_DB_PASSWORD',
    'db_charset' => 'utf8mb4',

    // Explicit allowlist of frontend origins allowed to send Authorization headers.
    // Never use '*' in production for authenticated endpoints.
    'allowed_origins' => [
        'https://yourdomain.com',
        'https://www.yourdomain.com',
    ],

    // Session lifetime in seconds (default: 30 days)
    'session_ttl_seconds' => 2592000,

    // Max upload size in bytes (default: 100 MB; also raise PHP upload_max_filesize/post_max_size in cPanel)
    'upload_max_bytes' => 104857600,

    // Optional path outside public_html for storing uploaded files;
    // defaults to __DIR__ . '/uploads' if left empty.
    'upload_dir' => '',

    // 32+ character random secret used to encrypt user NVIDIA API keys at rest (AES-256-GCM).
    'api_key_encryption_secret' => 'CHANGE_ME_GENERATE_RANDOM_64_CHAR_HEX_SECRET',

    // Optional shared secret verified on GET /auth/api-keys/resolve via X-Bridge-Secret
    // when the Appwrite Function backend pulls keys for a logged-in user.
    'bridge_secret' => '',
];

