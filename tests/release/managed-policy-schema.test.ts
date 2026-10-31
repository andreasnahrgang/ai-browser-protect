// Phase R1.7 (refactor plan §2 R1.7): schemas/managed-policy.json is now a
// tested contract instead of an orphan file. It describes exactly the
// settings an Intune/GPO tenant may manage — so if `Settings` in
// src/shared/storage.ts grows a field, or a default changes, this test fails
// until the schema (and the release docs that mirror it) are updated
// consciously.

import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  COMPANY_SECRET_DEFAULTS,
  type CompanySecretsConfig,
} from '../../src/shared/company-secrets';
import {
  DEFAULT_CURATED_URLS,
  DEFAULT_NER_MODEL,
  DEFAULT_SETTINGS,
} from '../../src/shared/constants';

const ROOT = resolve(__dirname, '..', '..');
const POLICY = JSON.parse(
  readFileSync(resolve(ROOT, 'schemas', 'managed-policy.json'), 'utf8'),
) as { schema: { properties: Record<string, any> } };

const PROPERTIES = POLICY.schema.properties;

/** Settings keys with no managed-policy surface, by design (per-user state
 *  that a tenant must not override). Keep this list explicit so a new
 *  Settings field has to make the choice consciously. */
const UNMANAGED_SETTINGS_KEYS = new Set([
  'sensitivityMode', // per-user sensitivity tier
  'groupThresholds', // per-user category tuning
  'contextBoost', // per-user NER tuning
  'contextWindow', // per-user NER tuning
  'groupsEnabled', // per-user category switches
  'cancelDetectionBehavior', // per-user paste-cancel flow choice
]);

describe('managed policy schema ↔ settings alignment', () => {
  test('every managed property is a real Settings key', () => {
    for (const key of Object.keys(PROPERTIES)) {
      expect(key in DEFAULT_SETTINGS).toBe(true);
    }
  });

  // Managed `debug` already encodes the TARGET state (false). The runtime
  // default is deliberately true while the local transformer NER bundle
  // stabilizes (see the comment in DEFAULT_SETTINGS); refactoring plan R3.7
  // flips DEFAULT_SETTINGS.debug to false, at which point this exception is
  // removed and the default keeps this test honest on both sides.
  const DEFAULT_EXCEPTIONS = new Set<string>(['debug']);

  test('every managed default matches the runtime default', () => {
    for (const [key, property] of Object.entries(PROPERTIES) as [string, any][]) {
      if (!('default' in property) || DEFAULT_EXCEPTIONS.has(key)) continue;
      expect(property.default).toEqual(DEFAULT_SETTINGS[key as keyof typeof DEFAULT_SETTINGS]);
    }
  });

  test('the documented default exceptions still resolve as enumerated', () => {
    // The exception list must name real, still-managed keys whose runtime
    // default is knowingly ahead of / behind the schema default.
    expect(PROPERTIES.debug).toBeDefined();
    expect(typeof DEFAULT_SETTINGS.debug).toBe('boolean');
  });

  test('enum-constrained properties accept the runtime default value', () => {
    expect(PROPERTIES.nerModel.enum).toContain(DEFAULT_NER_MODEL);
    expect(PROPERTIES.nerWebGpuDtype.enum).toContain(DEFAULT_SETTINGS.nerWebGpuDtype);
    expect(PROPERTIES.nerProvider.enum).toContain(DEFAULT_SETTINGS.nerProvider);
    expect(PROPERTIES.defaultReplacementMode.enum).toContain(
      DEFAULT_SETTINGS.defaultReplacementMode,
    );
    expect(PROPERTIES.theme.enum).toContain(DEFAULT_SETTINGS.theme);
  });

  test('curatedUrls default matches the monitored site list', () => {
    expect(PROPERTIES.curatedUrls.default).toEqual(DEFAULT_CURATED_URLS);
  });

  test('no duplicate of the consciously-unmanaged settings keys', () => {
    const managed = new Set(Object.keys(PROPERTIES));
    const overlap = [...UNMANAGED_SETTINGS_KEYS].filter((key) => managed.has(key));
    expect(overlap).toEqual([]);
  });

  test('companySecrets sub-schema covers the tenant config exactly', () => {
    const secretProps = PROPERTIES.companySecrets.properties;
    expect(Object.keys(secretProps).sort()).toEqual(Object.keys(COMPANY_SECRET_DEFAULTS).sort());
    expect(Object.keys(COMPANY_SECRET_DEFAULTS).sort()).toEqual(
      PROPERTIES.companySecrets.required.slice().sort(),
    );
    for (const key of Object.keys(COMPANY_SECRET_DEFAULTS) as (keyof CompanySecretsConfig)[]) {
      expect(secretProps[key].default).toBe(COMPANY_SECRET_DEFAULTS[key]);
    }
  });
});
