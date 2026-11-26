#!/usr/bin/env node
/**
 * Documentation guard for CI.
 *
 * Checks:
 *  - required documents exist,
 *  - every relative Markdown link resolves,
 *  - npm script references in README exist in package.json,
 *  - public-facing docs contain no unsupported certification or performance
 *    claims,
 *  - TEST_REPORT.md is generated and does not carry manual sign-off or
 *    compliance-evidence tables.
 *
 * Run: node scripts/check-docs.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const REQUIRED_FILES = [
  'README.md',
  'PRIVACY.md',
  'SECURITY.md',
  'TEST_REPORT.md',
  'LICENSE',
  'docs/status/claim-matrix.md',
  'docs/status/baseline.md',
  'docs/security/threat-model-v2.md',
  'docs/security/protection-status.md',
  'docs/security/vault-encryption.md',
  'docs/security/audit-log.md',
  'docs/security/dpia-draft.md',
  'docs/release/extension-id.md',
  'docs/release/managed-policy-test-plan.md',
  'docs/release/chrome-permissions.md',
  'docs/user/README.md',
  'docs/developer/building.md',
  'native-messaging-host/README.md',
];

/** Directories that are build output, dependencies, or vendored tooling. */
const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'crate/target',
  'crate/pkg',
  'test-results',
  'playwright-report',
]);

/** Public-facing docs that must not carry unsupported claims. */
const CLAIM_SCAN_PREFIXES = [
  'README.md',
  'TEST_REPORT.md',
  'PRIVACY.md',
  'SECURITY.md',
  'TERMS.md',
  'docs/user/',
  'docs/release/',
  'docs/developer/',
];

/**
 * The claim matrix, ADRs, and internal security analyses discuss false or
 * planned claims on purpose. They are the evidence trail, not marketing copy.
 */
const CLAIM_SCAN_EXCLUDE = [
  'docs/status/',
  'docs/adr/',
  'docs/security/',
];

const FORBIDDEN_CLAIMS = [
  { pattern: /\benterprise-grade\b/i, message: '"enterprise-grade" is an unsupported marketing claim' },
  { pattern: /\bKRITIS\s*\/\s*BSI[- ]compliant\b/i, message: 'KRITIS/BSI compliance is not certified' },
  { pattern: /\bBSI[- ]compliant\b/i, message: 'BSI compliance is not certified' },
  { pattern: /\bEU AI Act[^.]*high-risk ready\b/i, message: 'EU AI Act readiness is not certified' },
  { pattern: /\bAnnex IV compliant\b/i, message: 'Annex IV conformity is not certified' },
  { pattern: /\b(ISO\s*27001|ISO\s*42001|SOC\s*2)[^.]*\bcertified\b/i, message: 'Certification is not held' },
  { pattern: /\bcertified\b/i, message: 'No certification is held' },
  { pattern: /\bcompliant\b/i, message: 'No compliance determination is held' },
  { pattern: /\b100\s?%\s*(green|passing|passed|coverage|accurate|compliant|correct|secure|reliable)\b/i, message: 'Remove the unsupported 100% claim or attach evidence' },
  { pattern: /\bnon-bypassable\b/i, message: '"non-bypassable" is false while typing and drag-and-drop are not intercepted' },
  { pattern: /\bimmutable audit log\b/i, message: 'The audit log is tamper-evident, not externally immutable' },
  { pattern: /\b100\s?%\s*(green|passing|passed|coverage|accurate|compliant)\b/i, message: 'Unsupported 100% claim' },
  { pattern: /\bpnpm\b/i, message: 'The repository uses npm, not pnpm' },
  { pattern: /\bgit\s+lfs\b/i, message: 'The repository does not use Git LFS' },
  { pattern: /\bdelivery:edge\b/i, message: 'No delivery:edge script exists' },
  { pattern: /\bpnpm run sbom\b/i, message: 'No SBOM script exists' },
];

const NEGATION = /\b(not|no|never|without|planned|target|beta|stage\s*2|not implemented|does not|is not|nicht|kein|keine|keinen|keiner)\b/i;

const MANUAL_REPORT_SECTIONS = [
  'Compliance Test Evidence',
  'Sign-off',
  'Coverage Summary',
  'Performance Benchmarks',
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const absolute = path.join(dir, entry.name);
    const relative = path.relative(ROOT, absolute);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || SKIP_DIRS.has(relative)) continue;
      walk(absolute, out);
    } else if (entry.isFile()) {
      out.push(relative);
    }
  }
  return out;
}

function read(relative) {
  return fs.readFileSync(path.join(ROOT, relative), 'utf8');
}

function shouldScanClaims(relative) {
  if (CLAIM_SCAN_EXCLUDE.some((prefix) => relative === prefix || relative.startsWith(prefix))) {
    return false;
  }
  return CLAIM_SCAN_PREFIXES.some((prefix) => relative === prefix || relative.startsWith(prefix));
}

function checkRequiredFiles(errors) {
  for (const file of REQUIRED_FILES) {
    if (!fs.existsSync(path.join(ROOT, file))) {
      errors.push(`Missing required document: ${file}`);
    }
  }
}

function extractLinks(markdown) {
  const links = [];
  const pattern = /!?\[[^\]]*\]\(([^)]+)\)/g;
  let match;
  while ((match = pattern.exec(markdown)) !== null) {
    links.push(match[1]);
  }
  return links;
}

function normalizeLinkTarget(raw) {
  let target = raw.trim();
  if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1);
  // Strip an optional Markdown title: `path "title"`.
  target = target.replace(/\s+["'(].*$/, '').trim();
  target = target.split('#')[0].split('?')[0];
  return target;
}

function checkLinks(markdownFiles, errors) {
  for (const file of markdownFiles) {
    const content = read(file);
    for (const link of extractLinks(content)) {
      if (!link || link.startsWith('#')) continue;
      if (/^(https?:|mailto:|tel:|data:)/i.test(link)) continue;
      const target = normalizeLinkTarget(link);
      if (!target) continue;
      const resolved = target.startsWith('/')
        ? path.join(ROOT, target)
        : path.resolve(path.dirname(path.join(ROOT, file)), target);
      if (!fs.existsSync(resolved)) {
        errors.push(`${file}: dead link -> ${link}`);
      }
    }
  }
}

function checkReadmeScripts(errors) {
  const readme = read('README.md');
  const packageJson = JSON.parse(read('package.json'));
  const scripts = packageJson.scripts || {};
  const pattern = /\bnpm run ([A-Za-z0-9:_-]+)/g;
  let match;
  while ((match = pattern.exec(readme)) !== null) {
    const script = match[1];
    if (!(script in scripts)) {
      errors.push(`README.md: refers to missing npm script "${script}"`);
    }
  }
}

function checkClaims(markdownFiles, errors) {
  for (const file of markdownFiles) {
    if (!shouldScanClaims(file)) continue;
    const lines = read(file).split('\n');
    lines.forEach((line, index) => {
      if (NEGATION.test(line)) return;
      for (const rule of FORBIDDEN_CLAIMS) {
        if (rule.pattern.test(line)) {
          errors.push(`${file}:${index + 1}: ${rule.message}`);
        }
      }
    });
  }
}

function checkTestReport(errors) {
  const report = read('TEST_REPORT.md');
  if (!report.includes('<!-- generated:test-report -->')) {
    errors.push('TEST_REPORT.md: missing generated marker; run npm run test:report');
  }
  if (report.includes('Generated:** 2025')) {
    errors.push('TEST_REPORT.md: contains the old manually maintained header');
  }
  for (const section of MANUAL_REPORT_SECTIONS) {
    if (report.includes(section)) {
      errors.push(`TEST_REPORT.md: contains manual section "${section}"`);
    }
  }
}

function main() {
  const errors = [];
  checkRequiredFiles(errors);

  const files = walk(ROOT);
  const markdownFiles = files.filter((file) => file.endsWith('.md'));
  checkLinks(markdownFiles, errors);
  checkReadmeScripts(errors);
  checkClaims(markdownFiles, errors);
  checkTestReport(errors);

  if (errors.length > 0) {
    console.error('Documentation checks failed:');
    for (const error of errors) console.error(`  - ${error}`);
    process.exitCode = 1;
    return;
  }

  console.log(`Documentation checks passed (${markdownFiles.length} Markdown files).`);
}

if (require.main === module) {
  main();
}

module.exports = {
  REQUIRED_FILES,
  FORBIDDEN_CLAIMS,
  extractLinks,
  normalizeLinkTarget,
};
