import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { createMemoryAuditHook } from '../../src/console-api/audit';
import { createOidcClient, type OidcProvider } from '../../src/console-api/oidc';
import { startConsoleApi } from '../../src/console-api/server';
import { SESSION_COOKIE_NAME, createSessionStore } from '../../src/console-api/session';

const ISSUER = 'https://idp.example.com/tenant';
const CLIENT_ID = 'console-web';
const REDIRECT_URI = 'https://console.example.com/api/auth/callback';
const ALLOWED_ORIGIN = 'https://console.example.com';

function token(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.test-signature`;
}

// Test double for the token endpoint: no network, no dependency.
let subject = 'alice@example.com';
let groups: string[] = ['viewer'];
let nonce = '';
const provider: OidcProvider = {
  async exchangeCode() {
    return {
      idToken: token({
        iss: ISSUER,
        aud: CLIENT_ID,
        exp: Math.floor(Date.now() / 1000) + 300,
        nonce,
        sub: subject,
        groups,
      }),
    };
  },
};

const audit = createMemoryAuditHook();
let server: Server;
let base: string;

beforeAll(async () => {
  server = await startConsoleApi({
    port: 0,
    sessions: createSessionStore(),
    oidc: createOidcClient(
      {
        issuer: ISSUER,
        clientId: CLIENT_ID,
        redirectUri: REDIRECT_URI,
        authorizationEndpoint: `${ISSUER}/authorize`,
      },
      provider,
    ),
    // A trailing slash proves the allowlist is normalized before comparison.
    allowedOrigins: [`${ALLOWED_ORIGIN}/`],
    audit,
    rateLimit: { max: 500, windowMs: 60_000 },
  });
  const { port } = server.address() as AddressInfo;
  base = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

interface LoginResult {
  cookie: string;
  csrfToken: string;
  setCookie: string;
  authorizeUrl: URL;
  callbackStatus: number;
}

async function login(as: string = 'alice@example.com', roles: string[] = ['viewer']): Promise<LoginResult> {
  subject = as;
  groups = roles;

  const start = await fetch(`${base}/api/auth/login`, { redirect: 'manual' });
  expect(start.status).toBe(302);
  const authorizeUrl = new URL(start.headers.get('location') ?? '');
  nonce = authorizeUrl.searchParams.get('nonce') ?? '';
  const state = authorizeUrl.searchParams.get('state') ?? '';

  const callback = await fetch(
    `${base}/api/auth/callback?code=code-1&state=${encodeURIComponent(state)}`,
    { redirect: 'manual' },
  );
  const setCookie = callback.headers.get('set-cookie') ?? '';
  const cookie = setCookie.split(';')[0];

  const session = await fetch(`${base}/api/session`, { headers: { cookie } });
  const body = (await session.json()) as { csrfToken?: string };

  return {
    cookie,
    csrfToken: body.csrfToken ?? '',
    setCookie,
    authorizeUrl,
    callbackStatus: callback.status,
  };
}

interface PostOptions {
  cookie: string;
  csrf?: string;
  origin?: string;
  body?: unknown;
}

function post(path: string, options: PostOptions): Promise<Response> {
  const headers: Record<string, string> = {
    cookie: options.cookie,
    'content-type': 'application/json',
  };
  if (options.csrf !== undefined) headers['x-csrf-token'] = options.csrf;
  if (options.origin !== undefined) headers.origin = options.origin;
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body ?? { policy: {} }),
  });
}

describe('console API cookie session flow', () => {
  test('redirects to the IdP with PKCE and sets the hardened cookie on callback', async () => {
    const result = await login();

    expect(result.authorizeUrl.origin).toBe('https://idp.example.com');
    expect(result.authorizeUrl.searchParams.get('response_type')).toBe('code');
    expect(result.authorizeUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(result.callbackStatus).toBe(303);
    expect(result.setCookie.startsWith(`${SESSION_COOKIE_NAME}=`)).toBe(true);
    expect(result.setCookie).toMatch(new RegExp(`^${SESSION_COOKIE_NAME}=[A-Za-z0-9_-]{43};`));
    expect(result.setCookie).toContain('Path=/');
    expect(result.setCookie).toContain('HttpOnly');
    expect(result.setCookie).toContain('Secure');
    expect(result.setCookie).toContain('SameSite=Strict');
    // Data boundary: the cookie carries the id and nothing about the subject.
    expect(result.setCookie).not.toContain(subject);
    expect(result.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test('rejects an unknown state without issuing a session', async () => {
    const res = await fetch(`${base}/api/auth/callback?code=code-1&state=${'A'.repeat(43)}`, {
      redirect: 'manual',
    });
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toEqual({ error: 'unauthenticated' });
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  test('requires the cookie for the session view', async () => {
    const anonymous = await fetch(`${base}/api/session`);
    expect(anonymous.status).toBe(401);
    await expect(anonymous.json()).resolves.toEqual({ error: 'unauthenticated' });

    const forged = await fetch(`${base}/api/session`, { headers: { cookie: `${SESSION_COOKIE_NAME}=${'A'.repeat(43)}` } });
    expect(forged.status).toBe(401);
  });

  test('accepts a POST from an allowlisted origin or from no origin at all', async () => {
    const { cookie, csrfToken } = await login();

    const allowed = await post('/api/policy/validate', {
      cookie,
      csrf: csrfToken,
      origin: ALLOWED_ORIGIN,
    });
    expect(allowed.status).toBe(200);

    const curl = await post('/api/policy/validate', { cookie, csrf: csrfToken });
    expect(curl.status).toBe(200);
  });

  test('rejects a foreign origin and a missing CSRF token', async () => {
    const { cookie, csrfToken } = await login();

    const foreign = await post('/api/policy/validate', {
      cookie,
      csrf: csrfToken,
      origin: 'https://evil.example',
    });
    expect(foreign.status).toBe(403);
    await expect(foreign.json()).resolves.toEqual({ error: 'origin-rejected' });

    const noCsrf = await post('/api/policy/validate', { cookie, origin: ALLOWED_ORIGIN });
    expect(noCsrf.status).toBe(403);
    await expect(noCsrf.json()).resolves.toEqual({ error: 'csrf-invalid' });

    const nullOrigin = await post('/api/policy/validate', {
      cookie,
      csrf: csrfToken,
      origin: 'null',
    });
    expect(nullOrigin.status).toBe(403);
    await expect(nullOrigin.json()).resolves.toEqual({ error: 'origin-rejected' });
  });

  test('binds the CSRF token to its own session', async () => {
    const first = await login();
    const second = await login('bob@example.com', ['author']);
    // Every login rotates the session id.
    expect(first.cookie).not.toBe(second.cookie);

    const crossed = await post('/api/policy/validate', {
      cookie: first.cookie,
      csrf: second.csrfToken,
      origin: ALLOWED_ORIGIN,
    });
    expect(crossed.status).toBe(403);
    await expect(crossed.json()).resolves.toEqual({ error: 'csrf-invalid' });
  });

  test('revokes the session on logout and clears the cookie', async () => {
    const { cookie, csrfToken } = await login();

    const logout = await post('/api/auth/logout', {
      cookie,
      csrf: csrfToken,
      origin: ALLOWED_ORIGIN,
      body: {},
    });
    expect(logout.status).toBe(200);
    await expect(logout.json()).resolves.toEqual({ revoked: true });
    const cleared = logout.headers.get('set-cookie') ?? '';
    expect(cleared.startsWith(`${SESSION_COOKIE_NAME}=;`)).toBe(true);
    expect(cleared).toContain('Max-Age=0');

    const after = await fetch(`${base}/api/session`, { headers: { cookie } });
    expect(after.status).toBe(401);
  });

  test('needs the CSRF token for logout too', async () => {
    const { cookie } = await login();
    const res = await post('/api/auth/logout', { cookie, origin: ALLOWED_ORIGIN, body: {} });
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: 'csrf-invalid' });
  });

  test('never writes a token or request content into the audit trail', async () => {
    const as = 'audit-user@example.com';
    const { cookie, csrfToken } = await login(as, ['viewer']);

    const entries = audit.entries();
    const loginEntry = entries.filter((entry) => entry.action === 'session.login').at(-1);
    expect(loginEntry).toMatchObject({
      actor: as,
      decision: 'allow',
      route: 'GET /api/auth/callback',
    });
    expect(Object.keys(loginEntry ?? {}).sort()).toEqual([
      'action',
      'actor',
      'at',
      'decision',
      'reason',
      'route',
    ]);

    const serialized = JSON.stringify(entries);
    expect(serialized).not.toContain('code-1');
    expect(serialized).not.toContain('code_challenge');
    // The cookie id and the CSRF token never reach the trail.
    expect(serialized).not.toContain(cookie.split('=')[1]);
    expect(serialized).not.toContain(csrfToken);
  });
});
