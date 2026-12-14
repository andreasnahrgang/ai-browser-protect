/**
 * Console API server (ADR 0022, step 3.2b): one node:http process that owns
 * AuthN/AuthZ, the lifecycle, and metadata-only views.
 *
 * This module is transport only: rate limit, URL/body parsing, the OIDC login
 * and callback redirects, session resolution from the cookie (or the injected
 * authenticator), and JSON responses with security headers. Every
 * authorization decision happens in `routes.ts`, so this file has no role
 * matrix and no core calls.
 *
 * Nothing here logs a request: no path, no body, no header value, no error
 * message (those can quote the payload). The start line carries host and port
 * only.
 */
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';

import type { RuleLifecycleLedger } from '../console-core/lifecycle-core';
import type { FleetStatusSnapshot } from '../shared/fleet-status';
import type { Authenticator, ConsoleSession } from './auth';
import { createFileAuditHook, createMemoryAuditHook, type MemoryAuditHook } from './audit';
import {
  DEFAULT_MAX_BODY_BYTES,
  DEFAULT_RATE_LIMIT,
  HttpError,
  createRateLimiter,
  readJsonObject,
  sendJson,
} from './http';
import type { OidcClient } from './oidc';
import { createLedgerStore, type LedgerStore } from './persist';
import { createConsoleRouter } from './routes';
import type { SignerClient } from './signer';
import {
  readSessionCookie,
  sessionCookie,
  type SessionStore,
  type StoredSession,
} from './session';

export interface ConsoleApiOptions {
  /** Injected OIDC boundary for header-driven deployments; cookie sessions win when set. */
  authenticator?: Authenticator;
  /** Cookie session store (ADR 0022 §2); enables cookie session resolution and logout. */
  sessions?: SessionStore;
  /** OIDC client; with `sessions` it enables the login and callback redirects. */
  oidc?: OidcClient;
  /** Exact console-web origins allowed to send a POST. */
  allowedOrigins?: readonly string[];
  /** Browser target after a successful callback; defaults to `/`. */
  postLoginUrl?: string;
  port?: number;
  host?: string;
  maxBodyBytes?: number;
  rateLimit?: { max: number; windowMs: number };
  fleet?: readonly FleetStatusSnapshot[];
  ledger?: RuleLifecycleLedger;
  audit?: MemoryAuditHook;
  /**
   * Metadata directory for the JSONL ledger and audit trail (ADR 0022 §6).
   * Without it both stay in memory, which is only suitable for tests.
   */
  persistence?: { directory: string };
  /** Separate console-signer process; without it a publish fails closed. */
  signer?: SignerClient;
  /** Key id the signer must answer with. */
  signerKeyId?: string;
}

const BASE_URL = 'http://console.invalid';
const LOGIN_PATH = '/api/auth/login';
const CALLBACK_PATH = '/api/auth/callback';
const LOGOUT_PATH = '/api/auth/logout';

function headerValue(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Only a same-origin path or an https URL may be a redirect target; anything
 * else (including a header-injection attempt) falls back to `/`.
 */
function redirectTarget(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return '/';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    if (new URL(value).protocol === 'https:') return value;
  } catch {
    // fall through
  }
  return '/';
}

/** Fixed status messages: an error body never carries request content. */
function errorBody(status: number): { error: string } {
  if (status === 413) return { error: 'payload-too-large' };
  if (status === 415) return { error: 'unsupported-media-type' };
  if (status === 400) return { error: 'bad-request' };
  return { error: 'internal-error' };
}

export function createConsoleServer(options: ConsoleApiOptions): http.Server {
  const persistence = options.persistence;
  const audit = options.audit
    ?? (persistence ? createFileAuditHook(persistence) : createMemoryAuditHook());
  const router = createConsoleRouter({
    audit,
    fleet: options.fleet,
    ledger: options.ledger,
    ledgerStore: persistence ? createLedgerStore(persistence.directory) : undefined,
    signer: options.signer,
    signerKeyId: options.signerKeyId,
    allowedOrigins: options.allowedOrigins,
    sessions: options.sessions,
  });
  const limiter = createRateLimiter(options.rateLimit ?? DEFAULT_RATE_LIMIT);
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const sessions = options.sessions;
  const oidc = options.oidc;
  const postLoginUrl = redirectTarget(options.postLoginUrl);

  /** Cookie session when a store is configured, otherwise the injected authenticator. */
  const resolveRequestSession = async (
    req: http.IncomingMessage,
  ): Promise<{ session: ConsoleSession; id?: string } | null> => {
    if (sessions) return sessions.resolve(readSessionCookie(headerValue(req.headers.cookie)));
    if (!options.authenticator) return null;
    const session = await options.authenticator.authenticate(req);
    return session ? { session } : null;
  };

  const handle = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
    const retryAfter = limiter.take(req.socket.remoteAddress ?? 'unknown');
    if (retryAfter !== null) {
      res.setHeader('retry-after', String(retryAfter));
      sendJson(res, 429, { error: 'rate-limited' });
      return;
    }

    const url = new URL(req.url ?? '/', BASE_URL);
    const method = (req.method ?? 'GET').toUpperCase();

    if (oidc && sessions) {
      if (method === 'GET' && url.pathname === LOGIN_PATH) {
        const { url: target } = oidc.beginLogin();
        res.writeHead(302, { location: target, 'cache-control': 'no-store' });
        res.end();
        return;
      }

      if (method === 'GET' && url.pathname === CALLBACK_PATH) {
        const claims = await oidc.completeLogin({
          code: url.searchParams.get('code'),
          state: url.searchParams.get('state'),
        });
        const stored = claims ? sessions.issue(claims) : null;
        // Metadata only; a failed callback stays a fixed token.
        audit.record({
          at: Date.now(),
          actor: stored ? stored.session.actor.id : 'anonymous',
          action: 'session.login',
          decision: stored ? 'allow' : 'deny',
          reason: stored ? 'ok' : 'unauthenticated',
          route: `GET ${CALLBACK_PATH}`,
        });
        if (!stored) {
          sendJson(res, 401, { error: 'unauthenticated' });
          return;
        }
        res.writeHead(303, {
          location: postLoginUrl,
          'set-cookie': sessionCookie(stored.id),
          'cache-control': 'no-store',
        });
        res.end();
        return;
      }
    }

    // Logout is body-less; every other POST must carry one JSON object.
    const body =
      method === 'POST' && url.pathname !== LOGOUT_PATH
        ? await readJsonObject(req, maxBodyBytes)
        : undefined;
    const resolved = await resolveRequestSession(req);

    const result = await router({
      method,
      path: url.pathname,
      query: url.searchParams,
      body,
      session: resolved?.session ?? null,
      sessionId: resolved?.id,
      csrfToken: headerValue(req.headers['x-csrf-token']),
      origin: headerValue(req.headers.origin),
    });
    sendJson(res, result.status, result.body, result.headers);
  };

  return http.createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => {
      const status = error instanceof HttpError ? error.status : 500;
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, status, errorBody(status));
      // Stop reading an oversized body: respond, flush, then drop the socket.
      if (status === 413) res.once('finish', () => req.destroy());
    });
  });
}

export async function startConsoleApi(options: ConsoleApiOptions): Promise<http.Server> {
  const host = options.host ?? '127.0.0.1';
  const server = createConsoleServer(options);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const { port } = server.address() as AddressInfo;
  // Metadata only; request content never reaches a log.
  console.error(JSON.stringify({ level: 'info', msg: 'console_api_listening', host, port }));
  return server;
}

export { createConsoleRouter, authorize } from './routes';
export { createFileAuditHook, createMemoryAuditHook, normalizeAuditEntry } from './audit';
export { createJsonlLog, createLedgerStore, FileLockError, LedgerConflictError, writeFileAtomic } from './persist';
export {
  createProcessSignerClient,
  parseSignerSignature,
  SignerError,
  SIGNER_KEY_ID_PATTERN,
} from './signer';
export { sessionFromClaims, isSessionExpired, CONSOLE_SESSION_TTL_MS } from './auth';
export {
  SESSION_COOKIE_NAME,
  clearedSessionCookie,
  createSessionStore,
  readSessionCookie,
  sessionCookie,
} from './session';
export { createOidcClient } from './oidc';
export type { ApiRequest, ApiResult, ConsoleRouter, RouterOptions } from './routes';
export type { AuditEntry, AuditSink, MemoryAuditHook } from './audit';
export type { Authenticator, ConsoleSession } from './auth';
export type { JsonlLog, LedgerStore } from './persist';
export type { SignerClient, SignerRequest, SignerSignature } from './signer';
export type { SessionStore, StoredSession } from './session';
export type { IdTokenClaims, OidcClient, OidcConfig, OidcProvider, TokenExchangeInput } from './oidc';
