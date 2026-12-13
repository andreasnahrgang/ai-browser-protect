/**
 * V4 gateway detection service (spike, regex-only).
 *
 * HTTP wrapper around the same WASM engine host the MCP server uses. It is
 * stateless: request text is never logged or persisted, responses carry
 * metadata only (type, offsets, score, source) or placeholder-redacted text.
 *
 * NER is optional and injected: `ner: 'fixture'` (PG_GATEWAY_NER=fixture)
 * wires the fixture provider, `ner: 'transformers'` wires the real
 * Transformers.js provider against on-disk assets under
 * PG_GATEWAY_ASSET_ROOT (models/ + vendor/onnxruntime-web/), and tests can
 * pass any NerProvider. Without a provider `/v1/ready` reports `ner: false`
 * and only regex/company-rule detection runs.
 */
import * as http from 'node:http';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';

import { CircuitBreaker, type CircuitBreakerOptions } from './circuit-breaker';

import { detectPii, isEngineReady } from '../../mcp-server/src/engine';
import { byteSpansToUtf16 } from '../../mcp-server/src/findings';
import { redactText } from '../../mcp-server/src/redact';
import { createFixtureNerProvider } from '../../src/offscreen/ner/fixtures';
import { createTransformersNerProvider } from '../../src/offscreen/ner/transformers-provider';
import type { NerProvider } from '../../src/offscreen/ner/types';
import { codePointIndexToUtf16, utf16IndexToCodePoint } from '../../src/shared/text-offsets';
import { SseRestoringTransformer } from './sse-restorer';
import { PlaceholderStreamRestorer } from './stream-restorer';
import { createGatewayAuditEmitter } from './audit-emitter';
import { scanMcpHookInput } from './mcp-hooks';
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';
import { MappingVault, type MappingVaultOptions } from './vault';

const VERSION = '0.1.0-spike';
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** Regex-only detection for now: NER is not wired into the service yet. */
const REGEX_ONLY = { ner_enabled: false, ner_provider: 'off' } as DetectionOptions;

/** PGE entity type → Presidio entity type. Unknown types pass through. */
const PRESIDIO_ENTITY: Record<string, string> = {
  EMAIL: 'EMAIL_ADDRESS',
  PHONE: 'PHONE_NUMBER',
  CREDIT_CARD: 'CREDIT_CARD',
  IP_ADDRESS: 'IP_ADDRESS',
  SSN: 'US_SSN',
  IBAN: 'IBAN_CODE',
  PERSON: 'PERSON',
  ORGANIZATION: 'ORGANIZATION',
  LOCATION: 'LOCATION',
  DATE: 'DATE_TIME',
};

export function toPresidioEntity(entityType: string): string {
  return PRESIDIO_ENTITY[entityType] ?? entityType;
}

/**
 * Metadata-only finding. `start`/`end` are UTF-16 code units (JS slicing),
 * `start_char`/`end_char` Unicode code points (Presidio semantics) and
 * `start_byte`/`end_byte` UTF-8 bytes (engine-native).
 */
export interface RawFinding {
  entity_type: string;
  start: number;
  end: number;
  start_char: number;
  end_char: number;
  start_byte: number;
  end_byte: number;
  score: number;
  source: string;
}

/** Runs detection and normalizes byte offsets to UTF-16. Never returns values. */
/** Regex/company-rule spans win over overlapping NER spans. */
function mergeSpans(regexSpans: PiiSpan[], nerSpans: PiiSpan[]): PiiSpan[] {
  const overlaps = (a: PiiSpan, b: PiiSpan): boolean => a.start < b.end && b.start < a.end;
  const extra = nerSpans.filter((span) => !regexSpans.some((regex) => overlaps(regex, span)));
  return [...regexSpans, ...extra].sort((a, b) => a.start - b.start);
}

/** Detection seam: regex/company rules plus optional NER, merged once. */
function detectorFor(
  nerProvider: NerProvider | null
): (text: string, options?: DetectionOptions) => Promise<PiiSpan[]> {
  if (!nerProvider) return detectPii;
  return async (text, options) =>
    mergeSpans(await detectPii(text, options), await nerProvider.detect(text));
}

export async function analyzeText(
  text: string,
  options: DetectionOptions = REGEX_ONLY,
  nerProvider: NerProvider | null = null
): Promise<RawFinding[]> {
  const spans = await detectorFor(nerProvider)(text, options);
  const units = byteSpansToUtf16(text, spans);
  return spans.flatMap((span, index) => {
    const at = units[index];
    if (!at) return [];
    return [
      {
        entity_type: span.entity_type,
        start: at.start,
        end: at.end,
        start_char: utf16IndexToCodePoint(text, at.start),
        end_char: utf16IndexToCodePoint(text, at.end),
        start_byte: span.start,
        end_byte: span.end,
        score: Math.round(span.score * 1000) / 1000,
        source: span.source,
      },
    ];
  });
}

export interface PresidioAnalyzerResult {
  entity_type: string;
  start: number;
  end: number;
  score?: number;
}

export interface PresidioAnonymizeItem {
  start: number;
  end: number;
  entity_type: string;
  operator: string;
  text: string;
}

/**
 * Presidio-style anonymization over character offsets. Findings are applied
 * back to front; overlapping results are skipped instead of corrupting text.
 */
export function anonymizePresidio(
  text: string,
  results: PresidioAnalyzerResult[],
  operatorFor: (entityType: string) => 'replace' | 'mask' | 'redact' = () => 'replace',
  maskChar = '*',
  maskCharFor?: (entityType: string) => string
): { text: string; items: PresidioAnonymizeItem[] } {
  const applied: PresidioAnonymizeItem[] = [];
  let out = text;
  const sorted = results
    .filter((r) => r.start >= 0 && r.end <= text.length && r.end > r.start)
    .sort((a, b) => b.start - a.start);

  for (const result of sorted) {
    if (applied.some((item) => result.start < item.end && result.end > item.start)) continue;
    const operator = operatorFor(result.entity_type);
    let replacement: string;
    if (operator === 'mask') {
      const char = maskCharFor?.(result.entity_type) ?? maskChar;
      replacement = char.repeat(result.end - result.start);
    } else if (operator === 'redact') {
      replacement = '';
    } else {
      replacement = `<${result.entity_type}>`;
    }
    out = out.slice(0, result.start) + replacement + out.slice(result.end);
    applied.push({
      start: result.start,
      end: result.end,
      entity_type: result.entity_type,
      operator,
      text: replacement,
    });
  }
  return { text: out, items: applied.reverse() };
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`http ${status}`);
  }
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(data),
  });
  res.end(data);
}

function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > limit) {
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

function authorized(req: http.IncomingMessage, token: string | undefined): boolean {
  if (!token) return true;
  const header = req.headers.authorization ?? '';
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function parseObject(body: string): Record<string, unknown> {
  if (!body) return {};
  const value: unknown = JSON.parse(body);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new HttpError(400);
  return value as Record<string, unknown>;
}

interface Metrics {
  count: number;
  ms: number;
}

const metrics = new Map<string, Metrics>();

function recordMetric(route: string, status: number, ms: number): void {
  const key = `${route}|${status}`;
  const entry = metrics.get(key) ?? { count: 0, ms: 0 };
  entry.count += 1;
  entry.ms += ms;
  metrics.set(key, entry);
}

function renderMetrics(): string {
  const lines: string[] = [];
  for (const [key, entry] of metrics) {
    const [route, status] = key.split('|');
    const labels = `route="${route}",status="${status}"`;
    lines.push(`pg_gateway_requests_total{${labels}} ${entry.count}`);
    lines.push(`pg_gateway_request_duration_ms_sum{${labels}} ${entry.ms}`);
  }
  return `${lines.join('\n')}\n`;
}

function requireText(body: Record<string, unknown>): string {
  if (typeof body.text !== 'string') throw new HttpError(400);
  return body.text;
}

async function routeRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  token: string | undefined,
  maxBodyBytes: number,
  nerProvider: NerProvider | null,
  vault: MappingVault | null,
  tenantId: string,
  breaker: CircuitBreaker
): Promise<void> {
  const route = `${req.method} ${(req.url ?? '/').split('?')[0]}`;

  if (route === 'GET /v1/health') {
    return json(res, 200, { status: 'ok', variant: 'gateway', version: VERSION });
  }
  if (route === 'GET /v1/ready') {
    return json(res, 200, {
      ready: true,
      engine: isEngineReady() ? 'loaded' : 'lazy',
      degraded: breaker.isOpen(),
      ner: Boolean(nerProvider),
    });
  }
  if (route === 'GET /metrics') {
    const body = renderMetrics();
    res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4', 'content-length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }
  if (!route.startsWith('POST ')) {
    return json(res, 404, { error: 'not found' });
  }
  if (!authorized(req, token)) {
    return json(res, 401, { error: 'unauthorized' });
  }

  // Must run before the shared JSON body parse: this route consumes raw text.
  if (route === 'POST /v1/restore/stream') {
    if (!vault) return json(res, 503, { error: 'vault is not configured' });
    const mappingId =
      new URL(req.url ?? '/', 'http://localhost').searchParams.get('mapping_id') ?? '';
    if (!mappingId) return json(res, 400, { error: 'mapping_id is required' });
    const mapping = vault.resolve(mappingId, tenantId);
    if (!mapping) return json(res, 404, { error: 'mapping not found or expired' });
    const restorer = new PlaceholderStreamRestorer(new Map(Object.entries(mapping)));
    const decoder = new StringDecoder('utf8');
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    await new Promise<void>((resolve) => {
      req.on('data', (chunk: Buffer) => {
        const restoredChunk = restorer.push(decoder.write(chunk));
        if (restoredChunk) res.write(restoredChunk);
      });
      req.on('end', () => {
        res.end(restorer.push(decoder.end()) + restorer.flush());
        resolve();
      });
      req.on('error', () => {
        res.destroy();
        resolve();
      });
    });
    return;
  }

  if (route === 'POST /v1/restore/sse') {
    if (!vault) return json(res, 503, { error: 'vault is not configured' });
    const mappingId =
      new URL(req.url ?? '/', 'http://localhost').searchParams.get('mapping_id') ?? '';
    if (!mappingId) return json(res, 400, { error: 'mapping_id is required' });
    const mapping = vault.resolve(mappingId, tenantId);
    if (!mapping) return json(res, 404, { error: 'mapping not found or expired' });
    const restorer = new SseRestoringTransformer(new Map(Object.entries(mapping)));
    const decoder = new StringDecoder('utf8');
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    await new Promise<void>((resolve) => {
      req.on('data', (chunk: Buffer) => {
        const restoredChunk = restorer.push(decoder.write(chunk));
        if (restoredChunk) res.write(restoredChunk);
      });
      req.on('end', () => {
        res.end(restorer.push(decoder.end()) + restorer.flush());
        resolve();
      });
      req.on('error', () => {
        res.destroy();
        resolve();
      });
    });
    return;
  }

  if (route === 'POST /v1/mcp/scan') {
    const body = parseObject(await readBody(req, maxBodyBytes));
    if (body.phase !== 'request' && body.phase !== 'response') {
      return json(res, 400, { error: 'bad request' });
    }
    const result = await scanMcpHookInput(
      {
        phase: body.phase,
        tool: typeof body.tool === 'string' ? body.tool : undefined,
        payload: body.payload,
      },
      { detect: detectorFor(nerProvider) }
    );
    return json(res, 200, result);
  }

  const body = parseObject(await readBody(req, maxBodyBytes));

  if (route === 'POST /v1/analyze') {
    const text = requireText(body);
    const allow = Array.isArray(body.entities) ? body.entities.filter((e): e is string => typeof e === 'string') : null;
    const findings = (await analyzeText(text, REGEX_ONLY, nerProvider)).filter(
      (f) => !allow || allow.includes(f.entity_type)
    );
    return json(res, 200, { findings, count: findings.length });
  }

  if (route === 'POST /v1/anonymize') {
    const text = requireText(body);
    const mapping: Record<string, string> = {};
    const result = await redactText(
      text,
      REGEX_ONLY,
      detectorFor(nerProvider),
      (placeholder, value) => {
        mapping[placeholder] = value;
      }
    );
    const mappingId =
      vault && Object.keys(mapping).length > 0 ? vault.store(tenantId, mapping) : undefined;
    return json(res, 200, {
      text: result.text,
      replaced: result.replaced,
      by_type: result.by_type,
      ...(mappingId ? { mapping_id: mappingId } : {}),
    });
  }
  if (route === 'POST /v1/restore') {
    if (!vault) return json(res, 503, { error: 'vault is not configured' });
    const text = requireText(body);
    const mappingId = typeof body.mapping_id === 'string' ? body.mapping_id : '';
    if (!mappingId) return json(res, 400, { error: 'mapping_id is required' });
    const mapping = vault.resolve(mappingId, tenantId);
    if (!mapping) return json(res, 404, { error: 'mapping not found or expired' });
    let restored = text;
    for (const [placeholder, value] of Object.entries(mapping)) {
      restored = restored.split(placeholder).join(value);
    }
    return json(res, 200, { text: restored, restored: Object.keys(mapping).length });
  }

  if (route === 'POST /analyze') {
    const text = requireText(body);
    const allow = Array.isArray(body.entities)
      ? new Set(body.entities.filter((e): e is string => typeof e === 'string'))
      : null;
    const threshold = typeof body.score_threshold === 'number' ? body.score_threshold : 0;
    const allowList = Array.isArray(body.allow_list)
      ? new Set(body.allow_list.filter((e): e is string => typeof e === 'string'))
      : null;
    const findings = (await analyzeText(text, REGEX_ONLY, nerProvider))
      .map((f) => ({ ...f, entity_type: toPresidioEntity(f.entity_type) }))
      .filter((f) => (!allow || allow.has(f.entity_type)) && f.score >= threshold)
      .filter((f) => !allowList?.has(text.slice(f.start, f.end)))
      .map((f) => ({
        entity_type: f.entity_type,
        start: f.start_char,
        end: f.end_char,
        score: f.score,
      }));
    return json(res, 200, findings);
  }

  if (route === 'POST /anonymize') {
    const text = requireText(body);
    const results = Array.isArray(body.analyzer_results)
      ? (body.analyzer_results as PresidioAnalyzerResult[])
      : [];
    const anonymizers =
      typeof body.anonymizers === 'object' && body.anonymizers !== null
        ? (body.anonymizers as Record<string, { type?: string; masking_char?: string }>)
        : {};
    const configFor = (entityType: string) => anonymizers[entityType] ?? anonymizers.DEFAULT;
    const operatorFor = (entityType: string): 'replace' | 'mask' | 'redact' => {
      const type = configFor(entityType)?.type;
      return type === 'mask' ? 'mask' : type === 'redact' ? 'redact' : 'replace';
    };
    const maskChar = anonymizers.DEFAULT?.masking_char ?? '*';
    const maskCharFor = (entityType: string): string =>
      configFor(entityType)?.masking_char ?? maskChar;
    // Presidio offsets are code points; the string operations need UTF-16.
    // Out-of-range or reversed results are ignored instead of clamped.
    const codePointLength = Array.from(text).length;
    const utf16Results = results
      .filter(
        (r) =>
          Number.isFinite(r.start) &&
          Number.isFinite(r.end) &&
          r.start >= 0 &&
          r.end > r.start &&
          r.end <= codePointLength
      )
      .map((r) => ({
        ...r,
        start: codePointIndexToUtf16(text, r.start),
        end: codePointIndexToUtf16(text, r.end),
      }));
    const anonymized = anonymizePresidio(text, utf16Results, operatorFor, maskChar, maskCharFor);
    return json(res, 200, {
      text: anonymized.text,
      items: anonymized.items.map((item) => ({
        ...item,
        start: utf16IndexToCodePoint(text, item.start),
        end: utf16IndexToCodePoint(text, item.end),
      })),
    });
  }

  return json(res, 404, { error: 'not found' });
}

interface Bucket {
  count: number;
  resetAt: number;
}

/** Returns the Retry-After seconds when limited, otherwise null. */
function takeToken(
  buckets: Map<string, Bucket>,
  key: string,
  max: number,
  windowMs: number
): number | null {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    // shortcut: per-IP buckets live in memory unbounded. Add an LRU/eviction
    // pass before exposing the service beyond a trusted network.
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return null;
  }
  if (bucket.count >= max) return Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  bucket.count += 1;
  return null;
}

/**
 * Rejects the response after the budget. It does not cancel in-flight engine
 * work (the WASM call is single-threaded and not preemptible); it only stops a
 * request from holding the connection forever.
 */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new HttpError(504)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export interface GatewayServerOptions {
  token?: string;
  maxBodyBytes?: number;
  rateLimit?: { max: number; windowMs: number };
  requestBudgetMs?: number;
  audit?: { file?: string };
  accessLog?: boolean;
  /** 'fixture' is a test double until the ONNX model assets are packaged. */
  ner?: 'fixture' | 'transformers' | NerProvider;
  /** Enables reversible mapping storage (H1). Without it no mapping_id is issued. */
  vault?: MappingVaultOptions;
  tenantId?: string;
  circuitBreaker?: CircuitBreakerOptions;
}

/** NER is opt-in; 'fixture' is a test double until the ONNX assets are packaged. */
function resolveNerProvider(option: GatewayServerOptions['ner']): NerProvider | null {
  if (option && typeof option !== 'string') return option;
  const mode = option ?? process.env.PG_GATEWAY_NER;
  if (mode === 'fixture') return createFixtureNerProvider();
  if (mode === 'transformers') {
    const assetRoot = process.env.PG_GATEWAY_ASSET_ROOT ?? process.cwd();
    const base = assetRoot.endsWith('/') ? assetRoot : `${assetRoot}/`;
    return createTransformersNerProvider({
      // Extension URLs are filesystem paths in Node; no remote models.
      getExtensionUrl: (assetPath) => `${base}${assetPath}`,
      detectWebGpu: async () => false,
      // The Node build of transformers.js has no "wasm" device (cpu/coreml/webgpu);
      // onnxruntime-node is used instead of the browser WASM backend.
      deviceOverride: 'cpu',
    });
  }
  return null;
}

function resolveVault(option?: MappingVaultOptions): MappingVault | null {
  if (option) return new MappingVault(option);
  const encoded = process.env.PG_GATEWAY_VAULT_KEY;
  return encoded ? new MappingVault({ masterKey: Buffer.from(encoded, 'base64') }) : null;
}

export function createGatewayServer(options: GatewayServerOptions = {}): http.Server {
  const token = options.token ?? process.env.PG_GATEWAY_TOKEN;
  const maxBodyBytes =
    options.maxBodyBytes ?? Number(process.env.PG_GATEWAY_MAX_BODY_BYTES ?? DEFAULT_MAX_BODY_BYTES);
  const rateMax = options.rateLimit?.max ?? Number(process.env.PG_GATEWAY_RATE_LIMIT_MAX ?? 120);
  const rateWindowMs =
    options.rateLimit?.windowMs ?? Number(process.env.PG_GATEWAY_RATE_LIMIT_WINDOW_MS ?? 60_000);
  const requestBudgetMs =
    options.requestBudgetMs ?? Number(process.env.PG_GATEWAY_REQUEST_BUDGET_MS ?? 5_000);
  const accessLog = options.accessLog ?? process.env.PG_GATEWAY_ACCESS_LOG !== '0';
  const nerProvider = resolveNerProvider(options.ner);
  const vault = resolveVault(options.vault);
  const tenantId = options.tenantId ?? process.env.PG_GATEWAY_TENANT_ID ?? 'default';
  const buckets = new Map<string, Bucket>();
  const audit = createGatewayAuditEmitter(
    options.audit?.file ?? process.env.PG_GATEWAY_AUDIT_FILE,
    {
      maxBytes: Number(process.env.PG_GATEWAY_AUDIT_MAX_BYTES ?? 5 * 1024 * 1024),
      maxFiles: Number(process.env.PG_GATEWAY_AUDIT_MAX_FILES ?? 5),
    }
  );
  const breaker = new CircuitBreaker(options.circuitBreaker);

  const logAccess = (requestId: string, route: string, status: number, ms: number): void => {
    if (!accessLog) return;
    // Metadata only: never the request text or findings.
    console.error(
      JSON.stringify({ level: 'info', msg: 'request', request_id: requestId, route, status, ms })
    );
  };

  return http.createServer((req, res) => {
    const started = Date.now();
    const route = `${req.method} ${(req.url ?? '/').split('?')[0]}`;
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);

    const retryAfter = takeToken(buckets, req.socket.remoteAddress ?? 'unknown', rateMax, rateWindowMs);
    if (retryAfter !== null) {
      res.setHeader('retry-after', String(retryAfter));
      json(res, 429, { error: 'rate limited' });
      recordMetric(route, 429, Date.now() - started);
      logAccess(requestId, route, 429, Date.now() - started);
      return;
    }

    if (breaker.isOpen()) {
      json(res, 503, { error: 'degraded' });
      recordMetric(route, 503, Date.now() - started);
      logAccess(requestId, route, 503, Date.now() - started);
      return;
    }

    void withTimeout(
      routeRequest(req, res, token, maxBodyBytes, nerProvider, vault, tenantId, breaker),
      requestBudgetMs
    )
      .catch((error: unknown) => {
        const status = error instanceof HttpError ? error.status : 400;
        const message =
          status === 413 ? 'payload too large' : status === 504 ? 'timeout' : 'bad request';
        json(res, status, { error: message });
        if (status === 413) {
          // Stop reading an oversized body: respond, flush, then drop the socket.
          res.once('finish', () => req.destroy());
        }
      })
      .finally(() => {
        if (res.statusCode >= 500) breaker.recordFailure();
        else breaker.recordSuccess();
        const durationMs = Date.now() - started;
        recordMetric(route, res.statusCode, durationMs);
        logAccess(requestId, route, res.statusCode, durationMs);
        audit.emit({ event: 'request', route, status: res.statusCode, durationMs });
      });
  });
}

export async function startGateway(
  options: GatewayServerOptions & { host?: string; port?: number; warmup?: boolean } = {}
): Promise<http.Server> {
  const host = options.host ?? process.env.PG_GATEWAY_HOST ?? '127.0.0.1';
  const port = options.port ?? Number(process.env.PG_GATEWAY_PORT ?? 8787);
  const warmup = options.warmup ?? process.env.PG_GATEWAY_WARMUP !== '0';
  if (warmup) {
    // Load the WASM engine before accepting traffic; the first request should not pay the cold start.
    const started = Date.now();
    await detectPii('', { ner_enabled: false, ner_provider: 'off' });
    console.error(JSON.stringify({ level: 'info', msg: 'engine_warmup', ms: Date.now() - started }));

    const nerProvider = resolveNerProvider(options.ner);
    if (nerProvider) {
      // A non-empty text actually exercises the pipeline; '' can short-circuit it.
      const nerStarted = Date.now();
      try {
        await nerProvider.detect('Anna Müller wohnt in München.');
        console.error(
          JSON.stringify({
            level: 'info',
            msg: 'ner_warmup',
            mode: nerProvider.mode,
            ms: Date.now() - nerStarted,
          })
        );
      } catch (error) {
        // Fail closed: if NER was requested but cannot load, do not start a
        // service that would silently detect only regex entities.
        console.error(
          JSON.stringify({
            level: 'error',
            msg: 'ner_warmup_failed',
            error: error instanceof Error ? error.message : String(error),
          })
        );
        throw error;
      }
    }
  }
  const server = createGatewayServer(options);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  // stderr only; never request content.
  console.error(`pge gateway detection service listening on http://${host}:${port}`);
  return server;
}

if (require.main === module) {
  void startGateway();
}
