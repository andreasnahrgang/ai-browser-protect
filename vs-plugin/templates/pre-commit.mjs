#!/usr/bin/env node
/**
 * Privacy Guardrail gate for pre-commit hooks and CI.
 *
 * Copy this file to `.privacy-guardrail/pre-commit.mjs` in the target repo
 * (the extension installer does that after consent). It needs the Rust
 * `pgscan` binary via `PGSCAN_PATH` (no PATH fallback, ADR 0024), plus Node.js.
 *
 * Modes:
 *   node .privacy-guardrail/pre-commit.mjs            # staged files (pre-commit)
 *   node .privacy-guardrail/pre-commit.mjs --diff R  # files in git range R (CI)
 *
 * Exit 0 = pass, exit 1 = blocking findings or unusable guardrail.
 * Output is metadata-only: type counts and the max severity, never values.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };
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
const DENY_ON = String(process.env.PG_GATE_DENY_ON ?? 'high').toLowerCase();
const THRESHOLD = SEVERITY_RANK[DENY_ON] ? DENY_ON : 'high';
const PGSCAN_PATH = (process.env.PGSCAN_PATH ?? '').trim();
const TIMEOUT_MS = Number(process.env.PG_GATE_TIMEOUT_MS ?? 30000);
const MIN_CONFIDENCE = process.env.PG_MIN_CONFIDENCE ?? '0.5';
const MAX_FILE_BYTES = 1024 * 1024;

function fail(message) {
  process.stderr.write(`Privacy Guardrail: ${message}\n`);
  process.exit(1);
}

/** Fail closed unless PGSCAN_PATH names an executable Rust `pgscan`. */
function scannerProblem() {
  if (!PGSCAN_PATH) {
    return (
      'scanner unavailable — PGSCAN_PATH is not set. Build the Rust gate CLI ' +
      '(`cargo build --release --bin pgscan`) and point PGSCAN_PATH at the binary.'
    );
  }
  try {
    accessSync(PGSCAN_PATH, constants.X_OK);
  } catch {
    return `scanner unavailable — PGSCAN_PATH (${PGSCAN_PATH}) is not an executable file.`;
  }
  return null;
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' })
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function changedFiles() {
  const diffIndex = process.argv.indexOf('--diff');
  if (diffIndex >= 0) {
    const range = process.argv[diffIndex + 1];
    if (!range) fail('--diff requires a git range, for example origin/main...HEAD');
    return git(['diff', '--name-only', '--diff-filter=ACM', range]);
  }
  return git(['diff', '--cached', '--name-only', '--diff-filter=ACM']);
}

/** Text files only: binary blobs and oversized files are not gate material. */
function textFiles(files) {
  return files.filter((file) => {
    try {
      if (!existsSync(file) || !statSync(file).isFile()) return false;
      if (statSync(file).size > MAX_FILE_BYTES) return false;
      return !readFileSync(file, { encoding: 'utf8', flag: 'r' }).slice(0, 8192).includes('\u0000');
    } catch {
      return false;
    }
  });
}

function severityOf(finding) {
  const explicit = String(finding?.severity ?? '').toLowerCase();
  if (SEVERITY_RANK[explicit]) return explicit;
  return TYPE_SEVERITY[String(finding?.type ?? '').toUpperCase()] ?? 'low';
}

function rank(severity) {
  return SEVERITY_RANK[severity] ?? 0;
}

const files = textFiles(changedFiles());
if (files.length === 0) process.exit(0);

const problem = scannerProblem();
if (problem) fail(problem);

const result = spawnSync(PGSCAN_PATH, [...files, '--min-confidence', MIN_CONFIDENCE], {
  encoding: 'utf8',
  timeout: Number.isFinite(TIMEOUT_MS) && TIMEOUT_MS > 0 ? TIMEOUT_MS : 30000,
  maxBuffer: 16 * 1024 * 1024,
});

// pgscan exit 0 = clean, 2 = findings, anything else = error. Findings are
// expected here, so only a real error fails the gate as "unavailable".
if (result.error || (result.status !== 0 && result.status !== 2)) {
  fail('Guardrail unavailable (pgscan). Failing closed.');
}

let report;
try {
  report = JSON.parse(result.stdout);
} catch {
  fail('pgscan produced invalid JSON. Failing closed.');
}

const counts = {};
let total = 0;
let max = null;
for (const file of report.files ?? []) {
  for (const finding of file.findings ?? []) {
    total += 1;
    const type = String(finding.type ?? 'UNKNOWN');
    counts[type] = (counts[type] ?? 0) + 1;
    const severity = severityOf(finding);
    if (rank(severity) > rank(max)) max = severity;
  }
}

if (rank(max) >= rank(THRESHOLD)) {
  const summary = Object.entries(counts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, count]) => `${type}:${count}`)
    .join(', ');
  fail(
    `blocked by ${total} finding(s) at or above "${THRESHOLD}" ` +
      `(${summary}; max severity ${max}). Metadata only; redact or remove the values.`
  );
}

process.stderr.write(
  `Privacy Guardrail: ${total} finding(s) below "${THRESHOLD}" (max severity ${max ?? 'none'}).\n`
);
process.exit(0);
