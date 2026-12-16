// Appwrite Function (Node.js 18+) — NVIDIA NIM AI Proxy
// Environment Variables in Appwrite Console:
//   NVIDIA_API_KEY   = nvapi-xxxxxxxxxxxxxxxx (Required)
//   ALLOWED_ORIGIN   = https://yourdomain.com (Comma-separated origins; avoid * in production)
//   PROXY_SECRET     = optional shared secret expected in X-Proxy-Secret header

function resolveCorsHeaders(req) {
  const rawAllowed = (process.env.ALLOWED_ORIGIN || '').trim();
  const requestOrigin = req.headers?.origin || req.headers?.Origin || '';

  let allowOrigin = '';
  if (!rawAllowed || rawAllowed === '*') {
    allowOrigin = '*';
  } else {
    const list = rawAllowed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (requestOrigin && list.includes(requestOrigin)) {
      allowOrigin = requestOrigin;
    } else if (list.length > 0) {
      allowOrigin = list[0];
    }
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Appwrite-Project, X-Proxy-Secret',
    Vary: 'Origin',
  };
}

function parseJsonBody(req) {
  if (req.method !== 'POST') return {};
  if (!req.body) return {};
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return {};
}

export default async ({ req, res, log, error }) => {
  const corsHeaders = resolveCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return res.text('', 204, corsHeaders);
  }

  const requiredProxySecret = (process.env.PROXY_SECRET || '').trim();
  if (requiredProxySecret) {
    const supplied =
      req.headers?.['x-proxy-secret'] || req.headers?.['X-Proxy-Secret'] || '';
    if (supplied !== requiredProxySecret) {
      return res.json(
        { error: 'Unauthorized: invalid or missing proxy secret.' },
        401,
        corsHeaders
      );
    }
  }

  const payload = parseJsonBody(req);
  if (payload === null) {
    return res.json({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const wantsModels =
    req.query?.action === 'models' || payload?.action === 'models';

  if (req.method === 'GET' && !wantsModels) {
    return res.json(
      { ok: true, service: 'nuvra-appwrite-nvidia-proxy', supportsModels: true },
      200,
      corsHeaders
    );
  }

  const apiKey = (process.env.NVIDIA_API_KEY || '').trim();
  if (!apiKey) {
    error('Missing NVIDIA_API_KEY environment variable');
    return res.json(
      { error: 'Server misconfigured: NVIDIA_API_KEY is not set in Appwrite.' },
      500,
      corsHeaders
    );
  }

  // 1. Live NVIDIA NIM model catalog
  if (wantsModels) {
    try {
      const modelsRes = await fetch('https://integrate.api.nvidia.com/v1/models', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      });
      const modelsData = await modelsRes.json();
      if (!modelsRes.ok) {
        return res.json(
          { error: modelsData?.error?.message || 'Failed to fetch NVIDIA models.' },
          modelsRes.status,
          corsHeaders
        );
      }
      return res.json(modelsData, 200, corsHeaders);
    } catch (err) {
      error(err?.message || 'Error fetching NVIDIA models');
      return res.json(
        { error: 'Upstream error while contacting NVIDIA NIM models endpoint.' },
        502,
        corsHeaders
      );
    }
  }

  // 2. Chat Completions
  if (req.method !== 'POST') {
    return res.json({ error: 'Method not allowed.' }, 405, corsHeaders);
  }

  const model =
    typeof payload.model === 'string' && payload.model.trim()
      ? payload.model.trim()
      : 'meta/llama-3.3-70b-instruct';

  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    return res.json(
      { error: 'Request must include a non-empty messages array.' },
      400,
      corsHeaders
    );
  }

  const temperature =
    typeof payload.temperature === 'number'
      ? Math.min(2, Math.max(0, payload.temperature))
      : 0.6;
  const maxTokens =
    typeof payload.max_tokens === 'number'
      ? Math.min(16384, Math.max(64, Math.floor(payload.max_tokens)))
      : 2048;

  try {
    const nvidiaRes = await fetch(
      'https://integrate.api.nvidia.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: payload.messages,
          temperature,
          max_tokens: maxTokens,
          stream: false,
        }),
      }
    );

    const data = await nvidiaRes.json();
    if (!nvidiaRes.ok) {
      log(`NVIDIA NIM returned HTTP ${nvidiaRes.status}`);
      return res.json(
        {
          error: data?.error?.message || 'NVIDIA API request failed.',
          details: data,
        },
        nvidiaRes.status,
        corsHeaders
      );
    }

    return res.json(data, 200, corsHeaders);
  } catch (err) {
    error(err?.message || 'Unexpected proxy error');
    return res.json(
      { error: 'Unexpected error communicating with NVIDIA NIM.' },
      502,
      corsHeaders
    );
  }
};
