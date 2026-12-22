/**
 * Local dev harness for the administration console (ADR 0022, local test only).
 *
 * Process 1: console-api on http://127.0.0.1:8787 (compiled from src/console-api).
 * Process 2: TLS front on https://localhost:8443 — production shape: it serves
 * the static console-web build, proxies /api to the API, and plays a mock IdP
 * on /authorize. /authorize shows an identity picker first; the chosen subject
 * is minted into the token by the injected OidcProvider (no network), like in
 * tests/console-api.
 *
 * Identities: alice (author), bob (reviewer), carol (approver), dave (publisher)
 * — one role each, so the full four-eyes chain can be driven end to end — plus
 * demo-admin with all six roles to demonstrate four-eyes rejections.
 * Publish fails closed: no console-signer process is attached (by design).
 * The rule lifecycle ledger is seeded in memory from the AN-Consult tenant file.
 *
 * Bootstrap on first start: compiles console-api into scripts/console-dev/.compiled
 * and generates a self-signed localhost certificate (openssl required).
 */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { execSync } = require('node:child_process');

const REPO = path.join(__dirname, '..', '..');
const DIST = path.join(REPO, 'console-web', 'dist');
const COMPILED = path.join(__dirname, '.compiled');
const KEY = path.join(__dirname, 'localhost-key.pem');
const CERT = path.join(__dirname, 'localhost-cert.pem');

const ORIGIN = 'https://localhost:8443';
const ISSUER = ORIGIN;
const CLIENT_ID = 'console-web';
const API_PORT = 8787;
const FRONT_PORT = 8443;

const IDENTITIES = [
  { sub: 'alice', label: 'Autorin (author) — Entwürfe anlegen', groups: ['viewer', 'author'] },
  { sub: 'bob', label: 'Reviewer (reviewer) — Entwürfe begutachten', groups: ['viewer', 'reviewer'] },
  { sub: 'carol', label: 'Approver (approver) — Entwürfe freigeben', groups: ['viewer', 'approver'] },
  { sub: 'dave', label: 'Publisher (publisher) — Bundles veröffentlichen', groups: ['viewer', 'publisher'] },
  {
    sub: 'demo-admin',
    label: 'alle Rollen — Vier-Augen-Ablehnungen zeigen',
    groups: ['viewer', 'author', 'reviewer', 'approver', 'publisher', 'admin'],
  },
];

function bootstrap() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('[console-dev] console-web/dist fehlt. Erst bauen: cd console-web && npm install && npm run build');
    process.exit(1);
  }
  const serverJs = path.join(COMPILED, 'console-api', 'server.js');
  if (!fs.existsSync(serverJs)) {
    console.log('[console-dev] kompiliere console-api (einmalig) nach scripts/console-dev/.compiled …');
    try {
      execSync(
        `npx tsc src/console-api/server.ts --outDir ${JSON.stringify(COMPILED)} --module commonjs --moduleResolution node --target es2022 --esModuleInterop --skipLibCheck`,
        { cwd: REPO, stdio: 'inherit' },
      );
    } catch {
      // tsc reports known CLI-context type errors (fleet-status.ts, managed-policy.ts)
      // but still emits JavaScript; the existence check below is the real gate.
    }
    if (!fs.existsSync(serverJs)) {
      console.error('[console-dev] console-api konnte nicht kompiliert werden.');
      process.exit(1);
    }
  }
  if (!fs.existsSync(KEY) || !fs.existsSync(CERT)) {
    console.log('[console-dev] erzeuge selbstsigniertes localhost-Zertifikat (30 Tage) …');
    execSync(
      `openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1" -keyout ${JSON.stringify(KEY)} -out ${JSON.stringify(CERT)}`,
    );
  }
}

bootstrap();

const {
  startConsoleApi,
  createSessionStore,
  createOidcClient,
  createMemoryAuditHook,
} = require(path.join(COMPILED, 'console-api', 'server.js'));

/** code -> { nonce, sub, groups }, filled by the mock IdP, read by the exchange. */
const codeToIdentity = new Map();

const provider = {
  async exchangeCode(input) {
    const entry = codeToIdentity.get(input.code);
    if (!entry) return null;
    codeToIdentity.delete(input.code);
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const idToken = `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
      iss: ISSUER,
      aud: CLIENT_ID,
      exp: Math.floor(Date.now() / 1000) + 300,
      nonce: entry.nonce,
      sub: entry.sub,
      groups: entry.groups,
    })}.local-dev-signature`;
    return { idToken };
  },
};

// Seed the in-memory ledger with the AN-Consult four-eyes history.
let ledger;
try {
  ledger = JSON.parse(
    fs.readFileSync(path.join(REPO, 'examples/tenants/an-consult/rules.json.lifecycle.json'), 'utf8'),
  );
} catch {
  ledger = undefined;
}

const apiPromise = startConsoleApi({
  port: API_PORT,
  sessions: createSessionStore(),
  oidc: createOidcClient(
    {
      issuer: ISSUER,
      clientId: CLIENT_ID,
      redirectUri: `${ORIGIN}/api/auth/callback`,
      authorizationEndpoint: `${ORIGIN}/authorize`,
    },
    provider,
  ),
  allowedOrigins: [ORIGIN],
  ledger,
  audit: createMemoryAuditHook(),
  postLoginUrl: '/',
});

function proxy(req, res) {
  const upstream = http.request(
    {
      host: '127.0.0.1',
      port: API_PORT,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, host: `localhost:${API_PORT}` },
    },
    (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers);
      up.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('bad gateway');
  });
  req.pipe(upstream);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
  '.woff2': 'font/woff2',
};

function serveStatic(pathname, res) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(DIST, rel));
  if (!file.startsWith(DIST)) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      fs.readFile(path.join(DIST, 'index.html'), (err2, html) => {
        if (err2) {
          res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
          return;
        }
        res.writeHead(200, { 'content-type': TYPES['.html'] }).end(html);
      });
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(data);
  });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Identity picker served by the mock IdP; links preserve the authorize query. */
function authorizePage(url) {
  const links = IDENTITIES.map((identity) => {
    const qs = new URLSearchParams(url.searchParams);
    qs.set('chosen', identity.sub);
    return `<a class="id" href="/authorize?${qs.toString()}"><span class="name">${escapeHtml(identity.sub)}</span><span class="role">${escapeHtml(identity.label)}</span></a>`;
  }).join('\n');
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Privacy Guardrail — Dev-IdP: Identität wählen</title>
<style>
  body { font-family: system-ui, sans-serif; background:#f6f7f9; color:#1c2430; display:flex; min-height:100vh; align-items:center; justify-content:center; margin:0; }
  .box { background:#fff; border:1px solid #d8dee8; border-radius:12px; padding:32px; max-width:560px; }
  h1 { font-size:18px; margin:0 0 8px; }
  p.note { font-size:13px; color:#5a6675; margin:0 0 24px; }
  a.id { display:flex; justify-content:space-between; gap:16px; text-decoration:none; color:#1c2430; padding:12px 16px; border:1px solid #d8dee8; border-radius:8px; margin-bottom:8px; }
  a.id:hover { border-color:#3b6ea5; background:#eef4fb; }
  .name { font-weight:600; }
  .role { color:#5a6675; font-size:13px; }
  footer { font-size:12px; color:#8a93a3; margin-top:16px; }
</style>
</head>
<body>
<div class="box">
<h1>Lokaler Dev-IdP — Identität wählen</h1>
<p class="note">Mock-Identitätsanbieter für die lokale Konsole (kein Produktbestandteil). Die Auswahl bestimmt Akteur und Rollen dieser Anmeldung.</p>
${links}
<footer>ADR 0022 · Authorization Code + PKCE gegen lokalen Mock · nur Testdaten</footer>
</div>
</body>
</html>`;
}

async function main() {
  await apiPromise;

  const front = https.createServer(
    {
      key: fs.readFileSync(KEY),
      cert: fs.readFileSync(CERT),
    },
    (req, res) => {
      const url = new URL(req.url ?? '/', ORIGIN);
      if (req.method === 'GET' && url.pathname === '/authorize') {
        const chosen = url.searchParams.get('chosen');
        const identity = IDENTITIES.find((candidate) => candidate.sub === chosen);
        if (!identity) {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(authorizePage(url));
          return;
        }
        const state = url.searchParams.get('state') ?? '';
        const nonce = url.searchParams.get('nonce') ?? '';
        const code = randomBytes(24).toString('base64url');
        codeToIdentity.set(code, { nonce, sub: identity.sub, groups: identity.groups });
        res.writeHead(302, {
          location: `/api/auth/callback?code=${code}&state=${encodeURIComponent(state)}`,
          'cache-control': 'no-store',
        });
        res.end();
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        proxy(req, res);
        return;
      }
      serveStatic(url.pathname, res);
    },
  );

  front.listen(FRONT_PORT, () => {
    console.log(
      `[console-dev] api http://127.0.0.1:${API_PORT} | console ${ORIGIN} | Identitäten: ${IDENTITIES.map((i) => i.sub).join(', ')}`,
    );
  });
}

main().catch((error) => {
  console.error('[console-dev] startup failed:', error?.message ?? error);
  process.exit(1);
});
