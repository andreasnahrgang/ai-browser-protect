/**
 * OIDC client of the console API (ADR 0022 §2/§8): Authorization Code with
 * PKCE (S256), a single-use `state`, a `nonce`, and exact `iss`/`aud`/`exp`/
 * `nonce` checks on the ID token.
 *
 * The token exchange itself is injected (`OidcProvider`), so callers and tests
 * run without a network. Per OIDC Core §3.1.3.7 the signature of a token
 * received directly from the token endpoint is covered by the TLS connection
 * to the provider; the checks left here are the ones a replayed or re-addressed
 * token fails.
 *
 * Nothing here logs, stores, or returns an access or refresh token, and the
 * raw ID token never leaves this module: only the claim object does.
 */
import { createHash, randomBytes } from 'node:crypto';

export const OIDC_TRANSACTION_TTL_MS = 10 * 60 * 1000;

const MAX_PENDING_TRANSACTIONS = 1000;
const MAX_TOKEN_CHARS = 16 * 1024;
const CODE_PATTERN = /^[\x21-\x7e]{1,2048}$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface OidcConfig {
  /** Exact `iss` to require; compared as a string, never normalized. */
  issuer: string;
  clientId: string;
  redirectUri: string;
  authorizationEndpoint: string;
  /** Defaults to `openid`; add `profile`, `email`, or the provider's groups scope. */
  scope?: string;
}

export interface TokenExchangeInput {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}

export interface OidcProvider {
  /** Exchange the code for a token set at the token endpoint; null on failure. */
  exchangeCode(input: TokenExchangeInput): Promise<{ idToken: string } | null>;
}

/** Verified ID-token claims. Only `sub`, `groups`, `iss`, `aud`, `exp`, `nonce` are read. */
export type IdTokenClaims = Record<string, unknown>;

export interface OidcClient {
  /** Authorization URL plus the state the callback must present. */
  beginLogin(now?: number): { url: string; state: string };
  /** Validate state, exchange the code, verify the claims. Claims or null. */
  completeLogin(input: { code: unknown; state: unknown }, now?: number): Promise<IdTokenClaims | null>;
}

function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function configString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new TypeError(`oidc ${name} is invalid`);
  }
  return value;
}

/** Fail closed on a non-TLS endpoint: the console runs behind TLS (ADR 0022 §6). */
function configUrl(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    throw new TypeError(`oidc ${name} is invalid`);
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError(`oidc ${name} is invalid`);
  }
  if (url.protocol !== 'https:') throw new TypeError(`oidc ${name} must be https`);
  return value;
}

export interface PkcePair {
  verifier: string;
  challenge: string;
}

/** RFC 7636 verifier (43 base64url chars) and its S256 challenge. */
export function createPkcePair(): PkcePair {
  const verifier = randomToken();
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

/** Decode the payload of a compact JWS without trusting it. */
export function decodeIdTokenClaims(idToken: unknown): IdTokenClaims | null {
  if (typeof idToken !== 'string' || idToken.length === 0 || idToken.length > MAX_TOKEN_CHARS) {
    return null;
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  return isRecord(payload) ? payload : null;
}

export interface IdTokenCheck {
  claims: unknown;
  issuer: string;
  clientId: string;
  nonce: string;
  /** Epoch milliseconds. */
  now?: number;
}

/** Exact `iss`, exact `aud` (string or member), future `exp`, equal `nonce`, present `sub`. */
export function idTokenClaimsValid(check: IdTokenCheck): boolean {
  const { claims, issuer, clientId, nonce } = check;
  if (!isRecord(claims)) return false;
  if (typeof issuer !== 'string' || issuer.length === 0) return false;
  if (typeof clientId !== 'string' || clientId.length === 0) return false;
  if (typeof nonce !== 'string' || nonce.length === 0) return false;

  if (claims.iss !== issuer) return false;

  const audience = claims.aud;
  if (audience !== clientId && !(Array.isArray(audience) && audience.includes(clientId))) return false;

  const exp = claims.exp;
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp * 1000 <= (check.now ?? Date.now())) {
    return false;
  }

  if (claims.nonce !== nonce) return false;
  return typeof claims.sub === 'string' && claims.sub.length > 0;
}

interface PendingLogin {
  nonce: string;
  codeVerifier: string;
  expiresAt: number;
}

export function createOidcClient(config: OidcConfig, provider: OidcProvider): OidcClient {
  if (!provider || typeof provider.exchangeCode !== 'function') {
    throw new TypeError('oidc provider is invalid');
  }
  const issuer = configString(config?.issuer, 'issuer');
  const clientId = configString(config?.clientId, 'clientId');
  const redirectUri = configUrl(config?.redirectUri, 'redirectUri');
  const authorizationEndpoint = configUrl(config?.authorizationEndpoint, 'authorizationEndpoint');
  const scope = config?.scope === undefined ? 'openid' : configString(config.scope, 'scope');
  const pending = new Map<string, PendingLogin>();

  return {
    beginLogin(now = Date.now()) {
      for (const [state, login] of pending) if (login.expiresAt <= now) pending.delete(state);
      if (pending.size >= MAX_PENDING_TRANSACTIONS) throw new Error('oidc transaction table is full');

      const state = randomToken();
      const nonce = randomToken();
      const { verifier, challenge } = createPkcePair();
      const url = new URL(authorizationEndpoint);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', scope);
      url.searchParams.set('state', state);
      url.searchParams.set('nonce', nonce);
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      pending.set(state, { nonce, codeVerifier: verifier, expiresAt: now + OIDC_TRANSACTION_TTL_MS });
      return { url: url.toString(), state };
    },

    async completeLogin(input, now = Date.now()) {
      const state = input?.state;
      const code = input?.code;
      if (typeof state !== 'string' || !TOKEN_PATTERN.test(state)) return null;
      const login = pending.get(state);
      if (!login) return null;
      // Single use, success or failure, so a replayed callback finds nothing.
      pending.delete(state);
      if (login.expiresAt <= now) return null;
      if (typeof code !== 'string' || !CODE_PATTERN.test(code)) return null;

      let exchanged: { idToken: string } | null;
      try {
        exchanged = await provider.exchangeCode({ code, codeVerifier: login.codeVerifier, redirectUri });
      } catch {
        return null;
      }
      const claims = decodeIdTokenClaims(exchanged?.idToken);
      if (!claims) return null;
      return idTokenClaimsValid({ claims, issuer, clientId, nonce: login.nonce, now }) ? claims : null;
    },
  };
}
