#!/usr/bin/env node
/**
 * Copilot `preToolUse` gate for Privacy Guardrail.
 *
 * Standalone on purpose: customers copy this file into their repository, so it
 * imports Node built-ins only and never reaches into the extension bundle.
 *
 * Contract (Copilot harness):
 *   stdin  → tool invocation JSON (`toolName`, `toolArgs`)
 *   stdout → one JSON object: `permissionDecision` allow|deny plus
 *            `permissionDecisionReason` for deny
 *   exit   → always 0. The platform treats a non-zero exit as fail-closed, so
 *            the decision lives in the JSON, not in the exit code. Only a
 *            catastrophic failure (stdout itself unusable) exits 1.
 *
 * The scanned text, the findings and the audit line are metadata-only: the
 * original value never appears in the response or the log.
 */
import { spawnSync } from 'node:child_process';
import { accessSync, appendFileSync, constants, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };

/**
 * Fallback severities for findings that carry no company-rule severity.
 * pgscan sets `severity` only for company rules; calibration of this table is
 * an open tuning topic (see vs-plugin/README.md, "Gates (B2)").
 */
const TYPE_SEVERITY = {
  CREDIT_CARD: 'high',
  SSN: 'high',
  IBAN: 'high',
  PASSWORD: 'high',
  BANK_ACCOUNT: 'high',
  CUSTOM_SECRET: 'high',
  INTERNAL_REF: 'medium',
  EMAIL: 'medium',
  PHONE: 'medium',
  ADDRESS: 'medium',
  PERSON: 'medium',
  USERNAME: 'medium',
  IP_ADDRESS: 'low',
};

const DENY_ON = String(process.env.PG_HOOK_DENY_ON ?? 'high').toLowerCase();
const THRESHOLD = SEVERITY_RANK[DENY_ON] ? DENY_ON : 'high';
const TIMEOUT_MS = Number(process.env.PG_HOOK_TIMEOUT_MS ?? 4000);
// No PATH fallback: the only gate binary is the Rust one (ADR 0024), and a
// guessed `pgscan` on PATH could be any other implementation (e.g. the
// inverted Node shim) that reads exit 2 differently.
const PGSCAN_PATH = (process.env.PGSCAN_PATH ?? '').trim();
const LOG_PATH = process.env.PG_HOOK_LOG || join(process.cwd(), '.pg-guardrail', 'audit.jsonl');

function rank(severity) {
  return SEVERITY_RANK[severity] ?? 0;
}

function severityOf(finding) {
  const explicit = String(finding?.severity ?? '').toLowerCase();
  if (SEVERITY_RANK[explicit]) return explicit;
  return TYPE_SEVERITY[String(finding?.type ?? '').toUpperCase()] ?? 'low';
}

function formatCounts(counts) {
  return Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, count]) => `${type}:${count}`)
    .join(', ');
}

/**
 * Fail closed unless `PGSCAN_PATH` names an executable pgscan binary. A
 * missing binary must never read as a clean scan, and the reason has to say
 * what to fix instead of only "unavailable".
 */
function scannerProblem() {
  if (!PGSCAN_PATH) {
    return (
      'Privacy Guardrail: scanner unavailable — PGSCAN_PATH is not set. Build the Rust gate CLI ' +
      '(`cargo build --release --bin pgscan`) and point PGSCAN_PATH at the binary. Failing closed.'
    );
  }
  try {
    accessSync(PGSCAN_PATH, constants.X_OK);
  } catch {
    return (
      `Privacy Guardrail: scanner unavailable — PGSCAN_PATH (${PGSCAN_PATH}) is not an executable ` +
      'file. Failing closed.'
    );
  }
  return null;
}

/** Runs pgscan over the serialized tool arguments. Never surfaces its stdout. */
function scan(text) {
  const result = spawnSync(PGSCAN_PATH, ['--stdin'], {
    input: text,
    encoding: 'utf8',
    timeout: Number.isFinite(TIMEOUT_MS) && TIMEOUT_MS > 0 ? TIMEOUT_MS : 4000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error?.code === 'ETIMEDOUT') return { error: 'timeout' };
  if (result.error) return { error: 'unavailable' };
  if (result.status !== 0 && result.status !== 2) return { error: 'scan-error' };

  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch {
    return { error: 'scan-error' };
  }

  const counts = {};
  let max = null;
  let total = 0;
  for (const file of report.files ?? []) {
    for (const finding of file.findings ?? []) {
      total += 1;
      const type = String(finding.type ?? 'UNKNOWN');
      counts[type] = (counts[type] ?? 0) + 1;
      const severity = severityOf(finding);
      if (rank(severity) > rank(max)) max = severity;
    }
  }
  return { total, counts, max_severity: max };
}

function decide(report) {
  if (report.error) {
    const reason =
      report.error === 'timeout'
        ? `Privacy Guardrail: scan timed out after ${TIMEOUT_MS} ms. Failing closed.`
        : 'Privacy Guardrail: Guardrail unavailable (pgscan). Failing closed.';
    return { permissionDecision: 'deny', permissionDecisionReason: reason, error_class: report.error === 'unavailable' ? 'pgscan_unavailable' : report.error };
  }
  if (report.total === 0) return { permissionDecision: 'allow', report };
  if (rank(report.max_severity) >= rank(THRESHOLD)) {
    return {
      permissionDecision: 'deny',
      permissionDecisionReason:
        `Privacy Guardrail: ${report.total} finding(s) at or above "${THRESHOLD}" ` +
        `(${formatCounts(report.counts)}; max severity ${report.max_severity}). ` +
        'Metadata only; remove or redact the values before handing them to a tool.',
      report,
    };
  }
  return { permissionDecision: 'allow', report };
}

/** Append-only local audit; a logging failure must never break the hook. */
function audit(entry) {
  try {
    mkdirSync(dirname(LOG_PATH), { recursive: true });
    appendFileSync(LOG_PATH, `${JSON.stringify(entry)}\n`);
  } catch {
    /* fail-open: audit is best effort */
  }
}

function main() {
  let toolName = 'unknown';
  let report = {};
  let decision;
  let errorClass = null;

  try {
    const event = JSON.parse(readFileSync(0, 'utf8'));
    toolName =
      typeof event.toolName === 'string'
        ? event.toolName
        : typeof event.tool_name === 'string'
          ? event.tool_name
          : 'unknown';
    const problem = scannerProblem();
    if (problem) {
      decision = {
        permissionDecision: 'deny',
        permissionDecisionReason: problem,
        error_class: 'pgscan_unavailable',
      };
      errorClass = 'pgscan_unavailable';
    } else {
      const args = event.toolArgs ?? event.tool_input ?? event.args ?? {};
      const text = typeof args === 'string' ? args : JSON.stringify(args);
      report = scan(text);
      decision = decide(report);
      errorClass = decision.error_class ?? null;
    }
  } catch (error) {
    // Malformed input still gets a deterministic decision, never a crash.
    decision = {
      permissionDecision: 'deny',
      permissionDecisionReason: `Privacy Guardrail: invalid hook input (${error?.name ?? 'Error'}). Failing closed.`,
    };
    errorClass = 'invalid-input';
  }

  const { permissionDecision, permissionDecisionReason } = decision;
  audit({
    timestamp: new Date().toISOString(),
    tool_name: toolName,
    decision: permissionDecision,
    counts: { total: report.total ?? 0, by_type: report.counts ?? {} },
    max_severity: report.max_severity ?? null,
    error_class: errorClass,
  });

  const out = permissionDecision === 'deny'
    ? { permissionDecision, permissionDecisionReason }
    : { permissionDecision };
  process.stdout.write(JSON.stringify(out));
  process.exitCode = 0;
}

try {
  main();
} catch {
  // Last resort: the harness treats this as fail-closed.
  try {
    process.stdout.write(
      JSON.stringify({
        permissionDecision: 'deny',
        permissionDecisionReason: 'Privacy Guardrail: hook crashed. Failing closed.',
      })
    );
  } catch {
    process.exit(1);
  }
}
