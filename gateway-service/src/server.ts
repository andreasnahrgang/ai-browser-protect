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
 *
 * This file is routing and wiring only: HTTP helpers live in `http-utils.ts`,
 * Presidio compatibility in `presidio.ts`, NER provider selection in `ner.ts`.
 */
import * as http from 'node:http';
import { randomUUID } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';

import { CircuitBreaker, type CircuitBreakerOptions } from './circuit-breaker';

import { detectPii, isEngineReady } from '../../mcp-server/src/engine';
import { byteSpansToUtf16 } from '../../mcp-server/src/findings';
import { redactText } from '../../mcp-server/src/redact';
import type { NerProvider } from '../../src/offscreen/ner/types';
import { codePointIndexToUtf16, utf16IndexToCodePoint } from '../../src/shared/text-offsets';
import { SseRestoringTransformer } from './sse-restorer';
import { PlaceholderStreamRestorer } from './stream-restorer';
import { createGatewayAuditEmitter } from './audit-emitter';
import { scanMcpHookInput } from './mcp-hooks';
import { loadCompanyPackFromEnv, type CompanyPackStatus } from './company-pack';
import type { DetectionOptions } from '../../src/shared/message-types';
import { MappingVault, type MappingVaultOptions } from './vault';
import { HttpError, authorized, json, parseObject, readBody } from './http-utils';
import {
  anonymizePresidio,
  maskCharFor,
  operatorFor,
  toPresidioEntity,
  type PresidioAnalyzerResult,
  type PresidioAnonymizers,
} from './presidio';
import { detectorFor, resolveNerProvider, type NerOption } from './ner';

export { anonymizePresidio, toPresidioEntity } from './presidio';
export type { PresidioAnalyzerResult, PresidioAnonymizeItem } from './presidio';
export type { NerOption } from './ner';

const VERSION = '0.1.0-spike';
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** Baseline regex detector options; the configured NER provider (options.ner) merges on top in analyzeText. */
const REGEX_ONLY = { ner_enabled: false, ner_provider: 'off' } as DetectionOptions;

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
  /** Company-rule findings only; undefined for generic regex spans. */
  rule_id?: string;
  severity?: string;
  custom_entity_type?: string;
}

/** Runs detection and normalizes byte offsets to UTF-16. Never returns values. */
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
    const finding: RawFinding = {
      entity_type: span.entity_type,
      start: at.start,
      end: at.end,
      start_char: utf16IndexToCodePoint(text, at.start),
      end_char: utf16IndexToCodePoint(text, at.end),
      start_byte: span.start,
      end_byte: span.end,
      score: Math.round(span.score * 1000) / 1000,
      source: span.source,
    };
    if (span.rule_id != null) finding.rule_id = span.rule_id;
    if (span.severity != null) finding.severity = span.severity;
    if (span.custom_entity_type != null) finding.custom_entity_type = span.custom_entity_type;
    return [finding];
  });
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

// Both streaming restore routes share this pump: resolve the mapping, then
// push raw request chunks through the route's restorer. Streaming bodies
// bypass maxBodyBytes by design (pinned by characterization).
type StreamingRestorer = { push(chunk: string): string; flush(): string };
type MappingRecord = NonNullable<ReturnType<MappingVault['resolve']>>;

async function restoreStream(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  vault: MappingVault | null,
  tenantId: string,
  createRestorer: (mapping: MappingRecord) => StreamingRestorer,
  contentType: string,
): Promise<void> {
  if (!vault) return json(res, 503, { error: 'vault is not configured' });
  const mappingId =
    new URL(req.url ?? '/', 'http://localhost').searchParams.get('mapping_id') ?? '';
  if (!mappingId) return json(res, 400, { error: 'mapping_id is required' });
  const mapping = vault.resolve(mappingId, tenantId);
  if (!mapping) return json(res, 404, { error: 'mapping not found or expired' });
  const restorer = createRestorer(mapping);
  const decoder = new StringDecoder('utf8');
  res.writeHead(200, { 'content-type': contentType });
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
}

async function handleMcpScan(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  maxBodyBytes: number,
  nerProvider: NerProvider | null
): Promise<void> {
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

async function handleV1Analyze(
  res: http.ServerResponse,
  body: Record<string, unknown>,
  nerProvider: NerProvider | null
): Promise<void> {
  const text = requireText(body);
  const allow = Array.isArray(body.entities) ? body.entities.filter((e): e is string => typeof e === 'string') : null;
  const findings = (await analyzeText(text, REGEX_ONLY, nerProvider)).filter(
    (f) => !allow || allow.includes(f.entity_type)
  );
  return json(res, 200, { findings, count: findings.length });
}

async function handleV1Anonymize(
  res: http.ServerResponse,
  body: Record<string, unknown>,
  nerProvider: NerProvider | null,
  vault: MappingVault | null,
  tenantId: string
): Promise<void> {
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

async function handleV1Restore(
  res: http.ServerResponse,
  body: Record<string, unknown>,
  vault: MappingVault | null,
  tenantId: string
): Promise<void> {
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

async function handlePresidioAnalyze(
  res: http.ServerResponse,
  body: Record<string, unknown>,
  nerProvider: NerProvider | null
): Promise<void> {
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

async function handlePresidioAnonymize(
  res: http.ServerResponse,
  body: Record<string, unknown>
): Promise<void> {
  const text = requireText(body);
  const results = Array.isArray(body.analyzer_results)
    ? (body.analyzer_results as PresidioAnalyzerResult[])
    : [];
  const anonymizers: PresidioAnonymizers =
    typeof body.anonymizers === 'object' && body.anonymizers !== null
      ? (body.anonymizers as PresidioAnonymizers)
      : {};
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
  // The bare value is unreachable: the per-entity resolver below always supplies it.
  const anonymized = anonymizePresidio(
    text,
    utf16Results,
    operatorFor(anonymizers),
    anonymizers.DEFAULT?.masking_char,
    maskCharFor(anonymizers)
  );
  return json(res, 200, {
    text: anonymized.text,
    items: anonymized.items.map((item) => ({
      ...item,
      start: utf16IndexToCodePoint(text, item.start),
      end: utf16IndexToCodePoint(text, item.end),
    })),
  });
}

interface RouteContext {
  req: http.IncomingMessage;
  res: http.ServerResponse;
  route: string;
  token: string | undefined;
  maxBodyBytes: number;
  nerProvider: NerProvider | null;
  vault: MappingVault | null;
  tenantId: string;
  breaker: CircuitBreaker;
  companyPack: CompanyPackStatus | null;
}

async function routeRequest(ctx: RouteContext): Promise<void> {
  const { req, res, route, token, maxBodyBytes, nerProvider, vault, tenantId, breaker, companyPack } = ctx;

  // INTENT (accepted 2026-12-20): health/ready/metrics answer before the auth
  // guard — they expose no secrets and the gateway binds loopback only
  // (non-loopback hosts are refused at startup).
  if (route === 'GET /v1/health') {
    return json(res, 200, { status: 'ok', variant: 'gateway', version: VERSION });
  }
  if (route === 'GET /v1/ready') {
    return json(res, 200, {
      ready: true,
      engine: isEngineReady() ? 'loaded' : 'lazy',
      degraded: breaker.isRecovering(),
      ner: Boolean(nerProvider),
      company: companyPack,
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

  // Both streaming restore routes run before the shared JSON body parse:
  // they consume raw text, so maxBodyBytes never applies (pinned by tests).
  if (route === 'POST /v1/restore/stream') {
    return restoreStream(
      req,
      res,
      vault,
      tenantId,
      (mapping) => new PlaceholderStreamRestorer(new Map(Object.entries(mapping))),
      'text/plain; charset=utf-8',
    );
  }
  if (route === 'POST /v1/restore/sse') {
    return restoreStream(
      req,
      res,
      vault,
      tenantId,
      (mapping) => new SseRestoringTransformer(new Map(Object.entries(mapping))),
      'text/event-stream; charset=utf-8',
    );
  }

  if (route === 'POST /v1/mcp/scan') {
    return handleMcpScan(req, res, maxBodyBytes, nerProvider);
  }

  // INTENT (accepted 2026-12-20): the body is parsed before the 404 fallback,
  // so unknown POST routes pay one bounded read (maxBodyBytes), not an unbounded one.
  const body = parseObject(await readBody(req, maxBodyBytes));

  if (route === 'POST /v1/analyze') {
    return handleV1Analyze(res, body, nerProvider);
  }

  if (route === 'POST /v1/anonymize') {
    return handleV1Anonymize(res, body, nerProvider, vault, tenantId);
  }
  if (route === 'POST /v1/restore') {
    return handleV1Restore(res, body, vault, tenantId);
  }

  // INTENT (accepted 2026-12-20): /analyze and /anonymize are the Presidio-compatible
  // surface (entity mapping, score_threshold, allow_list); the /v1/* routes keep the
  // internal response shape.
  if (route === 'POST /analyze') {
    return handlePresidioAnalyze(res, body, nerProvider);
  }

  if (route === 'POST /anonymize') {
    return handlePresidioAnonymize(res, body);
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
  ner?: NerOption;
  /** Enables reversible mapping storage (H1). Without it no mapping_id is issued. */
  vault?: MappingVaultOptions;
  tenantId?: string;
  circuitBreaker?: CircuitBreakerOptions;
  /** Set by startGateway after loading/verifying the configured company pack. */
  companyPack?: CompanyPackStatus | null;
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
  const companyPack = options.companyPack ?? null;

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
    // Correlate with the bifrost plugin's verdicts: honor its request id
    // (8-byte hex) when present so both evidence chains are joinable.
    const incomingRequestId = req.headers['x-pg-request-id'];
    const requestId =
      typeof incomingRequestId === 'string' && /^[0-9a-f]{16}$/.test(incomingRequestId)
        ? incomingRequestId
        : randomUUID();
    res.setHeader('x-request-id', requestId);

    // INTENT (accepted 2026-12-20): rate limiting and the breaker gate answer
    // pre-routing and intentionally skip the per-request .finally accounting
    // (no audit emit, no breaker update) — edge traffic, not engine traffic.
    const retryAfter = takeToken(buckets, req.socket.remoteAddress ?? 'unknown', rateMax, rateWindowMs);
    if (retryAfter !== null) {
      res.setHeader('retry-after', String(retryAfter));
      json(res, 429, { error: 'rate limited' });
      recordMetric(route, 429, Date.now() - started);
      logAccess(requestId, route, 429, Date.now() - started);
      return;
    }

    // Readiness answers while degraded: it must not consume the half-open
    // trial, so /v1/ready bypasses the gate.
    if (route !== 'GET /v1/ready' && breaker.isOpen()) {
      json(res, 503, { error: 'degraded' });
      recordMetric(route, 503, Date.now() - started);
      logAccess(requestId, route, 503, Date.now() - started);
      return;
    }

    void withTimeout(
      routeRequest({ req, res, route, token, maxBodyBytes, nerProvider, vault, tenantId, breaker, companyPack }),
      requestBudgetMs
    )
      .catch((error: unknown) => {
        // Non-HttpError crashes are server faults, not client errors.
        const status = error instanceof HttpError ? error.status : 500;
        const message =
          status === 413
            ? 'payload too large'
            : status === 504
              ? 'timeout'
              : status >= 500
                ? 'internal error'
                : 'bad request';
        json(res, status, { error: message });
        if (status === 413) {
          // Stop reading an oversized body: respond, flush, then drop the socket.
          res.once('finish', () => req.destroy());
        }
      })
      .finally(() => {
        if (res.statusCode >= 500) breaker.recordFailure();
        // A readiness probe is not engine traffic: it must not close the breaker.
        else if (route !== 'GET /v1/ready') breaker.recordSuccess();
        const durationMs = Date.now() - started;
        recordMetric(route, res.statusCode, durationMs);
        logAccess(requestId, route, res.statusCode, durationMs);
        audit.emit({ event: 'request', route, status: res.statusCode, durationMs, request_id: requestId });
      });
  });
}

export async function startGateway(
  options: GatewayServerOptions & { host?: string; port?: number; warmup?: boolean } = {}
): Promise<http.Server> {
  const host = options.host ?? process.env.PG_GATEWAY_HOST ?? '127.0.0.1';
  const port = options.port ?? Number(process.env.PG_GATEWAY_PORT ?? 8787);
  const warmup = options.warmup ?? process.env.PG_GATEWAY_WARMUP !== '0';
  const token = options.token ?? process.env.PG_GATEWAY_TOKEN;
  const loopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  if (!token && !loopback) {
    // Fail closed: without a token every request is authorized (http-utils.ts
    // authorized()), so a non-loopback bind would expose detection and the
    // mapping vault to anyone who can reach the port.
    throw new Error(`refusing to start without PG_GATEWAY_TOKEN on non-loopback host ${host}`);
  }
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
  // Fail closed: a configured pack that cannot be verified or applied must
  // prevent startup — the service would otherwise look healthy while its
  // company rules detect nothing.
  const companyPack = await loadCompanyPackFromEnv();
  if (companyPack) {
    console.error(
      JSON.stringify({
        level: 'info',
        msg: 'company_pack_loaded',
        pack_id: companyPack.packId,
        pack_version: companyPack.packVersion,
        rules_applied: companyPack.appliedRuleCount,
      })
    );
  } else {
    // M4: company mode must never degrade silently. Fail-closed still holds
    // for invalid packs (startup throws); an unset env is a deployment choice
    // that must be visible in logs. The factory stack always sets the env.
    console.error(
      JSON.stringify({
        level: 'warn',
        msg: 'company_pack_unset',
        hint: 'PG_GATEWAY_COMPANY_PACK/PG_GATEWAY_COMPANY_TRUST_ROOT not set — company-secret detection is OFF',
      })
    );
  }
  const server = createGatewayServer({ ...options, companyPack });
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
