const dns = require('dns');
const net = require('net');
const { resolveCredentialAuth } = require('./credentialController');

const VALID_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const DEFAULT_TIMEOUT_MS = 8000;
const MIN_TIMEOUT_MS = 500;
const MAX_TIMEOUT_MS = 30000;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '::',
  '::1',
]);

const connectorDeps = {
  fetchImpl: (...args) => fetch(...args),
  dnsLookup: (hostname) => dns.promises.lookup(hostname, { all: true }),
  rateLimitMax: Number(process.env.CONNECTOR_RATE_LIMIT_MAX || 30),
  rateLimitWindowMs: Number(process.env.CONNECTOR_RATE_LIMIT_WINDOW_MS || 60000),
};

const userRateWindows = new Map();

function resetConnectorRateLimiter() {
  userRateWindows.clear();
}

function checkConnectorRateLimit(userId) {
  const key = String(userId);
  const now = Date.now();
  const windowMs = connectorDeps.rateLimitWindowMs;
  const maxRequests = connectorDeps.rateLimitMax;

  const timestamps = (userRateWindows.get(key) || []).filter((ts) => now - ts < windowMs);
  if (timestamps.length >= maxRequests) {
    userRateWindows.set(key, timestamps);
    return false;
  }

  timestamps.push(now);
  userRateWindows.set(key, timestamps);
  return true;
}

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateIpAddress(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  if (net.isIPv4(ip)) {
    return isPrivateIpv4(ip);
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mappedV4 = ip.slice('::ffff:'.length);
      if (net.isIPv4(mappedV4)) return isPrivateIpv4(mappedV4);
    }
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
      return true;
    }
    return false;
  }

  return false;
}

/**
 * Validates outbound connector URLs against SSRF targets (loopback, private CIDRs, metadata hosts).
 */
async function validateOutboundUrl(rawUrl, { allowPrivate = process.env.ALLOW_PRIVATE_CONNECTOR_URLS === 'true' } = {}) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    const err = new Error('A valid target URL is required.');
    err.statusCode = 400;
    throw err;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    const err = new Error('Invalid target URL format.');
    err.statusCode = 400;
    throw err;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    const err = new Error(`Unsupported URL protocol '${parsedUrl.protocol}'. Only HTTP and HTTPS are allowed.`);
    err.statusCode = 400;
    throw err;
  }

  if (allowPrivate) {
    return parsedUrl;
  }

  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    const err = new Error(`Outbound request to blocked internal hostname '${hostname}' is not allowed (SSRF protection).`);
    err.statusCode = 400;
    throw err;
  }

  if (net.isIP(hostname) && isPrivateIpAddress(hostname)) {
    const err = new Error(`Outbound request to private or loopback IP '${hostname}' is not allowed (SSRF protection).`);
    err.statusCode = 400;
    throw err;
  }

  try {
    const resolved = await connectorDeps.dnsLookup(hostname);
    if (Array.isArray(resolved)) {
      for (const entry of resolved) {
        const addr = typeof entry === 'string' ? entry : entry?.address;
        if (addr && isPrivateIpAddress(addr)) {
          const err = new Error(
            `Hostname '${hostname}' resolved to blocked private IP '${addr}' (SSRF protection).`
          );
          err.statusCode = 400;
          throw err;
        }
      }
    }
  } catch (lookupErr) {
    if (lookupErr && lookupErr.statusCode) {
      throw lookupErr;
    }
    // Let fetch handle unresolvable/mocked hosts unless DNS explicitly resolved a private IP.
  }

  return parsedUrl;
}

function normalizeHeaders(rawHeaders) {
  const out = {};
  if (Array.isArray(rawHeaders)) {
    for (const row of rawHeaders) {
      if (!row || typeof row !== 'object') continue;
      if (row.enabled === false) continue;
      const key = typeof row.key === 'string' ? row.key.trim() : '';
      if (!key) continue;
      out[key] = String(row.value ?? '');
    }
    return out;
  }

  if (typeof rawHeaders === 'string' && rawHeaders.trim()) {
    try {
      const parsed = JSON.parse(rawHeaders);
      return normalizeHeaders(parsed);
    } catch {
      return out;
    }
  }

  if (rawHeaders && typeof rawHeaders === 'object') {
    for (const [key, val] of Object.entries(rawHeaders)) {
      if (key.trim() && val !== undefined && val !== null) {
        out[key.trim()] = String(val);
      }
    }
  }

  return out;
}

function normalizeFormDataPairs(rawFormData) {
  if (typeof rawFormData === 'string') {
    const trimmed = rawFormData.trim();
    if (!trimmed) return '';
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        return normalizeFormDataPairs(parsed);
      }
    } catch {
      // Preserve pre-encoded URLSearchParams string sent by Engine actionExecutor
    }
    return trimmed;
  }

  const params = new URLSearchParams();
  if (Array.isArray(rawFormData)) {
    for (const row of rawFormData) {
      if (!row || typeof row !== 'object') continue;
      if (row.enabled === false) continue;
      const key = typeof row.key === 'string' ? row.key.trim() : '';
      if (!key) continue;
      params.append(key, String(row.value ?? ''));
    }
    return params.toString();
  }

  if (rawFormData && typeof rawFormData === 'object') {
    for (const [key, val] of Object.entries(rawFormData)) {
      if (key.trim()) params.append(key.trim(), String(val ?? ''));
    }
    return params.toString();
  }

  return '';
}

function applyAuthToRequest(parsedUrl, headers, auth) {
  if (!auth || typeof auth !== 'object') return;
  const authType = String(auth.type || 'none').toLowerCase();
  if (authType === 'none') return;

  if (authType === 'bearer' && auth.token) {
    headers.Authorization = `Bearer ${String(auth.token).trim()}`;
    return;
  }

  if (authType === 'api_key' && (auth.token || auth.apiKey)) {
    const token = String(auth.token ?? auth.apiKey).trim();
    if (auth.apiKeyLocation === 'query') {
      parsedUrl.searchParams.set(
        typeof auth.queryParamName === 'string' && auth.queryParamName.trim()
          ? auth.queryParamName.trim()
          : 'api_key',
        token
      );
    } else {
      const headerName =
        typeof auth.headerName === 'string' && auth.headerName.trim()
          ? auth.headerName.trim()
          : 'x-api-key';
      headers[headerName] = token;
    }
    return;
  }

  if (authType === 'basic' && (auth.username !== undefined || auth.password !== undefined)) {
    const encoded = Buffer.from(`${auth.username ?? ''}:${auth.password ?? ''}`, 'utf8').toString('base64');
    headers.Authorization = `Basic ${encoded}`;
  }
}

function buildOutboundBody(method, body, bodyType, formData, headers) {
  if (method === 'GET' || method === 'HEAD') {
    return undefined;
  }

  const hasContentType = Object.keys(headers).some((k) => k.toLowerCase() === 'content-type');
  if (String(bodyType || 'json').toLowerCase() === 'form-data') {
    const encoded = normalizeFormDataPairs(formData ?? body);
    if (!encoded) return undefined;
    if (!hasContentType) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    return encoded;
  }

  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') {
    if (!body.trim()) return undefined;
    if (!hasContentType) headers['Content-Type'] = 'application/json';
    return body;
  }

  if (typeof body === 'object') {
    if (!hasContentType) headers['Content-Type'] = 'application/json';
    return JSON.stringify(body);
  }

  return String(body);
}

async function executeOutboundRequest(input, { userId = null } = {}) {
  const method = String(input.method || 'GET').toUpperCase();
  if (!VALID_METHODS.has(method)) {
    const err = new Error(`Unsupported HTTP method '${method}'.`);
    err.statusCode = 400;
    throw err;
  }

  const parsedUrl = await validateOutboundUrl(input.url);
  const headers = normalizeHeaders(input.headers);

  const rawCredentialId = input.credentialId ?? input.auth?.credentialId;
  let effectiveAuth = input.auth;
  if (rawCredentialId) {
    const resolvedCredential = await resolveCredentialAuth(rawCredentialId, { userId });
    effectiveAuth = {
      ...(input.auth && typeof input.auth === 'object' ? input.auth : {}),
      ...resolvedCredential,
    };
  }

  applyAuthToRequest(parsedUrl, headers, effectiveAuth);

  const requestBody = buildOutboundBody(method, input.body, input.bodyType, input.formData, headers);
  const requestedTimeout = Number(input.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(requestedTimeout)
    ? Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.round(requestedTimeout)))
    : DEFAULT_TIMEOUT_MS;

  const startedAt = Date.now();
  const response = await connectorDeps.fetchImpl(parsedUrl.toString(), {
    method,
    headers,
    ...(requestBody !== undefined ? { body: requestBody } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const durationMs = Date.now() - startedAt;

  const responseText = await response.text();
  let parsedData = responseText;
  try {
    parsedData = responseText ? JSON.parse(responseText) : null;
  } catch {
    // Preserve non-JSON response text cleanly.
  }

  const responseHeaders = {};
  if (response.headers && typeof response.headers.forEach === 'function') {
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });
  }

  return {
    ok: response.ok,
    status: response.status,
    durationMs,
    headers: responseHeaders,
    data: parsedData,
    viaConnector: true,
    ...(response.ok ? {} : { error: `HTTP ${response.status}` }),
  };
}

// POST /api-connector/test (A1 Auth UI)
const testApiConnection = async (req, res) => {
  const startedAt = Date.now();
  try {
    if (!checkConnectorRateLimit(req.user.id)) {
      return res.status(429).json({
        ok: false,
        status: 429,
        durationMs: 0,
        data: null,
        viaConnector: true,
        error: 'Rate limit exceeded. Please wait before testing more API connections.',
        message: 'Rate limit exceeded. Please wait before testing more API connections.',
      });
    }

    const result = await executeOutboundRequest(req.body || {}, { userId: req.user.id });
    return res.status(200).json({
      ok: result.ok,
      status: result.status,
      durationMs: result.durationMs,
      data: result.data,
      viaConnector: true,
      ...(result.error ? { error: result.error } : {}),
    });
  } catch (error) {
    const statusCode = error?.statusCode || 502;
    const message = error instanceof Error ? error.message : 'Outbound HTTP test failed.';
    return res.status(statusCode >= 400 && statusCode < 500 ? statusCode : 200).json({
      ok: false,
      status: 0,
      durationMs: Date.now() - startedAt,
      data: null,
      viaConnector: true,
      error: message,
      ...(statusCode >= 400 && statusCode < 500 ? { message } : {}),
    });
  }
};

// POST /internal/http-connector/execute (A1 Engine runtime proxy)
const executeInternalHttpConnector = async (req, res) => {
  try {
    const body = req.body || {};
    const ownerUserId = body.userId ?? body.ownerId ?? null;
    const result = await executeOutboundRequest(body, { userId: ownerUserId });
    return res.status(200).json({
      status: result.status,
      ok: result.ok,
      headers: result.headers,
      data: result.data,
      viaConnector: true,
    });
  } catch (error) {
    const statusCode = error?.statusCode || 502;
    const message = error instanceof Error ? error.message : 'Internal HTTP connector execution failed.';
    return res.status(statusCode).json({
      message,
      error: message,
      viaConnector: true,
    });
  }
};

module.exports = {
  testApiConnection,
  executeInternalHttpConnector,
  validateOutboundUrl,
  connectorDeps,
  resetConnectorRateLimiter,
};
