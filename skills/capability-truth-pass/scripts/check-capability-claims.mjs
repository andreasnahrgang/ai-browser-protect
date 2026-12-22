#!/usr/bin/env node
/**
 * check-capability-claims.mjs
 *
 * Read-only capability-claims checker. Node >= 18, ESM, no dependencies.
 * Probes are declared in a claim-probe map (JSON); this script only reads the
 * target repository and writes an explicitly requested report/matrix file.
 *
 * Exit codes: 0 = no drift, 1 = drift found, 2 = structure/usage error.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PROBE_TYPES = new Set([
  'file-exists',
  'dir-exists',
  'file-contains',
  'file-not-contains',
  'file-count',
]);
const MAP_KEYS = ['name', 'repo', 'version', 'claims'];
const CLAIM_KEYS = ['id', 'atom', 'layer', 'probes', 'expected', 'evidence', 'drift_docs'];
const PROBE_KEYS = ['type', 'target', 'pattern', 'glob', 'min'];
const EVIDENCE_KEYS = ['source', 'ref', 'verified', 'date'];
const DRIFT_KEYS = ['file', 'line', 'wrong_claim', 'pattern'];
const LAYERS = new Set(['code', 'doc', 'meta']);
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SKIP_DIR_NAMES = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
]);
const SKIP_REL_DIRS = new Set(['crate/target', 'crate/pkg']);

class StructureError extends Error {}

function usage() {
  return [
    'Usage: node check-capability-claims.mjs --map <json> --repo <root> [--report <out.md>] [--matrix <out.md>] [--doc-face <face>] [--strict]',
    '',
    'Exit codes: 0 = no drift, 1 = drift found, 2 = structure or usage error.',
  ].join('\n');
}

function parseArgs(argv) {
  const args = { map: null, repo: null, report: null, matrix: null, docFace: null, strict: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(usage());
      process.exit(0);
    } else if (arg === '--strict') {
      args.strict = true;
    } else if (arg === '--map' || arg === '--repo' || arg === '--report' || arg === '--matrix' || arg === '--doc-face') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new StructureError(`${arg} requires a value`);
      const key = arg.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      args[key] = value;
      i += 1;
    } else {
      throw new StructureError(`unknown argument: ${arg}`);
    }
  }
  if (!args.map) throw new StructureError('--map <json> is required');
  if (!args.repo) throw new StructureError('--repo <root> is required');
  return args;
}

function validateRegex(pattern, where) {
  try {
    new RegExp(pattern, 'm');
  } catch (error) {
    throw new StructureError(`${where}: invalid regex: ${error.message}`);
  }
}

function rejectUnknownKeys(value, allowed, where) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new StructureError(`${where}: unknown property "${key}"`);
  }
}

function validateMapStructure(map) {
  if (!map || typeof map !== 'object' || Array.isArray(map)) {
    throw new StructureError('map root must be an object');
  }
  rejectUnknownKeys(map, MAP_KEYS, 'map');
  for (const key of ['name', 'repo', 'version']) {
    if (typeof map[key] !== 'string' || map[key].trim() === '') {
      throw new StructureError(`map.${key} must be a non-empty string`);
    }
  }
  if (!Array.isArray(map.claims) || map.claims.length === 0) {
    throw new StructureError('map.claims must be a non-empty array');
  }
  const ids = new Set();
  map.claims.forEach((claim, index) => {
    const where = `claims[${index}]`;
    if (!claim || typeof claim !== 'object' || Array.isArray(claim)) {
      throw new StructureError(`${where} must be an object`);
    }
    rejectUnknownKeys(claim, CLAIM_KEYS, where);
    if (typeof claim.id !== 'string' || !KEBAB.test(claim.id)) {
      throw new StructureError(`${where}.id must be kebab-case`);
    }
    if (ids.has(claim.id)) throw new StructureError(`duplicate claim id: ${claim.id}`);
    ids.add(claim.id);
    if (typeof claim.atom !== 'string' || claim.atom.trim() === '') {
      throw new StructureError(`${claim.id}.atom must be a non-empty string`);
    }
    if (!LAYERS.has(claim.layer)) {
      throw new StructureError(`${claim.id}.layer must be code, doc or meta`);
    }
    if (claim.expected !== true && claim.expected !== false && claim.expected !== 'unknown-audit') {
      throw new StructureError(`${claim.id}.expected must be true, false or "unknown-audit"`);
    }
    if (!Array.isArray(claim.probes) || claim.probes.length === 0) {
      throw new StructureError(`${claim.id}.probes must be a non-empty array`);
    }
    claim.probes.forEach((probe, pIndex) => {
      const pWhere = `${claim.id}.probes[${pIndex}]`;
      if (!probe || typeof probe !== 'object' || Array.isArray(probe)) {
        throw new StructureError(`${pWhere} must be an object`);
      }
      rejectUnknownKeys(probe, PROBE_KEYS, pWhere);
      if (!PROBE_TYPES.has(probe.type)) {
        throw new StructureError(`${pWhere}.type is not a supported probe type`);
      }
      if (typeof probe.target !== 'string' || probe.target.trim() === '') {
        throw new StructureError(`${pWhere}.target must be a non-empty repo-relative path`);
      }
      if (probe.type === 'file-contains' || probe.type === 'file-not-contains') {
        if (typeof probe.pattern !== 'string' || probe.pattern === '') {
          throw new StructureError(`${pWhere}.pattern is required for ${probe.type}`);
        }
        validateRegex(probe.pattern, `${pWhere}.pattern`);
      } else if (probe.pattern !== undefined) {
        validateRegex(probe.pattern, `${pWhere}.pattern`);
      }
      if (probe.type === 'file-count') {
        if (typeof probe.glob !== 'string' || probe.glob === '') {
          throw new StructureError(`${pWhere}.glob is required for file-count`);
        }
        if (!Number.isInteger(probe.min) || probe.min < 0) {
          throw new StructureError(`${pWhere}.min must be a non-negative integer for file-count`);
        }
      }
    });
    if (!claim.evidence || typeof claim.evidence !== 'object' || Array.isArray(claim.evidence)) {
      throw new StructureError(`${claim.id}.evidence must be an object`);
    }
    rejectUnknownKeys(claim.evidence, EVIDENCE_KEYS, `${claim.id}.evidence`);
    if (typeof claim.evidence.source !== 'string' || claim.evidence.source.trim() === '') {
      throw new StructureError(`${claim.id}.evidence.source must be a non-empty string`);
    }
    if (typeof claim.evidence.ref !== 'string' || claim.evidence.ref.trim() === '') {
      throw new StructureError(`${claim.id}.evidence.ref must be a non-empty string`);
    }
    if (typeof claim.evidence.verified !== 'boolean') {
      throw new StructureError(`${claim.id}.evidence.verified must be a boolean`);
    }
    if (typeof claim.evidence.date !== 'string' || !DATE_RE.test(claim.evidence.date)) {
      throw new StructureError(`${claim.id}.evidence.date must be YYYY-MM-DD`);
    }
    if (claim.drift_docs !== undefined) {
      if (!Array.isArray(claim.drift_docs)) {
        throw new StructureError(`${claim.id}.drift_docs must be an array`);
      }
      claim.drift_docs.forEach((drift, dIndex) => {
        const dWhere = `${claim.id}.drift_docs[${dIndex}]`;
        if (!drift || typeof drift !== 'object' || Array.isArray(drift)) {
          throw new StructureError(`${dWhere} must be an object`);
        }
        rejectUnknownKeys(drift, DRIFT_KEYS, dWhere);
        if (typeof drift.file !== 'string' || drift.file.trim() === '') {
          throw new StructureError(`${dWhere}.file must be a non-empty string`);
        }
        if (drift.line !== undefined && (!Number.isInteger(drift.line) || drift.line < 1)) {
          throw new StructureError(`${dWhere}.line must be a positive integer`);
        }
        if (typeof drift.wrong_claim !== 'string' || drift.wrong_claim.trim() === '') {
          throw new StructureError(`${dWhere}.wrong_claim must be a non-empty string`);
        }
        if (typeof drift.pattern !== 'string' || drift.pattern === '') {
          throw new StructureError(`${dWhere}.pattern must be a non-empty regex string`);
        }
        validateRegex(drift.pattern, `${dWhere}.pattern`);
      });
    }
  });
}

function normalizeRel(value) {
  return value.replace(/\\/g, '/').replace(/^\.\//, '');
}

function hasGlob(value) {
  return /[*?]/.test(value);
}

function globToRegExp(glob) {
  const normalized = normalizeRel(glob);
  let out = '^';
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          out += '(?:.*/)?';
          i += 2;
        } else {
          out += '.*';
          i += 1;
        }
      } else {
        out += '[^/]*';
      }
    } else if (ch === '?') {
      out += '[^/]';
    } else {
      out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  out += '$';
  return new RegExp(out);
}

function safeResolve(root, rel) {
  const normalized = normalizeRel(rel);
  const resolved = path.resolve(root, normalized);
  const relative = path.relative(root, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return resolved;
}

function walkEntries(root, startAbs) {
  const out = [];
  const rootReal = path.resolve(root);
  function walk(absDir) {
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const abs = path.join(absDir, entry.name);
      const rel = normalizeRel(path.relative(rootReal, abs));
      const isDir = entry.isDirectory();
      if (isDir && (SKIP_DIR_NAMES.has(entry.name) || SKIP_REL_DIRS.has(rel))) continue;
      out.push({ abs, rel, isDir, isFile: entry.isFile() });
      if (isDir) walk(abs);
    }
  }
  walk(startAbs);
  return out;
}

function expandTarget(root, target, wantDirs) {
  const normalized = normalizeRel(target);
  if (!hasGlob(normalized)) {
    const abs = safeResolve(root, normalized);
    if (!abs || !existsSync(abs)) return [];
    const isDir = statSync(abs).isDirectory();
    if (wantDirs && !isDir) return [];
    if (!wantDirs && isDir) {
      // file-exists does not treat directories as files
      return [];
    }
    return [normalized];
  }
  const re = globToRegExp(normalized);
  return walkEntries(root, root)
    .filter((entry) => (wantDirs ? entry.isDir : entry.isFile) && re.test(entry.rel))
    .map((entry) => entry.rel)
    .sort();
}

function countFiles(root, target, glob) {
  const baseRel = normalizeRel(target);
  const baseAbs = safeResolve(root, baseRel);
  if (!baseAbs || !existsSync(baseAbs) || !statSync(baseAbs).isDirectory()) return null;
  const re = globToRegExp(glob);
  let count = 0;
  for (const entry of walkEntries(root, baseAbs)) {
    if (!entry.isFile) continue;
    const relFromBase = normalizeRel(path.relative(baseAbs, entry.abs));
    if (re.test(relFromBase)) count += 1;
  }
  return count;
}

function lineOfIndex(text, index) {
  return text.slice(0, index).split('\n').length;
}

function runProbe(root, probe) {
  const base = { type: probe.type, target: probe.target };
  if (probe.type === 'file-exists' || probe.type === 'dir-exists') {
    const matches = expandTarget(root, probe.target, probe.type === 'dir-exists');
    return {
      ...base,
      result: matches.length > 0,
      detail: matches.length > 0 ? `found ${matches.slice(0, 3).join(', ')}${matches.length > 3 ? ', …' : ''}` : 'not found',
    };
  }
  if (probe.type === 'file-contains' || probe.type === 'file-not-contains') {
    const normalized = normalizeRel(probe.target);
    const abs = safeResolve(root, normalized);
    if (!abs || !existsSync(abs) || !statSync(abs).isFile()) {
      return { ...base, pattern: probe.pattern, result: false, matched: false, detail: 'target file missing' };
    }
    const text = readFileSync(abs, 'utf8');
    const re = new RegExp(probe.pattern, 'm');
    const match = re.exec(text);
    const matched = match !== null;
    const result = probe.type === 'file-contains' ? matched : !matched;
    return {
      ...base,
      pattern: probe.pattern,
      result,
      matched,
      line: matched ? lineOfIndex(text, match.index) : null,
      detail: matched
        ? `pattern matched at line ${lineOfIndex(text, match.index)}`
        : 'pattern not present',
    };
  }
  if (probe.type === 'file-count') {
    const count = countFiles(root, probe.target, probe.glob);
    if (count === null) {
      return { ...base, glob: probe.glob, min: probe.min, result: false, count: null, detail: 'target directory missing' };
    }
    return {
      ...base,
      glob: probe.glob,
      min: probe.min,
      count,
      result: count >= probe.min,
      detail: `${count} matching file(s), minimum ${probe.min}`,
    };
  }
  return { ...base, result: false, detail: 'unsupported probe type' };
}

function evaluateClaim(root, claim) {
  const probes = claim.probes.map((probe) => runProbe(root, probe));
  const drifts = (claim.drift_docs || []).map((drift) => {
    const normalized = normalizeRel(drift.file);
    const abs = safeResolve(root, normalized);
    if (!abs || !existsSync(abs) || !statSync(abs).isFile()) {
      return { ...drift, file: normalized, present: true, line: null, missing: true };
    }
    const text = readFileSync(abs, 'utf8');
    const re = new RegExp(drift.pattern, 'm');
    const match = re.exec(text);
    return {
      ...drift,
      file: normalized,
      present: match !== null,
      line: match ? lineOfIndex(text, match.index) : null,
    };
  });

  let status;
  let measured;
  if (claim.expected === 'unknown-audit') {
    status = 'audit';
    const matches = probes.filter((probe) => probe.result).length;
    measured = `probes matched ${matches}/${probes.length}`;
  } else {
    const values = probes.map((probe) => probe.result);
    if (values.every((value) => value === true)) measured = true;
    else if (values.every((value) => value === false)) measured = false;
    else measured = 'mixed';
    status = measured === claim.expected ? 'match' : 'mismatch';
  }
  return { claim, probes, drifts, measured, status };
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function describeProbe(probe) {
  if (probe.type === 'file-count') return `file-count ${probe.target} ${probe.glob} >= ${probe.min}`;
  if (probe.pattern !== undefined) return `${probe.type} ${probe.target} /${probe.pattern}/`;
  return `${probe.type} ${probe.target}`;
}

function claimDriftEntries(entry) {
  const drifts = [];
  if (entry.status === 'mismatch') {
    const probeDetails = entry.probes
      .map((p) => `${describeProbe(p)} -> ${p.result}${p.detail ? ` (${p.detail})` : ''}`)
      .join('; ');
    drifts.push({ kind: 'probe', detail: probeDetails });
  }
  for (const drift of entry.drifts) {
    if (drift.present) {
      const where = drift.missing
        ? `${drift.file} (missing)`
        : `${drift.file}${drift.line ? `:${drift.line}` : ''}`;
      drifts.push({ kind: 'doc', detail: `${where} still matches /${drift.pattern}/ (${drift.wrong_claim})` });
    }
  }
  return drifts;
}

function renderDriftReport(evaluations, map) {
  const total = evaluations.length;
  const auditCount = evaluations.filter((e) => e.status === 'audit').length;
  const driftCount = evaluations.filter(
    (e) => e.status === 'mismatch' || e.drifts.some((drift) => drift.present),
  ).length;
  const matchCount = total - auditCount - driftCount;
  const lines = [
    '<!-- GENERATED by check-capability-claims — do not edit by hand -->',
    '# Capability Drift Report',
    '',
    `Map: \`${map.name}\` · repo: \`${map.repo}\` · map version: ${map.version}`,
    '',
    `Claims: ${total} · matched: ${matchCount} · drifted: ${driftCount} · audit needed: ${auditCount}`,
    '',
    '| claim | expected | measured | docs affected | action |',
    '|---|---|---|---|---|',
  ];
  for (const entry of evaluations) {
    const docsAffected = entry.drifts
      .filter((drift) => drift.present)
      .map((drift) => `${drift.file}${drift.line ? `:${drift.line}` : drift.missing ? ' (missing)' : ''}`);
    if (docsAffected.length === 0 && entry.status === 'mismatch') {
      docsAffected.push(...entry.claim.probes.map((probe) => probe.target));
    }
    let action;
    if (entry.status === 'audit') action = 'AUDIT NEEDED';
    else if (entry.drifts.some((drift) => drift.present)) action = 'fix docs so pattern disappears';
    else if (entry.status === 'mismatch') action = 'update code/map or fix the claim';
    else action = 'none';
    const measured = entry.status === 'audit'
      ? 'unknown-audit (AUDIT NEEDED)'
      : entry.status === 'mismatch'
        ? `drift (${String(entry.measured)})`
        : String(entry.measured);
    lines.push(
      `| \`${escapeCell(entry.claim.id)}\` — ${escapeCell(entry.claim.atom)} | ${escapeCell(String(entry.claim.expected))} | ${escapeCell(measured)} | ${escapeCell(docsAffected.length ? docsAffected.join(', ') : '—')} | ${escapeCell(action)} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function renderMatrix(evaluations, map, docFace) {
  const lines = [];
  if (docFace) lines.push(`<!-- doc-face: ${docFace} -->`);
  lines.push(
    '<!-- GENERATED by check-capability-claims — do not edit by hand -->',
    '# Capability Matrix',
    '',
    `Generated from \`${map.name}\` (repo: \`${map.repo}\`, map version ${map.version}). Edit the claim-probe map, not this file.`,
    '',
    '| capability | status | measured-by probe | evidence | last-verified |',
    '|---|---|---|---|---|',
  );
  for (const entry of evaluations) {
    const { claim } = entry;
    let status;
    if (entry.status === 'audit') status = 'AUDIT NEEDED';
    else if (entry.status === 'mismatch') status = 'DRIFT';
    else status = entry.measured ? 'verified present' : 'verified absent (gap)';
    const probes = claim.probes.map(describeProbe).join('; ');
    const evidence = `${claim.evidence.source} — ${claim.evidence.ref} (verified: ${claim.evidence.verified ? 'yes' : 'no'}, ${claim.evidence.date})`;
    const lastVerified = claim.evidence.verified ? claim.evidence.date : '—';
    lines.push(
      `| \`${escapeCell(claim.id)}\` — ${escapeCell(claim.atom)} | ${escapeCell(status)} | ${escapeCell(probes)} | ${escapeCell(evidence)} | ${escapeCell(lastVerified)} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

function main() {
  let args;
  let map;
  let root;
  try {
    args = parseArgs(process.argv.slice(2));
    root = path.resolve(args.repo);
    if (!existsSync(root) || !statSync(root).isDirectory()) {
      throw new StructureError(`repo root does not exist or is not a directory: ${args.repo}`);
    }
    let raw;
    try {
      raw = readFileSync(args.map, 'utf8');
    } catch (error) {
      throw new StructureError(`cannot read map ${args.map}: ${error.message}`);
    }
    try {
      map = JSON.parse(raw);
    } catch (error) {
      throw new StructureError(`map is not valid JSON: ${error.message}`);
    }
    validateMapStructure(map);
  } catch (error) {
    if (error instanceof StructureError) {
      console.error(`capability-claims: ${error.message}`);
      console.error(usage());
      process.exit(2);
    }
    throw error;
  }

  const evaluations = map.claims.map((claim) => evaluateClaim(root, claim));
  let hasDrift = false;
  let strictFailures = 0;
  const consoleLines = [];

  for (const entry of evaluations) {
    const drifts = claimDriftEntries(entry);
    if (entry.status === 'audit') {
      consoleLines.push(`AUDIT NEEDED ${entry.claim.id}: ${entry.claim.atom} (${entry.measured})`);
    }
    for (const drift of drifts) {
      hasDrift = true;
      consoleLines.push(`DRIFT ${entry.claim.id}: ${drift.kind === 'doc' ? 'doc ' : ''}${drift.detail}`);
    }
    if (
      args.strict &&
      entry.claim.expected !== 'unknown-audit' &&
      entry.claim.evidence.verified !== true
    ) {
      strictFailures += 1;
      consoleLines.push(`STRICT ${entry.claim.id}: evidence is not verified`);
    }
  }

  const total = evaluations.length;
  const drifted = evaluations.filter(
    (entry) => entry.status === 'mismatch' || entry.drifts.some((drift) => drift.present),
  ).length;
  const auditNeeded = evaluations.filter((entry) => entry.status === 'audit').length;
  consoleLines.push(
    `capability-claims: ${total} claims, ${drifted} drifted, ${auditNeeded} audit needed${args.strict ? `, ${strictFailures} strict failure(s)` : ''}`,
  );

  if (args.report) {
    const out = path.resolve(args.report);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, renderDriftReport(evaluations, map));
    consoleLines.push(`report written: ${out}`);
  }
  if (args.matrix) {
    const out = path.resolve(args.matrix);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, renderMatrix(evaluations, map, args.docFace));
    consoleLines.push(`matrix written: ${out}`);
  }

  console.log(consoleLines.join('\n'));
  const failed = hasDrift || strictFailures > 0;
  if (failed) {
    console.error('capability-claims: drift or strict failure found');
    process.exit(1);
  }
  console.log('capability-claims: OK');
}

main();
