// Manifest/permissions contract test.
//
// Purpose: lock the shipped permission surface as a declared constant so any
// change is a conscious diff. Native messaging is granted for the tenant rule
// sync. The classic permission audit lives in
// `scripts/checks/check-extension-permissions.js` and runs in `validate:ci`; this
// test extends it with the chrome-API-usage ↔ permission mapping the audit
// script cannot express.

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { CURATED_SITE_HOSTS, DEFAULT_CURATED_URLS } from '../../src/shared/protocol/constants';
import {
  selectSiteAdapter,
  SITE_ADAPTER_HOSTS,
} from '../../src/content/site-adapters/selector-adapter';

const {
  REQUIRED_PERMISSIONS,
  SUPPORTED_HOST_PERMISSIONS,
} = require('../../scripts/checks/check-extension-permissions');

const ROOT = resolve(__dirname, '..', '..');

const manifest: Record<string, any> = JSON.parse(
  readFileSync(resolve(ROOT, 'manifest.json'), 'utf8'),
);

function readSource(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), 'utf8');
}

describe('manifest contract', () => {
  test('declared permissions match the permission audit exactly', () => {
    // Single source: scripts/checks/check-extension-permissions.js REQUIRED_PERMISSIONS.
    expect([...manifest.permissions].sort()).toEqual([...REQUIRED_PERMISSIONS].sort());
  });

  test('every manifest origin list matches the audited host list', () => {
    const audited = [...SUPPORTED_HOST_PERMISSIONS].sort();
    expect([...manifest.host_permissions].sort()).toEqual(audited);
    for (const script of manifest.content_scripts) {
      expect([...script.matches].sort()).toEqual(audited);
    }
    for (const entry of manifest.web_accessible_resources) {
      expect([...entry.matches].sort()).toEqual(audited);
    }
  });
});

describe('supported-site contract', () => {
  const curatedOrigins = DEFAULT_CURATED_URLS.map((url) => new URL(url).origin).sort();

  const originsFromPatterns = (patterns: string[]): string[] =>
    patterns.map((pattern) => new URL(pattern.replace(/\/\*$/, '')).origin);

  test('the audited patterns are the manifest patterns for the curated hosts', () => {
    expect([...new Set(originsFromPatterns(SUPPORTED_HOST_PERMISSIONS))].sort()).toEqual(
      curatedOrigins,
    );
    expect([...CURATED_SITE_HOSTS].sort()).toEqual(
      DEFAULT_CURATED_URLS.map((url) => new URL(url).hostname).sort(),
    );
  });

  test('every manifest host pattern resolves to a curated origin', () => {
    const declared = [
      ...manifest.host_permissions,
      ...manifest.content_scripts.flatMap((script: { matches: string[] }) => script.matches),
      ...manifest.web_accessible_resources.flatMap((entry: { matches: string[] }) => entry.matches),
    ];

    expect([...new Set(originsFromPatterns(declared))].sort()).toEqual(curatedOrigins);
  });

  test('the adapter registry covers exactly the curated origins', () => {
    const adapterOrigins = SITE_ADAPTER_HOSTS.map((host) => new URL(`https://${host}`).origin);

    expect([...new Set(adapterOrigins)].sort()).toEqual(curatedOrigins);
  });

  test('every curated host resolves to a site-specific adapter', () => {
    // A curated site that falls back to Generic would be injected and offered
    // as supported while composing and de-anonymizing against generic selectors.
    for (const host of CURATED_SITE_HOSTS) {
      expect({ host, adapter: selectSiteAdapter(host).name }).toEqual({
        host,
        adapter: expect.not.stringMatching(/^Generic$/),
      });
    }
  });
});

describe('native messaging contract', () => {
  // The host client is the one module that talks to the native host.
  const HOST_SOURCE = readSource(resolve('src', 'background', 'company-secrets', 'host-client.ts'));

  test('the host client still targets the declared native host', () => {
    expect(HOST_SOURCE).toContain('com.privacyguardrail.secrets');
    expect(HOST_SOURCE).toContain('chrome.runtime.sendNativeMessage(');
  });

  test('nativeMessaging is granted and matches the permission audit', () => {
    // `nativeMessaging` is required: company secrets (the repo's B2B premise)
    // is tenant-activated and silently dead without it. The audit script's
    // REQUIRED_PERMISSIONS is the single source for the declared set — the
    // first test pins manifest↔audit, so this test only pins the conscious
    // inclusion of this permission.
    expect(manifest.permissions).toContain('nativeMessaging');

    // Guard against drift in the other direction: the usage must exist.
    expect(HOST_SOURCE).toContain('chrome.runtime.sendNativeMessage(');
  });
});
