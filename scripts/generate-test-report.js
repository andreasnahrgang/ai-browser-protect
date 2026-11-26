#!/usr/bin/env node
/**
 * Generate TEST_REPORT.md from the tests that actually ran.
 *
 * Usage:
 *   npm run test:report
 *   node scripts/generate-test-report.js --jest-json test-results/jest.json
 *   node scripts/generate-test-report.js --skip-rust --skip-go --skip-tsc
 *
 * The report contains only measured results. It deliberately has no coverage
 * percentages, performance claims, compliance evidence, or sign-off blocks.
 */

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const REPORT_PATH = path.join(ROOT, 'TEST_REPORT.md');

function parseArgs(argv) {
  const options = {
    jestJson: null,
    skipRust: false,
    skipGo: false,
    skipTsc: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--jest-json') {
      options.jestJson = argv[i + 1];
      i += 1;
    } else if (arg === '--skip-rust') {
      options.skipRust = true;
    } else if (arg === '--skip-go') {
      options.skipGo = true;
    } else if (arg === '--skip-tsc') {
      options.skipTsc = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

function run(command, args, cwd = ROOT) {
  // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process -- local build tool; command and args are fixed literals or operator-controlled build settings, never request/user input.
  const result = spawnSync(command, args, { cwd, encoding: 'utf8' });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error,
  };
}

function gitValue(args) {
  const result = run('git', args);
  return result.status === 0 ? result.stdout.trim() : 'unknown';
}

function runJest(options) {
  if (options.jestJson) {
    return JSON.parse(fs.readFileSync(path.resolve(ROOT, options.jestJson), 'utf8'));
  }
  const outputFile = path.join(os.tmpdir(), `pg-jest-${process.pid}.json`);
  const result = run('npx', [
    'jest',
    '--json',
    `--outputFile=${outputFile}`,
    '--runInBand',
  ]);
  if (!fs.existsSync(outputFile)) {
    throw new Error(`Jest did not produce JSON (exit ${result.status}).\n${result.stderr}`);
  }
  return JSON.parse(fs.readFileSync(outputFile, 'utf8'));
}

function summarizeJest(json) {
  const suites = json.numTotalTestSuites ?? json.testResults?.length ?? 0;
  const total = json.numTotalTests ?? 0;
  const passed = json.numPassedTests ?? 0;
  const failed = json.numFailedTests ?? 0;
  const pending = json.numPendingTests ?? 0;
  const durationMs = (json.testResults || []).reduce(
    (sum, suite) => sum + ((suite.endTime ?? 0) - (suite.startTime ?? 0)),
    0,
  );
  return { suites, total, passed, failed, pending, durationMs };
}

function runRust() {
  const result = run('cargo', ['test', '--manifest-path', 'crate/Cargo.toml']);
  if (result.error && result.error.code === 'ENOENT') {
    return { unavailable: true, passed: 0, failed: 0, ok: false };
  }
  const text = `${result.stdout}\n${result.stderr}`;
  let passed = 0;
  let failed = 0;
  let matches = 0;
  const pattern = /test result: (\w+)\. (\d+) passed; (\d+) failed;/g;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    matches += 1;
    passed += Number(match[2]);
    failed += Number(match[3]);
  }
  if (matches === 0 && result.status !== 0) {
    return { unavailable: true, passed: 0, failed: 0, ok: false };
  }
  return { passed, failed, ok: result.status === 0 };
}

function runGo() {
  const result = run('go', ['test', '-json', './...'], path.join(ROOT, 'native-messaging-host'));
  if (result.error && result.error.code === 'ENOENT') {
    return { unavailable: true, passed: 0, failed: 0, ok: false };
  }
  let passed = 0;
  let failed = 0;
  for (const line of result.stdout.split('\n')) {
    if (!line.trim()) continue;
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (!event.Test) continue;
    if (event.Action === 'pass') passed += 1;
    if (event.Action === 'fail') failed += 1;
  }
  return { passed, failed, ok: result.status === 0 };
}

function runTsc() {
  const result = run(process.execPath, [
    path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc'),
    '--noEmit',
    '-p',
    'tsconfig.json',
  ]);
  return { ok: result.status === 0, stderr: result.stderr.trim() };
}

function formatNumber(value) {
  return Number(value).toLocaleString('en-US');
}

function buildReport({ jest, rust, go, tsc }) {
  const commit = gitValue(['rev-parse', '--short', 'HEAD']);
  const branch = gitValue(['rev-parse', '--abbrev-ref', 'HEAD']);
  const generatedAt = new Date().toISOString();

  const nativeRows = [];
  if (rust) {
    nativeRows.push(
      rust.unavailable
        ? '| Rust | not run | — | — |'
        : `| Rust | ${formatNumber(rust.passed)} | ${formatNumber(rust.failed)} | ${rust.ok ? 'pass' : 'fail'} |`,
    );
  }
  if (go) {
    nativeRows.push(
      go.unavailable
        ? '| Go native messaging host | not run | — | — |'
        : `| Go native messaging host | ${formatNumber(go.passed)} | ${formatNumber(go.failed)} | ${go.ok ? 'pass' : 'fail'} |`,
    );
  }

  const lines = [
    '<!-- generated:test-report -->',
    '# Test Report — Privacy Guardrail',
    '',
    '> Generated by `npm run test:report`. Do not edit this file by hand.',
    '',
    `- **Generated:** ${generatedAt}`,
    `- **Commit:** \`${commit}\``,
    `- **Branch:** \`${branch}\``,
    '',
    '## Summary',
    '',
    '| Suite | Passed | Failed | Total |',
    '|---|---:|---:|---:|',
    `| Jest | ${formatNumber(jest.passed)} | ${formatNumber(jest.failed)} | ${formatNumber(jest.total)} |`,
    ...nativeRows,
    '',
    `- Jest suites: ${formatNumber(jest.suites)}`,
    `- Jest pending/skipped: ${formatNumber(jest.pending)}`,
    `- Jest wall time (sum of suites): ${(jest.durationMs / 1000).toFixed(2)} s`,
    tsc
      ? `- TypeScript (\`tsc --noEmit\`): ${tsc.ok ? 'pass' : 'fail'}`
      : '- TypeScript: not run',
    rust && rust.unavailable
      ? '- Rust: not run on this machine (cargo unavailable); CI runs `npm run test:rust`.'
      : null,
    go && go.unavailable
      ? '- Go: not run on this machine (go unavailable); CI runs `go test ./...`.'
      : null,
    '',
    '## Reproduce',
    '',
    '```bash',
    'npm ci',
    'npm test',
    'npm run test:rust',
    'cd native-messaging-host && go test ./...',
    'npx tsc --noEmit -p tsconfig.json',
    '```',
    '',
    '## What this report does not claim',
    '',
    '- It does not report coverage percentages.',
    '- It does not report performance numbers.',
    '- It does not provide compliance evidence or certification.',
    '- It is not a sign-off by QA, security, or legal.',
    '',
    'The [claim matrix](docs/status/claim-matrix.md) is the authoritative list of',
    'enterprise-facing claims and their evidence.',
    '',
  ];

  if (tsc && !tsc.ok) {
    lines.push('## TypeScript errors', '', '```text', tsc.stderr, '```', '');
  }

  return lines.filter((line) => line !== null).join('\n');
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const jest = summarizeJest(runJest(options));
  const rust = options.skipRust ? null : runRust();
  const go = options.skipGo ? null : runGo();
  const tsc = options.skipTsc ? null : runTsc();

  fs.writeFileSync(REPORT_PATH, buildReport({ jest, rust, go, tsc }), 'utf8');
  console.log(`Wrote ${path.relative(ROOT, REPORT_PATH)}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { summarizeJest, buildReport };
