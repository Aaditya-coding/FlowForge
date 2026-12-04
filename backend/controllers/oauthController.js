const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const db = require('../config/db');
const { generateToken } = require('../utils/tokenHelper');

const SUPPORTED_PROVIDERS = ['google', 'github'];
const PROVIDER_LABELS = {
  google: 'Google',
  github: 'GitHub',
};

const oauthDeps = {
  fetch: (...args) => globalThis.fetch(...args),
};

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured.');
  }
  return secret;
}

function getProviderConfig(provider) {
  if (provider === 'google') {
    const clientId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
    return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) };
  }
  if (provider === 'github') {
    const clientId = String(process.env.GITHUB_CLIENT_ID || '').trim();
    const clientSecret = String(process.env.GITHUB_CLIENT_SECRET || '').trim();
    return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) };
  }
  return { clientId: '', clientSecret: '', configured: false };
}

function getAllowedFrontendOrigins() {
  const origins = new Set();
  const candidates = [
    process.env.FRONTEND_URL,
    ...String(process.env.CORS_ORIGIN || '').split(','),
  ];

  for (const raw of candidates) {
    const trimmed = String(raw || '').trim().replace(/\/+$/, '');
    if (!trimmed || trimmed === '*') continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed origin entries.
    }
  }

  return origins;
}

function getDefaultFrontendRedirect() {
  const rawFrontend = String(process.env.FRONTEND_URL || '').trim().replace(/\/+$/, '');
  if (rawFrontend) {
    try {
      return `${new URL(rawFrontend).origin}/login`;
    } catch {
      // Fall through.
    }
  }

  for (const origin of getAllowedFrontendOrigins()) {
    return `${origin}/login`;
  }

  return 'http://localhost:5173/login';
}

function isAllowedRedirectOrigin(parsedUrl) {
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) return false;

  const { hostname, origin } = parsedUrl;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return true;
  }

  const allowed = getAllowedFrontendOrigins();
  if (allowed.has(origin)) {
    return true;
  }

  const corsRaw = String(process.env.CORS_ORIGIN || '').trim();
  if ((!corsRaw || corsRaw === '*') && hostname.endsWith('.vercel.app') && parsedUrl.protocol === 'https:') {
    return true;
  }

  return false;
}

function resolveFrontendRedirect(rawRedirect) {
  const fallback = getDefaultFrontendRedirect();
  if (!rawRedirect) return fallback;

  try {
    const parsed = new URL(String(rawRedirect));
    if (!isAllowedRedirectOrigin(parsed)) return fallback;
    const safePath = parsed.pathname === '/signup' ? '/signup' : '/login';
    return `${parsed.origin}${safePath}`;
  } catch {
    return fallback;
  }
}

function getServerBaseUrl(req) {
  const configured = String(process.env.OAUTH_CALLBACK_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const proto = forwardedProto || req.protocol || 'http';
  const host = forwardedHost || req.get('host');
  return `${proto}://${host}`;
}

function appendQueryError(redirectUrl, message) {
  const target = new URL(redirectUrl);
  target.searchParams.set('oauth_error', message);
  return target.toString();
}

function appendHashToken(redirectUrl, token) {
  const target = new URL(redirectUrl);
  target.hash = `oauth_token=${encodeURIComponent(token)}`;
  return target.toString();
}

async function exchangeGoogleCode(code, redirectUri, config) {
  const tokenRes = await oauthDeps.fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || 'Could not exchange Google authorization code.');
  }

  const profileRes = await oauthDeps.fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profile = await profileRes.json().catch(() => ({}));

  if (!profileRes.ok || !profile.email) {
    throw new Error('Google account did not return an email address.');
  }
  if (profile.email_verified === false) {
    throw new Error('Google account email is not verified.');
  }

  return {
    email: String(profile.email).trim().toLowerCase(),
    name: String(profile.name || profile.given_name || profile.email.split('@')[0]).trim(),
  };
}

async function exchangeGitHubCode(code, redirectUri, config) {
  const tokenRes = await oauthDeps.fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });

  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || 'Could not exchange GitHub authorization code.');
  }

  const ghHeaders = {
    Authorization: `Bearer ${tokenData.access_token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'FlowForge-OAuth',
  };

  const userRes = await oauthDeps.fetch('https://api.github.com/user', { headers: ghHeaders });
  const profile = await userRes.json().catch(() => ({}));
  if (!userRes.ok) {
    throw new Error('Could not read GitHub profile.');
  }

  let email = profile.email ? String(profile.email).trim().toLowerCase() : '';
  if (!email) {
    const emailsRes = await oauthDeps.fetch('https://api.github.com/user/emails', {
      headers: ghHeaders,
    });
    const emails = await emailsRes.json().catch(() => []);
    if (Array.isArray(emails)) {
      const preferred =
        emails.find((item) => item.primary && item.verified) ||
        emails.find((item) => item.verified) ||
        emails[0];
      if (preferred?.email) {
        email = String(preferred.email).trim().toLowerCase();
      }
    }
  }

  if (!email) {
    throw new Error('GitHub account did not expose a verified email address.');
  }

  return {
    email,
    name: String(profile.name || profile.login || email.split('@')[0]).trim(),
  };
}

async function findOrCreateOAuthUser({ email, name }) {
  const existing = await db.query(
    'SELECT id, name, email FROM users WHERE LOWER(email) = LOWER($1)',
    [email],
  );
  if (existing.rows.length > 0) {
    return existing.rows[0];
  }

  const displayName = String(name || email.split('@')[0] || 'FlowForge User')
    .trim()
    .slice(0, 100);
  const randomPassword = crypto.randomBytes(32).toString('hex');
  const passwordHash = await bcrypt.hash(randomPassword, 10);

  try {
    const created = await db.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email',
      [displayName, email, passwordHash],
    );
    return created.rows[0];
  } catch (err) {
    if (err && err.code === '23505') {
      const retry = await db.query(
        'SELECT id, name, email FROM users WHERE LOWER(email) = LOWER($1)',
        [email],
      );
      if (retry.rows.length > 0) return retry.rows[0];
    }
    throw err;
  }
}

const getProviders = (req, res) => {
  return res.status(200).json({
    providers: {
      google: getProviderConfig('google').configured,
      github: getProviderConfig('github').configured,
    },
  });
};

const startOAuth = (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    return res.status(404).json({ message: 'Unsupported OAuth provider.' });
  }

  const safeRedirect = resolveFrontendRedirect(req.query.redirect);
  const config = getProviderConfig(provider);

  if (!config.configured) {
    const message = `${PROVIDER_LABELS[provider]} sign-in is not configured on this server.`;
    if (req.query.redirect || req.accepts(['html', 'json']) === 'html') {
      return res.redirect(appendQueryError(safeRedirect, message));
    }
    return res.status(503).json({ message });
  }

  try {
    const state = jwt.sign(
      {
        provider,
        redirect: safeRedirect,
        nonce: crypto.randomBytes(16).toString('hex'),
      },
      getJwtSecret(),
      { expiresIn: '10m' },
    );

    const callbackUrl = `${getServerBaseUrl(req)}/auth/oauth/${provider}/callback`;

    if (provider === 'google') {
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', config.clientId);
      authUrl.searchParams.set('redirect_uri', callbackUrl);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', 'openid email profile');
      authUrl.searchParams.set('state', state);
      authUrl.searchParams.set('prompt', 'select_account');
      return res.redirect(authUrl.toString());
    }

    const authUrl = new URL('https://github.com/login/oauth/authorize');
    authUrl.searchParams.set('client_id', config.clientId);
    authUrl.searchParams.set('redirect_uri', callbackUrl);
    authUrl.searchParams.set('scope', 'read:user user:email');
    authUrl.searchParams.set('state', state);
    return res.redirect(authUrl.toString());
  } catch (error) {
    console.error('OAuth start error:', error);
    return res.redirect(appendQueryError(safeRedirect, 'Could not start OAuth sign-in.'));
  }
};

const handleOAuthCallback = async (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  const defaultRedirect = getDefaultFrontendRedirect();

  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    return res.status(404).json({ message: 'Unsupported OAuth provider.' });
  }

  let decodedState;
  try {
    decodedState = jwt.verify(String(req.query.state || ''), getJwtSecret());
  } catch {
    return res.redirect(
      appendQueryError(defaultRedirect, 'Sign-in session expired or invalid. Please try again.'),
    );
  }

  if (decodedState.provider !== provider) {
    return res.redirect(
      appendQueryError(defaultRedirect, 'OAuth provider state mismatch. Please try again.'),
    );
  }

  const safeRedirect = resolveFrontendRedirect(decodedState.redirect);

  if (req.query.error) {
    const rawError = String(req.query.error_description || req.query.error);
    const providerMessage =
      req.query.error === 'access_denied'
        ? 'Sign-in was canceled before completion.'
        : rawError;
    return res.redirect(appendQueryError(safeRedirect, providerMessage));
  }

  const code = String(req.query.code || '').trim();
  if (!code) {
    return res.redirect(appendQueryError(safeRedirect, 'Missing OAuth authorization code.'));
  }

  const config = getProviderConfig(provider);
  if (!config.configured) {
    return res.redirect(
      appendQueryError(safeRedirect, `${PROVIDER_LABELS[provider]} sign-in is not configured.`),
    );
  }

  try {
    const callbackUrl = `${getServerBaseUrl(req)}/auth/oauth/${provider}/callback`;
    const profile =
      provider === 'google'
        ? await exchangeGoogleCode(code, callbackUrl, config)
        : await exchangeGitHubCode(code, callbackUrl, config);

    const user = await findOrCreateOAuthUser(profile);
    const token = generateToken(user);
    return res.redirect(appendHashToken(safeRedirect, token));
  } catch (error) {
    console.error('OAuth callback error:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to complete OAuth sign-in.';
    return res.redirect(appendQueryError(safeRedirect, message));
  }
};

module.exports = {
  getProviders,
  startOAuth,
  handleOAuthCallback,
  oauthDeps,
};
