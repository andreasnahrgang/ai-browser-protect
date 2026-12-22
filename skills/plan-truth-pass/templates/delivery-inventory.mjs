#!/usr/bin/env node
// delivery-inventory.mjs — zero-dependency measurement for built-but-undelivered work.
// Counts commits ahead of the upstream/origin (`git log <upstream>..HEAD --oneline`)
// and checks artifact existence. Read-only.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEFAULT_ARTIFACTS = [
  'package.json',
  'manifest.json',
  'CHANGELOG.md',
  'mcp-server/package.json',
  'vs-plugin/package.json',
  'gateway-service/helm/Chart.yaml',
  'console-web/package.json',
];

function git(repo, args) {
  return execFileSync('git', args, {
    cwd: repo,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function parseArgs(argv) {
  const args = { repo: '.', upstream: null, json: false, artifacts: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') args.json = true;
    else if (arg === '--repo' || arg === '--upstream' || arg === '--artifact') {
      const value = argv[i + 1];
      if (!value) throw new Error(`${arg} requires a value`);
      if (arg === '--repo') args.repo = value;
      if (arg === '--upstream') args.upstream = value;
      if (arg === '--artifact') args.artifacts.push(value);
      i += 1;
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return args;
}

function resolveUpstream(repo, explicit) {
  if (explicit) return explicit;
  try {
    return git(repo, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  } catch {
    for (const candidate of ['origin/main', 'b2b/main']) {
      try {
        git(repo, ['rev-parse', '--verify', '--quiet', candidate]);
        return candidate;
      } catch {
        // try next candidate
      }
    }
    return null;
  }
}

function checkArtifact(repo, artifact) {
  const absolute = path.resolve(repo, artifact);
  const relative = path.relative(repo, absolute);
  const escapes = relative === '..' || relative.startsWith(`..${path.sep}`);
  const insideRepo = !escapes && !path.isAbsolute(relative);
  return {
    artifact: insideRepo ? relative || '.' : artifact,
    present: insideRepo && existsSync(absolute),
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repo = path.resolve(args.repo);
  const upstream = resolveUpstream(repo, args.upstream);
  if (!upstream) {
    console.error('delivery-inventory: no upstream found (configure @{u} or pass --upstream <ref>)');
    process.exit(2);
  }
  const aheadText = git(repo, ['log', `${upstream}..HEAD`, '--oneline']);
  const commits = aheadText ? aheadText.split('\n').filter(Boolean) : [];
  const artifacts = args.artifacts.length > 0 ? args.artifacts : DEFAULT_ARTIFACTS;
  const checks = artifacts.map((artifact) => checkArtifact(repo, artifact));
  const report = {
    repo,
    upstream,
    commitsAhead: commits.length,
    commits,
    artifacts: checks,
  };
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  console.log(`repo: ${repo}`);
  console.log(`upstream: ${upstream}`);
  console.log(`commits ahead of ${upstream}: ${commits.length}`);
  for (const commit of commits) console.log(`  ${commit}`);
  for (const check of checks) {
    console.log(`${check.present ? '[ok]' : '[missing]'} ${check.artifact}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`delivery-inventory: ${error.message}`);
    process.exit(2);
  }
}
