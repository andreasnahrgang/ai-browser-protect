/**
 * HTTP plumbing for the console API (ADR 0022, step 3.2b): JSON responses with
 * security headers, bounded body reads, and a fixed-window rate limiter.
 *
 * No request text, body, header value, or error detail is ever logged or
 * echoed. Node's JSON.parse errors quote the payload, so a parse failure
 * becomes a fixed 400 instead of a message.
 */
import { timingSafeEqual } from 'node:crypto';
import type * as http from 'node:http';

export const DEFAULT_MAX_BODY_BYTES = 64 * 1024;
export const DEFAULT_RATE_LIMIT = { max: 60, windowMs: 60_000 } as const;

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`http ${status}`);
    this.name = 'HttpError';
  }
}

// API responses are never rendered as documents and never framed. No CORS
// header is set anywhere: the browser may not read a cross-origin response.
const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-security-policy':
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-resource-policy': 'same-origin',
  'cache-control': 'no-store',
};

/** Apply every security header. Called for successes and failures alike. */
export function applySecurityHeaders(res: http.ServerResponse): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
}

export function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  headers?: Readonly<Record<string, string>>,
): void {
  const data = JSON.stringify(body) ?? 'null';
  applySecurityHeaders(res);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
    ...headers,
  });
  res.end(data);
}

/** Read a body with a hard byte cap. The declared length is checked first. */
export function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => reject(new HttpError(400)));
  });
}

function isJsonContentType(value: string | undefined): boolean {
  return typeof value === 'string' && /^application\/json\s*(;|$)/i.test(value);
}

/**
 * Parse a JSON object body. 415 for a foreign media type, 413 above the cap,
 * 400 for anything that is not a single JSON object.
 */
export async function readJsonObject(
  req: http.IncomingMessage,
  limit: number = DEFAULT_MAX_BODY_BYTES,
): Promise<Record<string, unknown>> {
  if (!isJsonContentType(req.headers['content-type'])) throw new HttpError(415);
  const raw = await readBody(req, limit);
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new HttpError(400);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400);
  return value as Record<string, unknown>;
}

/** Constant-time comparison for the per-session CSRF token. */
export function equalsSecret(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface RateLimiter {
  /** Retry-After in seconds when the caller is over budget, otherwise null. */
  take(key: string, now?: number): number | null;
}

/** In-memory fixed window per key. Enough for one local console API process. */
export function createRateLimiter(options: { max: number; windowMs: number }): RateLimiter {
  const max = Number.isInteger(options.max) && options.max > 0 ? options.max : DEFAULT_RATE_LIMIT.max;
  const windowMs = options.windowMs > 0 ? options.windowMs : DEFAULT_RATE_LIMIT.windowMs;
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return {
    take(key, now = Date.now()) {
      // shortcut: unauthenticated floods can grow the map, so it is dropped
      // wholesale instead of evicted per key; replace with an LRU if the
      // console ever faces untrusted traffic.
      if (buckets.size > 10_000) buckets.clear();
      const bucket = buckets.get(key);
      if (!bucket || now >= bucket.resetAt) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return null;
      }
      bucket.count += 1;
      if (bucket.count <= max) return null;
      return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    },
  };
}
