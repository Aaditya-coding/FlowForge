const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'flowforge_oauth_test_secret';

const db = require('../config/db');
const app = require('../server');
const { oauthDeps } = require('../controllers/oauthController');

async function startServer() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

function withEnv(vars, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
}

test('GET /auth/providers reflects configured OAuth providers cleanly', async () => {
  const { server, baseUrl } = await startServer();

  try {
    await withEnv(
      {
        GOOGLE_CLIENT_ID: undefined,
        GOOGLE_CLIENT_SECRET: undefined,
        GITHUB_CLIENT_ID: undefined,
        GITHUB_CLIENT_SECRET: undefined,
      },
      async () => {
        const res = await fetch(`${baseUrl}/auth/providers`);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual(body, { providers: { google: false, github: false } });

        const unconfigured = await fetch(
          `${baseUrl}/auth/oauth/github?redirect=${encodeURIComponent('http://localhost:5173/login')}`,
          { redirect: 'manual' },
        );
        assert.equal(unconfigured.status, 302);
        const location = unconfigured.headers.get('location') || '';
        assert.ok(location.startsWith('http://localhost:5173/login?oauth_error='));
        assert.equal(location.toLowerCase().includes('ui demo'), false);
      },
    );

    await withEnv(
      {
        GOOGLE_CLIENT_ID: 'google-cid',
        GOOGLE_CLIENT_SECRET: 'google-csecret',
        GITHUB_CLIENT_ID: 'github-cid',
        GITHUB_CLIENT_SECRET: 'github-csecret',
      },
      async () => {
        const res = await fetch(`${baseUrl}/auth/providers`);
        const body = await res.json();
        assert.deepEqual(body, { providers: { google: true, github: true } });
      },
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Google and GitHub OAuth start & callback issue a valid JWT and reject unsafe redirects', async () => {
  const originalQuery = db.query;
  const originalFetch = oauthDeps.fetch;
  const { server, baseUrl } = await startServer();

  const users = [];
  let nextUserId = 1;

  db.query = async (sql, params = []) => {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (normalized.startsWith('SELECT id, name, email FROM users WHERE LOWER(email)')) {
      const email = String(params[0] || '').toLowerCase();
      const found = users.find((u) => u.email.toLowerCase() === email);
      return { rows: found ? [found] : [] };
    }
    if (normalized.startsWith('INSERT INTO users')) {
      const [name, email, passwordHash] = params;
      assert.ok(passwordHash && passwordHash.length > 20);
      const user = { id: nextUserId++, name, email };
      users.push(user);
      return { rows: [user] };
    }
    if (normalized.startsWith('SELECT id, name, email FROM users WHERE id = $1')) {
      const found = users.find((u) => u.id === params[0]);
      return { rows: found ? [found] : [] };
    }
    throw new Error(`Unexpected SQL in test: ${normalized}`);
  };

  try {
    await withEnv(
      {
        FRONTEND_URL: 'https://flowforge-app.vercel.app',
        CORS_ORIGIN: 'https://flowforge-app.vercel.app',
        GOOGLE_CLIENT_ID: 'google-cid',
        GOOGLE_CLIENT_SECRET: 'google-secret',
        GITHUB_CLIENT_ID: 'github-cid',
        GITHUB_CLIENT_SECRET: 'github-secret',
      },
      async () => {
        // 1. Disallowed external redirect falls back to FRONTEND_URL/login
        const badRedirectStart = await fetch(
          `${baseUrl}/auth/oauth/google?redirect=${encodeURIComponent('https://evil.example.com/steal')}`,
          { redirect: 'manual' },
        );
        assert.equal(badRedirectStart.status, 302);
        const googleAuthUrl = new URL(badRedirectStart.headers.get('location'));
        assert.equal(googleAuthUrl.origin, 'https://accounts.google.com');
        const googleState = googleAuthUrl.searchParams.get('state');
        assert.ok(googleState);

        // Mock Google token + userinfo endpoints
        oauthDeps.fetch = async (url) => {
          const href = String(url);
          if (href === 'https://oauth2.googleapis.com/token') {
            return new Response(JSON.stringify({ access_token: 'g_tok_123' }), { status: 200 });
          }
          if (href === 'https://openidconnect.googleapis.com/v1/userinfo') {
            return new Response(
              JSON.stringify({
                email: 'Aditya@Example.com',
                email_verified: true,
                name: 'Aditya Sharma',
              }),
              { status: 200 },
            );
          }
          throw new Error(`Unexpected fetch: ${href}`);
        };

        const googleCallback = await fetch(
          `${baseUrl}/auth/oauth/google/callback?code=g_code&state=${encodeURIComponent(googleState)}`,
          { redirect: 'manual' },
        );
        assert.equal(googleCallback.status, 302);
        const googleRedirectLocation = new URL(googleCallback.headers.get('location'));
        assert.equal(googleRedirectLocation.origin, 'https://flowforge-app.vercel.app');
        assert.equal(googleRedirectLocation.pathname, '/login');
        const googleHashParams = new URLSearchParams(googleRedirectLocation.hash.replace(/^#/, ''));
        const jwtFromGoogle = googleHashParams.get('oauth_token');
        assert.ok(jwtFromGoogle);

        // Verify the token works against GET /auth/me
        const meRes = await fetch(`${baseUrl}/auth/me`, {
          headers: { Authorization: `Bearer ${jwtFromGoogle}` },
        });
        assert.equal(meRes.status, 200);
        const meBody = await meRes.json();
        assert.deepEqual(meBody.user, {
          id: 1,
          name: 'Aditya Sharma',
          email: 'aditya@example.com',
        });

        // 2. GitHub OAuth flow with existing email resolves same user (via /user/emails fallback)
        const ghStart = await fetch(
          `${baseUrl}/auth/oauth/github?redirect=${encodeURIComponent('http://localhost:5173/signup')}`,
          { redirect: 'manual' },
        );
        assert.equal(ghStart.status, 302);
        const ghAuthUrl = new URL(ghStart.headers.get('location'));
        assert.equal(ghAuthUrl.origin, 'https://github.com');
        const ghState = ghAuthUrl.searchParams.get('state');

        oauthDeps.fetch = async (url) => {
          const href = String(url);
          if (href === 'https://github.com/login/oauth/access_token') {
            return new Response(JSON.stringify({ access_token: 'gh_tok_456' }), { status: 200 });
          }
          if (href === 'https://api.github.com/user') {
            return new Response(JSON.stringify({ login: 'aditya', name: 'Aditya' }), {
              status: 200,
            });
          }
          if (href === 'https://api.github.com/user/emails') {
            return new Response(
              JSON.stringify([
                { email: 'other@example.com', primary: false, verified: true },
                { email: 'aditya@example.com', primary: true, verified: true },
              ]),
              { status: 200 },
            );
          }
          throw new Error(`Unexpected fetch: ${href}`);
        };

        const ghCallback = await fetch(
          `${baseUrl}/auth/oauth/github/callback?code=gh_code&state=${encodeURIComponent(ghState)}`,
          { redirect: 'manual' },
        );
        assert.equal(ghCallback.status, 302);
        const ghLocation = new URL(ghCallback.headers.get('location'));
        assert.equal(ghLocation.origin, 'http://localhost:5173');
        assert.equal(ghLocation.pathname, '/signup');
        assert.equal(users.length, 1);
        const jwtFromGh = new URLSearchParams(ghLocation.hash.replace(/^#/, '')).get('oauth_token');
        assert.ok(jwtFromGh);

        // 3. Canceled OAuth prompt redirects cleanly with friendly error message
        const deniedRes = await fetch(
          `${baseUrl}/auth/oauth/google/callback?error=access_denied&state=${encodeURIComponent(googleState)}`,
          { redirect: 'manual' },
        );
        assert.equal(deniedRes.status, 302);
        const deniedLocation = new URL(deniedRes.headers.get('location'));
        assert.equal(
          deniedLocation.searchParams.get('oauth_error'),
          'Sign-in was canceled before completion.',
        );
      },
    );
  } finally {
    db.query = originalQuery;
    oauthDeps.fetch = originalFetch;
    await new Promise((resolve) => server.close(resolve));
  }
});
