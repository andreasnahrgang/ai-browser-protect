#!/usr/bin/env node
/**
 * Single source for the compatibility matrix.
 *
 * Reads compatibility/manifest.json, resolves each variant/core version from
 * its declared source and fails on drift or invalid entries. `--write`
 * regenerates docs/status/compatibility.md from the manifest.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const manifestPath = path.join(root, 'compatibility', 'manifest.json');
const docPath = path.join(root, 'docs', 'status', 'compatibility.md');
const write = process.argv.includes('--write');
const errors = [];

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

function versionFrom(source) {
  if (typeof source?.literal === 'string') return source.literal;
  if (typeof source?.from !== 'string') {
    errors.push('version entry needs "from" or "literal"');
    return '?';
  }
  const file = path.join(root, source.from);
  if (!existsSync(file)) {
    errors.push(`version source missing: ${source.from}`);
    return '?';
  }
  const text = readFileSync(file, 'utf8');
  if (source.from.endsWith('package.json')) {
    const parsed = JSON.parse(text);
    if (typeof parsed.version !== 'string') {
      errors.push(`no version in ${source.from}`);
      return '?';
    }
    return parsed.version;
  }
  const match = text.match(/^version\s*=\s*"([^"]+)"/m);
  if (!match) {
    errors.push(`no version in ${source.from}`);
    return '?';
  }
  return match[1];
}

function validateEvidence(entry) {
  for (const item of entry.evidence ?? []) {
    if (!item.path || !item.command) {
      errors.push(`${entry.id}: evidence needs path and command`);
    } else if (!existsSync(path.join(root, item.path))) {
      errors.push(`${entry.id}: evidence path missing: ${item.path}`);
    }
  }
}

if (manifest.schemaVersion !== 1) errors.push('manifest.schemaVersion must be 1');
if (typeof manifest.core?.compatibleRange !== 'string' || !manifest.core.compatibleRange) {
  errors.push('core.compatibleRange is required');
}
if (!Number.isInteger(manifest.companySecrets?.schemaVersion)) {
  errors.push('companySecrets.schemaVersion must be an integer');
}

const ids = new Set();
for (const variant of manifest.variants ?? []) {
  if (!variant.id || ids.has(variant.id)) errors.push(`duplicate or missing variant id: ${variant.id}`);
  ids.add(variant.id);
  if (!variant.name || !variant.status) errors.push(`variant ${variant.id} needs name and status`);
  if (!Array.isArray(variant.channels) || variant.channels.length === 0) {
    errors.push(`variant ${variant.id} needs at least one channel`);
  }
  validateEvidence(variant);
  variant.resolvedVersion = versionFrom(variant.version);
}

const coreVersion = versionFrom(manifest.core.version);
const platformIds = new Set();
for (const platform of manifest.externalPlatforms ?? []) {
  if (!platform.id || platformIds.has(platform.id)) {
    errors.push(`duplicate or missing platform id: ${platform.id}`);
  }
  platformIds.add(platform.id);
  validateEvidence(platform);
}

if (errors.length > 0) {
  for (const error of errors) console.error(`[compatibility] ${error}`);
  process.exit(1);
}

const variantNotes = manifest.variants.filter((variant) => typeof variant.note === 'string');

const lines = [
  '<!-- doc-face: external -->',
  '',
  '# Kompatibilitätsmatrix',
  '',
  'Generated from `compatibility/manifest.json` by',
  '`node scripts/check-compatibility.mjs --write`. Do not edit by hand.',
  '',
  '| Variante | Version | Status | Kanäle | Evidenz |',
  '| --- | --- | --- | --- | --- |',
  ...manifest.variants.map(
    (variant) =>
      `| ${variant.name} | ${variant.resolvedVersion} | ${variant.status} | ${variant.channels.join(', ')} | ${(variant.evidence ?? []).map((item) => item.command).join('<br>') || '–'} |`,
  ),
  '',
  'Evidenz verlinkt Tests oder Artefakte je Eintrag. Sie belegt nicht, dass jede',
  'gelistete Version jeden Lauf wiederholt hat.',
  '',
  ...variantNotes.map((variant) => `- ${variant.name}: ${variant.note}`),
  ...(variantNotes.length > 0 ? [''] : []),
  '## Core und Company Secrets',
  '',
  `- Core-Engine (\`crate/\`): ${coreVersion}, unterstützter Bereich ${manifest.core.compatibleRange}`,
  `- Company-Secrets-Bundle-Schema: v${manifest.companySecrets.schemaVersion}, Core-Bereich ${manifest.companySecrets.bundleCoreRange}`,
  `- Support-Fenster: ${manifest.supportWindow.variants}; Deprecation ${manifest.supportWindow.deprecation}`,
  '',
  '## Externe Plattformen',
  '',
  '| Plattform | Minimum | Getestete Versionen | Evidenz |',
  '| --- | --- | --- | --- |',
  ...manifest.externalPlatforms.map(
    (platform) =>
      `| ${platform.id} | ${platform.minimum ?? '–'} | ${(platform.tested ?? []).join(', ') || '–'} | ${(platform.evidence ?? []).map((item) => item.command).join('<br>') || '–'} |`,
  ),
  '',
];

const generated = lines.join('\n');
if (write) {
  writeFileSync(docPath, generated);
  console.log(`[compatibility] wrote ${path.relative(root, docPath)}`);
} else if (readFileSync(docPath, 'utf8') !== generated) {
  console.error('[compatibility] docs/status/compatibility.md is stale; run with --write');
  process.exit(1);
} else {
  console.log('[compatibility] manifest and generated matrix are consistent');
}
