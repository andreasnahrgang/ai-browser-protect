#!/usr/bin/env node
/**
 * Claude Code `PreToolUse` gate for Privacy Guardrail (A2.1).
 *
 * Standalone on purpose: teams copy or reference this file directly, so it
 * imports Node built-ins only and never reaches into the TypeScript packages.
 *
 * Contract (Claude Code hooks, 2026-12 documentation):
 *   stdin  → hook event JSON: `hook_event_name`, `tool_name`, `tool_input`, …
 *   stdout → EXACTLY one JSON object, nothing else on stdout:
 *            {"hookSpecificOutput":{"hookEventName":"PreToolUse",
 *             "permissionDecision":"deny|allow","permissionDecisionReason":"…"}}
 *   stderr → human-readable mirror (not shown to the model on exit 0)
 *   exit   → always 0. Exit code 2 is the legacy block convention and always
 *            wins over JSON; we do not use it, so we never mix both.
 *            Only a catastrophic stdout failure exits 1 (settings
 *            `onFailure: "block"` turns that into a deny).
 *
 * Fail-closed by design: unreadable stdin, a JSON parse error, a missing or
 * timed-out pgscan, and a truncated payload whose scanned prefix is clean all
 * answer `deny`. The audit line, the reason and stderr
 * stay metadata-only; the original value never leaves this process.
 */
import { spawnSync } from 'node:child_process';
import { accessSync, appendFileSync, constants, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };

/**
 * Fallback severities for findings without a company-rule severity. pgscan
 * sets `severity` only for company rules; max_severity stays null otherwise.
 * Calibration of this table is an open tuning topic (see mcp-server/README.md,
 * "Gates (A2)").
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
const BUDGET_MS = Number.isFinite(TIMEOUT_MS) && TIMEOUT_MS > 0 ? TIMEOUT_MS : 4000;
// No PATH fallback: the only gate binary is the Rust one, and a guessed
// `pgscan` on PATH could be any other implementation (e.g. an inverted shim).
const PGSCAN_PATH = (process.env.PGSCAN_PATH ?? '').trim();
const MIN_CONFIDENCE = (process.env.PG_MIN_CONFIDENCE ?? '').trim();
const LOG_PATH = process.env.PG_HOOK_LOG || join(process.cwd(), '.pg-guardrail', 'audit.jsonl');

/** Generic extraction limits. Adversarial shapes must not stall the hook. */
const MAX_DEPTH = 4;
const MAX_STRINGS = 20;
const MAX_BYTES = 512 * 1024;
/** Path keys are skipped in the generic branch: they are addresses, not content. */
const PATH_KEYS = new Set(['file_path', 'path']);

const DENY_HINT = 'Metadata only; remove or redact the values before handing them to a tool.';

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

/**
 * Runs pgscan over one extracted string. The scan budget is shared across all
 * strings of one invocation so the hook cannot outlive its 4 s design budget.
 * pgscan stdout is parsed, never forwarded: it must not reach our stdout.
 */
function scan(text, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return { error: 'timeout' };

  const args = ['--stdin'];
  if (MIN_CONFIDENCE) args.push('--min-confidence', MIN_CONFIDENCE);

  const result = spawnSync(PGSCAN_PATH, args, {
    input: text,
    encoding: 'utf8',
    timeout: remaining,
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

  const findings = [];
  for (const file of report.files ?? []) {
    for (const finding of file.findings ?? []) findings.push(finding);
  }
  return { findings };
}

/** Recursive string harvest for unknown/undocumented tool_input shapes. */
function collectStrings(value, depth, out) {
  if (out.truncated || depth > MAX_DEPTH) return;
  if (typeof value === 'string') {
    pushString(value, out);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, depth + 1, out);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      if (PATH_KEYS.has(key)) continue;
      collectStrings(nested, depth + 1, out);
    }
  }
}

function pushString(value, out) {
  if (out.truncated || typeof value !== 'string') return;
  if (out.strings.length >= MAX_STRINGS) {
    out.truncated = true;
    return;
  }
  const bytes = Buffer.byteLength(value, 'utf8');
  if (out.bytes + bytes > MAX_BYTES) {
    out.truncated = true;
    return;
  }
  out.bytes += bytes;
  out.strings.push(value);
}

/**
 * Picks the text that actually enters the tool call.
 *
 * `Edit.old_string` is deliberately not scanned: it is already on disk, so a
 * deny there would block fixes to existing PII instead of preventing a leak.
 * `url` is scanned because query strings can carry personal data.
 */
function extractText(toolName, input) {
  const out = { strings: [], bytes: 0, truncated: false };
  const add = (value) => pushString(value, out);

  switch (toolName) {
    case 'Bash':
    case 'PowerShell':
      add(input?.command);
      add(input?.description);
      break;
    case 'Write':
      add(input?.content);
      break;
    case 'Edit':
      add(input?.new_string);
      break;
    case 'Task':
      add(input?.prompt);
      add(input?.description);
      break;
    case 'WebFetch':
      add(input?.prompt);
      add(input?.url);
      break;
    default:
      // MCP tools and unknown/undocumented shapes (e.g. NotebookEdit).
      collectStrings(input, 0, out);
      break;
  }
  return out;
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

function decide(report, toolName, truncated) {
  if (report.error === 'timeout') {
    return {
      decision: 'deny',
      reason: `Privacy Guardrail: scan timed out after ${BUDGET_MS} ms. Failing closed.`,
      errorClass: 'pgscan_timeout',
    };
  }
  if (report.error === 'unavailable') {
    return {
      decision: 'deny',
      reason: 'Privacy Guardrail: scanner unavailable (pgscan). Failing closed.',
      errorClass: 'pgscan_unavailable',
    };
  }
  if (report.error) {
    return {
      decision: 'deny',
      reason: 'Privacy Guardrail: scanner error (pgscan returned no usable report). Failing closed.',
      errorClass: 'scanner_error',
    };
  }

  const total = report.total ?? 0;
  const maxSeverity = report.max_severity ?? null;
  const suffix = truncated ? '; input truncated' : '';

  if (total > 0 && rank(maxSeverity) >= rank(THRESHOLD)) {
    return {
      decision: 'deny',
      reason:
        `Privacy Guardrail: ${total} finding(s) at or above "${THRESHOLD}" in tool "${toolName}" ` +
        `(${formatCounts(report.counts)}; max severity ${maxSeverity}${suffix}). ${DENY_HINT}`,
      errorClass: null,
    };
  }
  // Fail closed on truncation: the unscanned tail may carry what the clean
  // prefix does not. An allow here would report a scan that never happened.
  if (truncated) {
    return {
      decision: 'deny',
      reason:
        `Privacy Guardrail: tool "${toolName}" input was truncated before the whole payload could be ` +
        `scanned (${total} finding(s) in the scanned prefix, max severity ${maxSeverity ?? 'none'}). Failing closed.`,
      errorClass: 'input_truncated',
    };
  }
  return { decision: 'allow', reason: null, errorClass: null };
}

function respond(permissionDecision, reason) {
  const hookSpecificOutput = { hookEventName: 'PreToolUse', permissionDecision };
  if (reason) hookSpecificOutput.permissionDecisionReason = reason;
  // Exactly one JSON object on stdout; a trailing newline keeps it line-oriented.
  process.stdout.write(`${JSON.stringify({ hookSpecificOutput })}\n`);
}

function main() {
  let toolName = 'unknown';
  let report = { total: 0, counts: {}, max_severity: null };
  let outcome;

  try {
    const raw = readFileSync(0, 'utf8').trim();
    if (!raw) throw new Error('empty stdin');
    const event = JSON.parse(raw);
    if (!event || typeof event !== 'object') throw new Error('non-object event');

    // Defensive: a hook registered for another event gets no opinion.
    if (typeof event.hook_event_name === 'string' && event.hook_event_name !== 'PreToolUse') {
      respond('allow');
      return;
    }

    if (typeof event.tool_name === 'string') toolName = event.tool_name;
    const extracted = extractText(toolName, event.tool_input ?? {});

    const problem = scannerProblem();
    if (problem) {
      report = { error: 'unavailable' };
      outcome = { decision: 'deny', reason: problem, errorClass: 'pgscan_unavailable' };
    } else {
      const deadline = Date.now() + BUDGET_MS;
      const counts = {};
      let total = 0;
      let maxSeverity = null;

      for (const text of extracted.strings) {
        const result = scan(text, deadline);
        if (result.error) {
          report = { error: result.error };
          break;
        }
        for (const finding of result.findings) {
          total += 1;
          const type = String(finding.type ?? 'UNKNOWN');
          counts[type] = (counts[type] ?? 0) + 1;
          const severity = severityOf(finding);
          if (rank(severity) > rank(maxSeverity)) maxSeverity = severity;
        }
        // Fast deny: stop scanning once the threshold is already exceeded.
        if (total > 0 && rank(maxSeverity) >= rank(THRESHOLD)) break;
      }

      report = report.error ? report : { total, counts, max_severity: maxSeverity };
      outcome = decide(report, toolName, extracted.truncated);
    }
  } catch {
    // Malformed input still gets a deterministic decision, never a crash.
    outcome = {
      decision: 'deny',
      reason: 'Privacy Guardrail: hook input unreadable. Failing closed.',
      errorClass: 'input_unreadable',
    };
  }

  audit({
    timestamp: new Date().toISOString(),
    tool_name: toolName,
    decision: outcome.decision,
    counts: { total: report.total ?? 0, by_type: report.counts ?? {} },
    max_severity: report.max_severity ?? null,
    error_class: outcome.errorClass,
  });

  if (outcome.decision === 'deny') {
    process.stderr.write(
      `[privacy-guardrail] PreToolUse deny (${toolName}): ` +
        `${outcome.errorClass ?? `${report.total ?? 0} finding(s) max ${report.max_severity}`}\n`,
    );
  }
  respond(outcome.decision, outcome.reason);
  process.exitCode = 0;
}

try {
  main();
} catch {
  // Last resort: still a deny, still exit 0. Only an unusable stdout exits 1.
  try {
    respond('deny', 'Privacy Guardrail: hook crashed. Failing closed.');
  } catch {
    process.stderr.write('[privacy-guardrail] fatal: stdout unwritable\n');
    process.exit(1);
  }
}
