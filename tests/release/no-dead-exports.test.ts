// Phase R1 gate (refactor plan §2 R1.8): the Phase R1 de-anonymizer removal
// and mock-era cleanup deleted a set of modules/exports. This test keeps the
// graveyard a graveyard: reintroducing any of these names anywhere under
// src/ — as an import, an identifier, or a component file — fails the suite
// until the list is consciously revised.

import { resolve } from 'path';
import { readdirSync, readFileSync, statSync, existsSync } from 'fs';
import { join, relative, extname } from 'path';

const ROOT = resolve(__dirname, '..', '..');

/** File that R1 deleted outright; must never resurface as a source file. */
const FORBIDDEN_FILES = [
  'src/shared/de-anonymizer.ts',
  'src/popup/components/MockResultsCard.svelte',
  'src/popup/components/SampleDetectionCard.svelte',
];

/** Module specifiers that must stop being imported anywhere under src/. */
const FORBIDDEN_IMPORT_SPECIFIERS = ['de-anonymizer'];

/** Identifiers whose only home was deleted R1 code (or the mock era). */
const FORBIDDEN_IDENTIFIERS = [
  'clearIdentityVault', // R1.2: superseded by saveIdentityVault(empty)
  'buildReverseIndex', // R1.2: never called
  'entitiesForGroup', // R1.2: never called
  'applyAdaptiveThresholds', // R1.2: dead static helper
  'getDefaultConfig', // R1.2: dead static helper
  'runCount', // R1.2: mock-era popup counter
  'runMockDetection', // R1.2: mock-era alias
  'MockResultsCard', // R1.2: mock-era component
  'SampleDetectionCard', // R1.2: mock-era component
];

/** src/ source/asset extensions to scan for identifier and import hits. */
const SCANNABLE_EXTENSIONS = new Set(['.ts', '.js', '.svelte', '.svelte.ts']);

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'coverage' || entry.startsWith('.')) continue;
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      out.push(...collectSourceFiles(fullPath));
    } else if (SCANNABLE_EXTENSIONS.has(extname(fullPath))) {
      out.push(fullPath);
    }
  }
  return out;
}

describe('phase R1 dead-code gate — removed symbols stay removed', () => {
  const sourceFiles = collectSourceFiles(join(ROOT, 'src'));

  test('the deleted modules were not recreated', () => {
    for (const relPath of FORBIDDEN_FILES) {
      expect(existsSync(join(ROOT, relPath))).toBe(false);
    }
  });

  test('no import references the deleted modules', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const text = readFileSync(file, 'utf8');
      for (const specifier of FORBIDDEN_IMPORT_SPECIFIERS) {
        const importPattern = new RegExp(`from\\s+['"][^'"]*${specifier}['"]`);
        if (importPattern.test(text)) {
          offenders.push(`${relative(ROOT, file)} → import '${specifier}'`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('no deleted export survives anywhere under src/', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles) {
      const text = readFileSync(file, 'utf8');
      for (const identifier of FORBIDDEN_IDENTIFIERS) {
        if (text.includes(identifier)) {
          offenders.push(`${relative(ROOT, file)} → ${identifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test('EntityMap no longer exposes the removed getPlaceholder method', () => {
    // Checked structurally: the entity-map module must not declare a
    // `getPlaceholder` member (R1.3 removed it; callers use placeholder()
    // or the vault). Guarded as its own rule because the identifier is
    // generic enough that a future legit `getPlaceholder` elsewhere should
    // not be shadowed by a blanket identifier ban.
    const entityMapPath = join(ROOT, 'src', 'shared', 'entity-map.ts');
    const text = readFileSync(entityMapPath, 'utf8');
    expect(text.includes('getPlaceholder')).toBe(false);
  });
});
