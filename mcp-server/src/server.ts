/**
 * Privacy Guardrail MCP server (A1, assistive).
 *
 * Four tools: scan_text, scan_files, redact, policy_check.
 * Every response is metadata-only: matched values never leave this process.
 */
import * as fs from 'node:fs';
import { z } from 'zod';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import type { DetectionOptions, PiiSpan, WasmCompanyRule } from '../../src/shared/message-types';
import { detectWithOptionalNer } from './detector';
import { isEngineReady, updateCompanyRules } from './engine';
import {
  CompanyBundleError,
  enterpriseConfig,
  verifyCompanyBundle,
  type VerifiedCompanyBundle,
} from './enterprise';
import {
  McpFinding,
  countByType,
  maxSeverity,
  toMetadataFindings,
} from './findings';
import { logPerf } from './perf';
import { McpPolicy, PolicyDecision, decide, resolveMode } from './policy';
import { redactText } from './redact';
import { emitSiem } from './siem';

/** Keep in sync with the extension version that ships the same engine. */
const SERVER_VERSION = '0.7.1';

const DEFAULT_MAX_BYTES = 1048576; // 1 MiB
const DEFAULT_SCAN_BUDGET_MS = 5000;

function readPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * One byte bound for text tools and per-file scans. Text over the bound is
 * rejected; a file over the bound is scanned up to it and flagged truncated.
 * PG_MCP_MAX_FILE_BYTES can override the file bound at runtime.
 */
export const MAX_TEXT_BYTES = readPositiveIntEnv('PG_MCP_MAX_TEXT_BYTES', DEFAULT_MAX_BYTES);
export const MAX_FILE_BYTES = readPositiveIntEnv('PG_MCP_MAX_FILE_BYTES', MAX_TEXT_BYTES);
const SCAN_BUDGET_MS = readPositiveIntEnv('PG_MCP_SCAN_BUDGET_MS', DEFAULT_SCAN_BUDGET_MS);

// --- Zod schemas -------------------------------------------------------------

const COMPANY_ENTITY_TYPES = [
  'PROJECT_CODE',
  'TICKET_ID',
  'INTERNAL_REF',
  'CUSTOM_SECRET',
] as const;

const CompanyRuleSchema = z.object({
  id: z.string().min(1).describe('Stable rule identifier, e.g. a policy slug.'),
  pattern: z.string().min(1),
  entity_type: z.enum(COMPANY_ENTITY_TYPES),
  replacement: z.string(),
  priority: z.number().int().min(100).max(200),
  source: z.literal('company-secret'),
  severity: z.enum(['high', 'medium', 'low']).optional(),
});

const CompanyRulesSchema = z.array(CompanyRuleSchema).max(200);

/** Detached signed pack; the trust root comes from the host env, not here. */
const CompanyBundleSchema = z
  .object({
    pack: z.string().min(1).describe('Exact pack file content (v2 JSON), as delivered.'),
    signature: z
      .string()
      .optional()
      .describe('Detached signature file content (PG-SIG-1 <keyId> <base64>).'),
  })
  .strict();

const MinConfidenceSchema = z.number().min(0).max(1);

const EnforcementModeSchema = z.enum(['assistive', 'warn', 'block']);

const PolicyObjectSchema = z
  .object({
    enforcementMode: EnforcementModeSchema.optional(),
    minConfidence: MinConfidenceSchema.optional(),
    companyRules: CompanyRulesSchema.optional(),
  })
  .strict();

// --- Policy resolution -------------------------------------------------------

function loadEnvPolicy(): McpPolicy {
  const raw = process.env.PG_MCP_POLICY;
  if (!raw) return {};
  // Fail closed on malformed policy: report issue codes/paths only, never
  // echo the file contents back (they may themselves contain secrets).
  const parsed = PolicyObjectSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.code}`)
      .join('; ');
    throw new Error(`PG_MCP_POLICY is set but invalid (${issues}). Refusing to start.`);
  }
  return parsed.data as McpPolicy;
}

const envPolicy = loadEnvPolicy();

/** Per-call options: NER stays off in A1 (regex-only, see ADR 0014). */
function toOptions(minConfidence?: number): DetectionOptions {
  const options: DetectionOptions = { ner_provider: 'off', ner_enabled: false };
  if (minConfidence !== undefined) options.min_confidence = minConfidence;
  return options;
}

// --- Response envelope -------------------------------------------------------

type ToolPayload = Record<string, unknown>;

/** One shape for success and failure: MCP error responses, never a crash. */
export interface ToolResponse {
  // Matches the SDK's Result shape, which carries an index signature.
  [key: string]: unknown;
  content: { type: 'text'; text: string }[];
  structuredContent: ToolPayload;
  isError?: boolean;
}

function ok(body: ToolPayload): ToolResponse {
  const payload: ToolPayload = { ok: true, ...body };
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

/**
 * Error text leaves the process too: strip absolute paths (stack frames, engine
 * locations) and never echo input values. Path-like runs anywhere are replaced,
 * so URLs in messages get the same treatment.
 * shortcut: regex path scrubbing, revisit if errors ever need to carry paths.
 */
export function sanitizeErrorMessage(message: string): string {
  return message
    .replace(/(?:[A-Za-z]:)?(?:[\\/][^\s'"()[\],;:]+)+/g, '<path>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

function fail(message: string, errorClass?: string): ToolResponse {
  const payload: ToolPayload = {
    ok: false,
    ...(errorClass ? { error_class: errorClass } : {}),
    error: sanitizeErrorMessage(message),
  };
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: true,
  };
}

/** Input bound for text tools; reports sizes only, never content. */
function checkTextLimit(text: string): string | null {
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes <= MAX_TEXT_BYTES) return null;
  return `text too large: ${bytes} bytes (limit ${MAX_TEXT_BYTES}). Raise PG_MCP_MAX_TEXT_BYTES to scan more.`;
}

/** Sorted, unique company-rule ids among the findings. */
function ruleIds(findings: McpFinding[]): string[] {
  return [...new Set(findings.map((f) => f.rule_id).filter((id): id is string => !!id))].sort();
}

/**
 * Severity lives on the rule; engine builds that predate the span field omit
 * it, so fill it in from the applied rules by rule id.
 */
function withRuleSeverity(findings: McpFinding[], rules?: WasmCompanyRule[]): McpFinding[] {
  if (!rules?.length) return findings;
  const severityById = new Map(rules.map((rule) => [rule.id, rule.severity]));
  return findings.map((finding) => {
    if (finding.severity) return finding;
    const severity = finding.rule_id ? severityById.get(finding.rule_id) : undefined;
    return severity ? { ...finding, severity } : finding;
  });
}

/** Metadata-only reasons: counts, severities, rule ids — never values. */
function buildReasons(
  decision: PolicyDecision,
  findings: McpFinding[],
  appliedRules: number
): string[] {
  if (findings.length === 0) {
    return ['No findings within the configured detection scope.'];
  }
  const reasons: string[] = [];
  const counts = countByType(findings);
  reasons.push(
    `Detected ${findings.length} finding(s): ${Object.entries(counts)
      .map(([type, count]) => `${count} ${type}`)
      .join(', ')}.`
  );
  const severity = maxSeverity(findings);
  if (severity) reasons.push(`Highest severity: ${severity}.`);
  const matchedRules = ruleIds(findings);
  if (matchedRules.length > 0) reasons.push(`Matched company rules: ${matchedRules.join(', ')}.`);
  if (appliedRules > 0) reasons.push(`${appliedRules} company rule(s) applied for this scan.`);
  if (decision === 'block') {
    reasons.push('Policy decision is block: do not send original values; call redact first.');
  } else if (decision === 'confirm') {
    reasons.push('Policy decision is confirm: ask the user before sending original values.');
  } else {
    reasons.push(
      'Policy decision is review: inspect the redacted preview and decide whether sharing is intended.'
    );
  }
  return reasons;
}

// --- Handlers (exported for tests) -------------------------------------------

export async function scanTextHandler(params: {
  text: string;
  minConfidence?: number;
  companyRules?: WasmCompanyRule[];
}): Promise<ToolResponse> {
  const started = Date.now();
  try {
    const tooLarge = checkTextLimit(params.text);
    if (tooLarge) return fail(tooLarge);
    const policy: McpPolicy = { ...envPolicy, ...params };
    const appliedRules = policy.companyRules ? await updateCompanyRules(policy.companyRules) : 0;
    const spans: PiiSpan[] = await detectWithOptionalNer(params.text, toOptions(policy.minConfidence));
    const findings = withRuleSeverity(toMetadataFindings(spans), policy.companyRules);
    const mode = resolveMode(policy);
    const decision = decide(mode, findings);
    if (decision === 'block') {
      emitSiem({
        tool: 'scan_text',
        decision: 'block',
        count: findings.length,
        by_type: countByType(findings),
        max_severity: maxSeverity(findings),
        duration_ms: Date.now() - started,
      });
    }
    return ok({
      tool: 'scan_text',
      count: findings.length,
      by_type: countByType(findings),
      max_severity: maxSeverity(findings),
      findings,
      policy: { enforcementMode: mode, decision },
      reasons: buildReasons(decision, findings, appliedRules),
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

interface ScannedFile {
  path: string;
  ok: boolean;
  error?: string;
  count?: number;
  by_type?: Record<string, number>;
  max_severity?: string | null;
  scanned_bytes?: number;
  truncated?: boolean;
  ms?: number;
}

/** Reads one file within the size budget. Never returns file content. */
async function scanOneFile(filePath: string, options?: DetectionOptions): Promise<ScannedFile> {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return { path: filePath, ok: false, error: 'not readable' };
  }
  if (!stat.isFile()) {
    return { path: filePath, ok: false, error: 'not a regular file' };
  }
  const partial = stat.size > MAX_FILE_BYTES;
  const started = Date.now();
  // Never read more than the budget: a multi-GB file must not be slurped into
  // memory before being sliced.
  const toRead = Math.min(stat.size, MAX_FILE_BYTES);
  const buffer = Buffer.alloc(toRead);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, buffer, 0, toRead, 0);
  } finally {
    fs.closeSync(fd);
  }
  let text = buffer.toString('utf8');
  if (partial) {
    // Drop a possibly torn multi-byte character at the cut.
    text = text.replace(/\ufffd$/, '');
  }
  const spans = await detectWithOptionalNer(text, options);
  const findings = toMetadataFindings(spans);
  return {
    path: filePath,
    ok: true,
    count: findings.length,
    by_type: countByType(findings),
    max_severity: maxSeverity(findings),
    scanned_bytes: partial ? MAX_FILE_BYTES : stat.size,
    truncated: partial,
    ms: Date.now() - started,
  };
}

export async function scanFilesHandler(params: {
  paths: string[];
  minConfidence?: number;
  companyRules?: WasmCompanyRule[];
}): Promise<ToolResponse> {
  try {
    const policy: McpPolicy = { ...envPolicy, ...params };
    const appliedRules = policy.companyRules ? await updateCompanyRules(policy.companyRules) : 0;
    const started = Date.now();
    const files: ScannedFile[] = [];
    let remaining = SCAN_BUDGET_MS;
    for (const filePath of params.paths) {
      if (remaining <= 0) {
        files.push({ path: filePath, ok: false, error: 'skipped: scan budget exhausted' });
        continue;
      }
      const fileStart = Date.now();
      files.push(await scanOneFile(filePath, toOptions(policy.minConfidence)));
      remaining -= Date.now() - fileStart;
    }
    return ok({
      tool: 'scan_files',
      files,
      total_count: files.reduce((sum, file) => sum + (file.count ?? 0), 0),
      budget_ms: SCAN_BUDGET_MS,
      elapsed_ms: Date.now() - started,
      applied_rules: appliedRules,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

export async function redactHandler(params: {
  text: string;
  minConfidence?: number;
  companyRules?: WasmCompanyRule[];
}): Promise<ToolResponse> {
  try {
    const tooLarge = checkTextLimit(params.text);
    if (tooLarge) return fail(tooLarge);
    const policy: McpPolicy = { ...envPolicy, ...params };
    if (policy.companyRules) await updateCompanyRules(policy.companyRules);
    const result = await redactText(
      params.text,
      toOptions(policy.minConfidence),
      detectWithOptionalNer
    );
    emitSiem({
      tool: 'redact',
      decision: 'redact',
      count: result.replaced,
      by_type: result.by_type,
      duration_ms: result.ms,
    });
    // Only the redacted text and counts leave the process: no offsets, no
    // original values, no span text.
    return ok({
      tool: 'redact',
      replaced: result.replaced,
      by_type: result.by_type,
      ms: result.ms,
      text: result.text,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
}

export async function policyCheckHandler(params: {
  text?: string;
  minConfidence?: number;
  companyRules?: WasmCompanyRule[];
  companyBundle?: { pack: string; signature?: string };
  enforcementMode?: 'assistive' | 'warn' | 'block';
}): Promise<ToolResponse> {
  const started = Date.now();
  try {
    const policy: McpPolicy = { ...envPolicy, ...params };
    const enterprise = enterpriseConfig();
    let verifiedBundle: VerifiedCompanyBundle | undefined;
    if (enterprise.enabled) {
      // Enterprise: no rule reaches the engine unless a trusted signature
      // verified it. Direct or env-supplied rules are unverified by definition.
      if (params.companyRules !== undefined || envPolicy.companyRules !== undefined) {
        return fail(
          'Enterprise mode accepts company rules only from a verified bundle.',
          'ENTERPRISE_RULES_UNVERIFIED'
        );
      }
      if (!params.companyBundle) {
        return fail(
          'Enterprise mode requires a verified company bundle for policy_check.',
          'PACK_BUNDLE_MISSING'
        );
      }
      verifiedBundle = verifyCompanyBundle({
        pack: params.companyBundle.pack,
        signature: params.companyBundle.signature,
        trustRootDir: enterprise.trustRootDir,
      });
      policy.companyRules = verifiedBundle.rules;
    }
    const mode = resolveMode(policy);
    const bundleMeta = verifiedBundle
      ? {
          company_bundle: {
            pack_id: verifiedBundle.packId,
            pack_version: verifiedBundle.packVersion,
            key_id: verifiedBundle.keyId,
          },
        }
      : {};
    if (params.text === undefined) {
      // Mode-only query: no decision to make about absent text.
      return ok({
        tool: 'policy_check',
        policy: { enforcementMode: mode, decision: null },
        count: 0,
        by_type: {},
        rule_ids: [],
        max_severity: null,
        reasons: [`No text provided; configured mode is ${mode}.`],
        ...bundleMeta,
      });
    }
    const tooLarge = checkTextLimit(params.text);
    if (tooLarge) return fail(tooLarge);
    const appliedRules = policy.companyRules
      ? await updateCompanyRules(policy.companyRules)
      : 0;
    const spans = await detectWithOptionalNer(params.text, toOptions(policy.minConfidence));
    const findings = withRuleSeverity(toMetadataFindings(spans), policy.companyRules);
    const decision = decide(mode, findings);
    if (decision === 'block') {
      emitSiem({
        tool: 'policy_check',
        decision: 'block',
        count: findings.length,
        by_type: countByType(findings),
        max_severity: maxSeverity(findings),
        duration_ms: Date.now() - started,
      });
    }
    return ok({
      tool: 'policy_check',
      policy: { enforcementMode: mode, decision },
      count: findings.length,
      by_type: countByType(findings),
      rule_ids: ruleIds(findings),
      max_severity: maxSeverity(findings),
      reasons: buildReasons(decision, findings, appliedRules),
      ...bundleMeta,
    });
  } catch (error) {
    if (error instanceof CompanyBundleError) return fail(error.message, error.code);
    return fail(error instanceof Error ? error.message : String(error));
  }
}

// --- Server assembly ---------------------------------------------------------

/**
 * Wraps a tool handler with one metadata-only perf line per call
 * (GA1 latency protocol). Warm=false marks the first call after start,
 * which includes the one-time engine init — percentiles use warm calls.
 */
export function timed<T extends { structuredContent?: { ok?: boolean } }>(
  tool: string,
  fn: () => Promise<T>
): Promise<T> {
  const warm = isEngineReady();
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0);
  return fn().then(
    (res) => {
      logPerf({ tool, ms: ms(), ok: res.structuredContent?.ok === true, warm });
      return res;
    },
    (error) => {
      logPerf({ tool, ms: ms(), ok: false, warm });
      throw error;
    }
  );
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'privacy-guardrail', version: SERVER_VERSION });

  const scanTextParams = {
    text: z.string().describe('Text to scan before sharing it with an AI service.'),
    minConfidence: MinConfidenceSchema.optional().describe(
      'Detection threshold 0..1 (default 0.5). Lower finds more, with more false positives.'
    ),
    companyRules: CompanyRulesSchema.optional().describe(
      'Company rules (pattern, entity_type, replacement, priority, source). Regex-only in this version.'
    ),
  };

  server.registerTool(
    'scan_text',
    {
      description:
        'Scan text for personal or sensitive data before sending it to an AI service. ' +
        'Response is metadata-only: entity types, positions, scores — never the matched values. ' +
        'Assistance, not a gate: the caller decides what to do with the findings.',
      inputSchema: scanTextParams,
    },
    (args) => timed('scan_text', () => scanTextHandler(args))
  );

  server.registerTool(
    'scan_files',
    {
      description:
        'Scan files (max 1 MiB each, within a time budget) for personal or sensitive data. ' +
        'Response contains counts per entity type per file, never file content or matched values.',
      inputSchema: {
        paths: z.array(z.string()).min(1).max(50).describe('Absolute or relative file paths to scan.'),
        minConfidence: MinConfidenceSchema.optional(),
        companyRules: CompanyRulesSchema.optional(),
      },
    },
    (args) => timed('scan_files', () => scanFilesHandler(args))
  );

  server.registerTool(
    'redact',
    {
      description:
        'Replace detected personal or sensitive data with typed placeholders like [PERSON_1]. ' +
        'Identical values get the same placeholder so relationships stay traceable. ' +
        'Returns the redacted text plus per-type replacement counts; never the original values.',
      inputSchema: scanTextParams,
    },
    (args) => timed('redact', () => redactHandler(args))
  );

  server.registerTool(
    'policy_check',
    {
      description:
        'Evaluate a policy decision (allow/review/confirm/block) for text, without returning matched values. ' +
        'Reports rule ids, entity types, counts and the highest severity only. ' +
        'In enterprise mode (PG_MCP_COMPANY_TRUST_ROOT), company rules must come from a ' +
        'signed bundle verified against the host-local trust root; direct companyRules are rejected. ' +
        'In assistive mode this is advisory; deterministic blocking happens in client hooks or CI, not here.',
      inputSchema: {
        text: z.string().optional().describe(
          'Text to evaluate. Omit to ask for the configured mode alone.'
        ),
        enforcementMode: EnforcementModeSchema.optional().describe(
          'Override for this call: assistive, warn or block.'
        ),
        minConfidence: MinConfidenceSchema.optional(),
        companyRules: CompanyRulesSchema.optional().describe(
          'Rejected in enterprise mode; use companyBundle there.'
        ),
        companyBundle: CompanyBundleSchema.optional().describe(
          'Signed v2 pack plus detached signature. Verified against the host-local trust root; ' +
            'the pack cannot choose its own trust.'
        ),
      },
    },
    (args) => timed('policy_check', () => policyCheckHandler(args))
  );

  return server;
}

// --- Entry point -------------------------------------------------------------

export function startServer(): void {
  const server = createServer();
  const transport = new StdioServerTransport();
  process.stderr.write(`[pg-mcp] privacy-guardrail MCP server ${SERVER_VERSION} (stdio)\n`);
  server
    .connect(transport)
    .catch((error: unknown) => {
      process.stderr.write(`[pg-mcp] fatal: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}

if (require.main === module) {
  startServer();
}
