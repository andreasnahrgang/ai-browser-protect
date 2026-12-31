'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT = path.join('docs', 'release', 'sbom.md');
const NESTED_WORKSPACES = [
  { dir: 'console-web', label: 'Administration console (`console-web`)' },
  { dir: 'vs-plugin', label: 'VS Code extension (`vs-plugin`)' },
  { dir: '.bifrost/ui', label: 'Bifrost UI (`.bifrost/ui`)' },
];
const GO_MODULES = [
  { file: 'native-messaging-host/go.mod', label: 'Native messaging host (shipped separately)' },
  { file: 'bifrost-plugin/go.mod', label: 'Bifrost plugin (repository component)' },
  { file: '.bifrost/cli/go.mod', label: 'Bifrost CLI (`.bifrost` submodule tree)' },
  { file: '.bifrost/core/go.mod', label: 'Bifrost core (`.bifrost` submodule tree)' },
  { file: '.bifrost/framework/go.mod', label: 'Bifrost framework (`.bifrost` submodule tree)' },
  { file: '.bifrost/transports/go.mod', label: 'Bifrost transports (`.bifrost` submodule tree)' },
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function escapeCell(value) {
  return String(value == null ? '' : value)
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ');
}

function licenseString(license) {
  if (!license) return '';
  if (typeof license === 'string') return license;
  if (typeof license === 'object' && !Array.isArray(license)) {
    return license.type || license.name || JSON.stringify(license);
  }
  return String(license);
}

function packageNameFromLockKey(key) {
  const marker = 'node_modules/';
  const index = key.lastIndexOf(marker);
  return index >= 0 ? key.slice(index + marker.length) : key;
}

function parsePackageLock(lock, directDependencies = {}) {
  const packages = lock && typeof lock === 'object' ? lock.packages || {} : {};
  const rows = [];
  for (const [key, entry] of Object.entries(packages)) {
    if (!key || !entry || typeof entry !== 'object') continue;
    if (entry.dev === true) continue;
    if (entry.link === true) continue;
    const name = packageNameFromLockKey(key);
    if (!name || !entry.version) continue;
    const directKey = `node_modules/${name}`;
    rows.push({
      name,
      version: String(entry.version),
      license: licenseString(entry.license),
      direct: key === directKey && Object.prototype.hasOwnProperty.call(directDependencies || {}, name),
      key,
    });
  }
  const unique = new Map();
  for (const row of rows) {
    const key = `${row.name}@${row.version}`;
    const existing = unique.get(key);
    if (existing) {
      existing.direct = existing.direct || row.direct;
      if (!existing.license && row.license) existing.license = row.license;
    } else {
      unique.set(key, row);
    }
  }
  const deduped = Array.from(unique.values());
  deduped.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return deduped;
}

function parsePackageLockSummary(lock) {
  const packages = lock && typeof lock === 'object' ? lock.packages || {} : {};
  let total = 0;
  let production = 0;
  for (const [key, entry] of Object.entries(packages)) {
    if (!key || !entry || typeof entry !== 'object') continue;
    if (!entry.version || entry.link === true) continue;
    total += 1;
    if (entry.dev !== true) production += 1;
  }
  return { total, production };
}

function parseCargoLock(text) {
  const blocks = text.split(/\[\[package\]\]/).slice(1);
  const rows = [];
  for (const block of blocks) {
    const nameMatch = block.match(/^\s*name\s*=\s*"([^"]+)"/m);
    const versionMatch = block.match(/^\s*version\s*=\s*"([^"]+)"/m);
    if (!nameMatch || !versionMatch) continue;
    const sourceMatch = block.match(/^\s*source\s*=\s*"([^"]+)"/m);
    rows.push({
      name: nameMatch[1],
      version: versionMatch[1],
      source: sourceMatch ? sourceMatch[1] : 'local',
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version));
  return rows;
}

function parseGoMod(text) {
  const lines = text.split(/\r?\n/);
  const modules = [];
  let inRequireBlock = false;
  const add = (line, module, version) => {
    modules.push({
      path: module,
      version,
      indirect: line.includes('// indirect'),
    });
  };
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed === 'require (') {
      inRequireBlock = true;
      continue;
    }
    if (inRequireBlock && trimmed === ')') {
      inRequireBlock = false;
      continue;
    }
    const withoutComment = trimmed.includes(' // ') ? trimmed.slice(0, trimmed.indexOf(' // ')).trim() : trimmed;
    if (inRequireBlock) {
      const match = withoutComment.match(/^(\S+)\s+(v\S+)/);
      if (match) add(trimmed, match[1], match[2]);
      continue;
    }
    const single = withoutComment.match(/^require\s+(\S+)\s+(v\S+)/);
    if (single) add(trimmed, single[1], single[2]);
  }
  modules.sort((a, b) => a.path.localeCompare(b.path) || a.version.localeCompare(b.version));
  return modules;
}

function countLicenses(rows) {
  const counts = new Map();
  for (const row of rows) {
    const key = row.license || '(not declared in lockfile)';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function generateReport(rootDir = ROOT) {
  const readText = (relative) => fs.readFileSync(path.join(rootDir, relative), 'utf8');
  const readJsonRelative = (relative) => JSON.parse(readText(relative));
  const packageJson = readJsonRelative('package.json');
  const packageLock = readJsonRelative('package-lock.json');
  const rootRows = parsePackageLock(packageLock, packageJson.dependencies || {});
  const rootLockSummary = parsePackageLockSummary(packageLock);
  const crateToml = readText('crate/Cargo.toml');
  const crateVersion = (crateToml.match(/^\s*version\s*=\s*"([^"]+)"/m) || [])[1] || 'unknown';
  const crateLock = parseCargoLock(readText('crate/Cargo.lock'));
  const goData = GO_MODULES.map((entry) => {
    const filePath = path.join(rootDir, entry.file);
    if (!fs.existsSync(filePath)) return { ...entry, exists: false, modules: [] };
    return { ...entry, exists: true, modules: parseGoMod(fs.readFileSync(filePath, 'utf8')) };
  });
  const nestedData = NESTED_WORKSPACES.map((entry) => {
    const lockPath = path.join(rootDir, entry.dir, 'package-lock.json');
    const packagePath = path.join(rootDir, entry.dir, 'package.json');
    if (!fs.existsSync(lockPath)) return { ...entry, exists: false, rows: [], summary: { total: 0, production: 0 } };
    const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    const pkg = fs.existsSync(packagePath) ? JSON.parse(fs.readFileSync(packagePath, 'utf8')) : {};
    return {
      ...entry,
      exists: true,
      rows: parsePackageLock(lock, pkg.dependencies || {}),
      summary: parsePackageLockSummary(lock),
    };
  });

  const lines = [];
  const push = (...values) => lines.push(...values);
  push(
    '<!-- doc-face: generated -->',
    '# SBOM component inventory',
    '',
    '> **Generated file — do not edit by hand.** Regenerate with `npm run sbom:report`.',
    '> The workflow `.github/workflows/sbom-report.yml` checks this list on dependency changes and pull requests, runs weekly, and commits a refreshed list on `main` when lockfiles change.',
    '',
    'This is the human-readable, Git-tracked SBOM component list for the repository. The machine-readable CycloneDX SBOM is produced as the signed `ai-browser-protect-sbom` CI artifact (`sbom.cyclonedx.json` plus `.sha256` and `.sigstore.json`; see [verifying-artifacts.md](verifying-artifacts.md)). The local `npm run sbom` command writes an npm-only CycloneDX file that is intentionally Git-ignored.',
    '',
    'It is a supply-chain transparency inventory, not a legal certification and not a guarantee that every transitive or build-time component is complete. See [Known limits](#known-limits).',
    '',
    '## Product and runtime components',
    '',
    '| Component | Version / revision | License | Evidence / note |',
    '| --- | --- | --- | --- |',
    `| ai browser protect Enterprise browser extension | ${escapeCell(packageJson.version)} | Apache-2.0 | Root \`package.json\`; CWS release artifact; keyless manifest |`,
    `| privacy-guardrail-wasm (Rust/WASM detection core) | ${escapeCell(crateVersion)} | Apache-2.0 | \`crate/Cargo.toml\`, \`crate/Cargo.lock\` |`,
    `| pgscan (Rust gate CLI) | ${escapeCell(crateVersion)} | Apache-2.0 | \`crate/src/bin/pgscan.rs\`; separate release binary |`,
    '| Local NER model: `bardsai/eu-pii-anonimization-multilang` (BardsAI EU multilingual) | HF revision `6de9f686549277a3dd4233ebce14d8117ffbe128`; packaged `model_q4f16` | Apache-2.0 | `docs/developer/model-assets.md`, `THIRD_PARTY_NOTICES.md`; prepared model files are release artifacts |',
    '| `@huggingface/transformers` | 4.2.0 | Apache-2.0 | Root production dependency; `THIRD_PARTY_NOTICES.md` |',
    '| `onnxruntime-web` | 1.26.0-dev.20260416-b7804b056c | MIT | Packaged WebGPU/asyncify and CPU/WASM runtime assets; `THIRD_PARTY_NOTICES.md` |',
    '| Native messaging host (Go) | module `privacyguardrail/native-messaging-host` | Apache-2.0 | `native-messaging-host/go.mod`; standard library only (0 external modules) |',
    '| Browser WebExtension permissions / hosts | see `manifest.enterprise.json` | n/a | Four chat host origins for three applications: `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com` |',
    '',
    '## SBOM artifacts and update process',
    '',
    '- **Machine-readable release SBOM:** `sbom.cyclonedx.json` generated in CI with Syft over the checkout, checksummed, signed keyless with cosign (`.sigstore.json`) and uploaded as `ai-browser-protect-sbom`. Retention is 14 days; download and archive it with each release.',
    '- **Local npm baseline:** `npm run sbom` runs `scripts/generate-sbom.js` (`npm sbom --package-lock-only --omit=dev --sbom-format=cyclonedx`) and appends the local `pgscan` component. Output `sbom.cyclonedx.json` is Git-ignored.',
    '- **This tracked list:** `npm run sbom:report` runs `scripts/generate-sbom-report.js`; `npm run sbom:report:check` fails if this file is stale.',
    '- **Automation:** `.github/workflows/sbom-report.yml` runs on dependency-manifest pushes, pull requests, weekly schedule, and `workflow_dispatch`. On `main` it commits a refreshed `docs/release/sbom.md`; on pull requests it fails on stale output.',
    '',
    `## Root production npm packages (${rootRows.length} in lockfile; ${rootLockSummary.production} production of ${rootLockSummary.total} total)`,
    '',
    'Source: `package-lock.json` (`lockfileVersion` ' + String(packageLock.lockfileVersion) + '), omitting `dev: true`. Direct means declared in root `package.json` `dependencies`.',
    '',
    '| Package | Version | Direct | License (lockfile) |',
    '| --- | --- | --- | --- |',
  );
  for (const row of rootRows) {
    push(`| ${escapeCell(row.name)} | ${escapeCell(row.version)} | ${row.direct ? 'yes' : 'no'} | ${escapeCell(row.license || 'not declared')} |`);
  }
  push('', '### Root npm production license summary', '', '| License | Packages |', '| --- | ---: |');
  for (const [license, count] of countLicenses(rootRows)) {
    push(`| ${escapeCell(license)} | ${count} |`);
  }

  push(
    '',
    '## Workspace npm lockfiles',
    '',
    '| Workspace | Lockfile | Production packages | Total packages |',
    '| --- | --- | ---: | ---: |',
  );
  for (const entry of nestedData) {
    push(`| ${escapeCell(entry.label)} | \`${entry.dir}/package-lock.json\` | ${entry.summary.production} | ${entry.summary.total} |`);
  }
  for (const entry of nestedData) {
    push('', `### ${entry.label} — production npm packages (${entry.rows.length})`, '');
    if (!entry.exists) {
      push('Lockfile not present in this checkout.');
      continue;
    }
    if (entry.rows.length === 0) {
      push(`No production packages are flagged in \`${entry.dir}/package-lock.json\` (${entry.summary.total} total packages are marked development/build tooling in the lockfile).`);
      continue;
    }
    push('<details>', `<summary>Show ${entry.rows.length} packages</summary>`, '', '| Package | Version | Direct | License (lockfile) |', '| --- | --- | --- | --- |');
    for (const row of entry.rows) {
      push(`| ${escapeCell(row.name)} | ${escapeCell(row.version)} | ${row.direct ? 'yes' : 'no'} | ${escapeCell(row.license || 'not declared')} |`);
    }
    push('', '</details>');
  }

  push(
    '',
    `## Rust crates (\`crate/Cargo.lock\`: ${crateLock.length} packages)`,
    '',
    '| Crate | Version | Source |',
    '| --- | --- | --- |',
  );
  for (const row of crateLock) {
    push(`| ${escapeCell(row.name)} | ${escapeCell(row.version)} | ${escapeCell(row.source)} |`);
  }

  push('', '## Go modules', '', '| Module root | Go requirements | Note |', '| --- | ---: | --- |');
  for (const entry of goData) {
    const label = entry.exists ? entry.file : `${entry.file} (missing)`;
    push(`| \`${label}\` | ${entry.modules.length} | ${escapeCell(entry.label)} |`);
  }
  for (const entry of goData) {
    push('', `### ${entry.label} — \`${entry.file}\` (${entry.modules.length})`, '');
    if (!entry.exists) {
      push('go.mod not present in this checkout.');
      continue;
    }
    if (entry.modules.length === 0) {
      push('No external modules declared (Go standard library only).');
      continue;
    }
    push('<details>', `<summary>Show ${entry.modules.length} requirements</summary>`, '', '| Module | Version | Indirect |', '| --- | --- | --- |');
    for (const mod of entry.modules) {
      push(`| ${escapeCell(mod.path)} | ${escapeCell(mod.version)} | ${mod.indirect ? 'yes' : 'no'} |`);
    }
    push('', '</details>');
  }

  push(
    '',
    '## Update and verification',
    '',
    '```bash',
    'npm run sbom:report          # regenerate docs/release/sbom.md',
    'npm run sbom:report:check    # fail if docs/release/sbom.md is stale',
    'npm run sbom                 # local npm-only CycloneDX baseline (gitignored)',
    '```',
    '',
    'For a release, download the signed `ai-browser-protect-sbom` artifact from the matching GitHub Actions run, verify its SHA-256 and Sigstore bundle as described in [verifying-artifacts.md](verifying-artifacts.md), and archive it with the release ZIP and this inventory.',
    '',
    '## Known limits',
    '',
    '- This tracked Markdown inventory is generated from committed lockfiles and manifests; it does not query the network for newer versions or vulnerabilities, and it is not a vulnerability database.',
    '- Root and workspace npm tables include packages that lockfiles mark as production (`dev !== true`). Build-only/dev dependencies remain visible in the lockfiles and in the Syft repository-wide SBOM when present in the checkout.',
    '- Go `go.sum` transitive closure, indirect platform modules, and build-image/toolchain packages are not enumerated here; `go.mod` requirements and the repository-wide Syft SBOM cover the module graph present at build time.',
    '- Prepared local model files (`models/ner/...`) and built WASM binaries are release artifacts ignored by Git; this file records their source revision and license but not binary hashes. Release checksums and signatures live in `verifying-artifacts.md` and the release artifact directory.',
    '- A license string in `package-lock.json` is the lockfile declaration; review `THIRD_PARTY_NOTICES.md` and upstream license files for authoritative terms.',
    '- No statement here is a legal opinion or a KRITIS/CRA/NIS2 conformity certification. See [kritis-package/README.md](kritis-package/README.md) for the separate KRITIS evidence package and open gaps.',
    '',
  );

  return lines.join('\n');
}

function parseArgs(argv) {
  const result = { output: DEFAULT_OUTPUT, check: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') {
      result.check = true;
    } else if (arg === '--output') {
      const value = argv[++i];
      if (!value) throw new Error('--output requires a path');
      result.output = value;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return result;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const outputPath = path.isAbsolute(args.output) ? args.output : path.join(ROOT, args.output);
  const report = generateReport(ROOT);
  if (args.check) {
    if (!fs.existsSync(outputPath)) {
      console.error(`Missing generated SBOM report: ${path.relative(ROOT, outputPath)}`);
      process.exit(1);
    }
    const existing = fs.readFileSync(outputPath, 'utf8');
    if (existing !== report) {
      console.error(`Generated SBOM report is stale: run npm run sbom:report (${path.relative(ROOT, outputPath)})`);
      process.exit(1);
    }
    console.log(`SBOM report is current: ${path.relative(ROOT, outputPath)}`);
    return;
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, report);
  console.log(`Wrote ${path.relative(ROOT, outputPath)}`);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error && error.message ? error.message : String(error));
    process.exitCode = 1;
  }
}

module.exports = {
  parseArgs,
  parsePackageLock,
  parseCargoLock,
  parseGoMod,
  generateReport,
};
