// Phase R0 (refactor plan §2): manifest/permissions contract test.
//
// Purpose: lock the shipped permission surface as a declared constant so any
// change is a conscious diff, and pin the *known* native-messaging gap until
// Phase R3.1 (approved decision Q1: `nativeMessaging` will be added — together
// with flipping the assertion below). The classic permission audit lives in
// `scripts/check-extension-permissions.js` and runs in `validate:ci`; this
// test extends it with the chrome-API-usage ↔ permission mapping the audit
// script cannot express.

import { readFileSync } from 'fs';
import { resolve } from 'path';

const {
  REQUIRED_PERMISSIONS,
  SUPPORTED_HOST_PERMISSIONS,
} = require('../../scripts/check-extension-permissions');

const ROOT = resolve(__dirname, '..', '..');

const manifest: Record<string, any> = JSON.parse(
  readFileSync(resolve(ROOT, 'manifest.json'), 'utf8'),
);

function readManifestJson(): Record<string, any> {
  return JSON.parse(readFileSync(resolve(ROOT, 'manifest.json'), 'utf8'));
}

function readSource(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), 'utf8');
}

describe('manifest contract', () => {
  test('declared permissions match the permission audit exactly', () => {
    // Single source: scripts/check-extension-permissions.js REQUIRED_PERMISSIONS.
    expect([...manifest.permissions].sort()).toEqual([...REQUIRED_PERMISSIONS].sort());
  });

  test('host_permissions and content-script matches match the audited host list', () => {
    expect([...manifest.host_permissions].sort()).toEqual([...SUPPORTED_HOST_PERMISSIONS].sort());
    for (const script of manifest.content_scripts) {
      expect([...script.matches].sort()).toEqual([...SUPPORTED_HOST_PERMISSIONS].sort());
    }
  });
});

describe('native messaging contract (Phase R3.1 pending, approved Q1)', () => {
  // company-secrets-sync.ts talks to exactly one native messaging host.
  const SYNC_SOURCE = readSource(resolve('src', 'background', 'company-secrets-sync.ts'));

  test('the sync module still targets the declared native host', () => {
    expect(SYNC_SOURCE).toContain('com.privacyguardrail.secrets');
    expect(SYNC_SOURCE).toContain('chrome.runtime.sendNativeMessage(');
  });

  test('nativeMessaging is not yet granted — MUST flip to granted in Phase R3.1', () => {
    // Locked-in plan state: Q1 approved adding `nativeMessaging`. Until R3.1
    // lands, the audit script and this test both keep the current manifest
    // (which silently fails the native path). When R3.1 lands, update BOTH:
    //   - scripts/check-extension-permissions.js REQUIRED_PERMISSIONS
    //   - this assertion (`toContain` instead of `not.toContain`)
    // A mismatch here means the manifest drifted without the decision.
    expect(manifest.permissions).not.toContain('nativeMessaging');

    // Guard against drift in the other direction: the usage the decision
    // refers to must actually still exist.
    expect(SYNC_SOURCE).toContain('chrome.runtime.sendNativeMessage(');
  });
});
