import type { SystemCompatibilityStatus } from '../../src/shared/message-types';
import {
  derivePageProtectionStatus,
  shouldSuppressPageChip,
} from '../../src/shared/page-protection-status';

function healthy(overrides: Partial<SystemCompatibilityStatus> = {}): SystemCompatibilityStatus {
  return {
    schemaVersion: 1,
    policyVersion: 1,
    checkedAt: 0,
    webGpu: 'available',
    tier: 'ok',
    recommendation: 'none',
    notes: [],
    localAiState: 'enabled',
    runtimeState: 'ready',
    criticalModal: 'none',
    ...overrides,
  };
}

describe('page protection status', () => {
  test('is unprotected when the extension is disabled', () => {
    const status = derivePageProtectionStatus({ enabled: false, composerMatch: 'adapter' });

    expect(status.level).toBe('unprotected');
    expect(status.reason).toBe('extension-disabled');
    expect(status.message.level).toBe('unprotected');
  });

  test('is unprotected when no message box was found', () => {
    const status = derivePageProtectionStatus({
      enabled: true,
      composerMatch: 'none',
      status: healthy(),
    });

    expect(status.level).toBe('unprotected');
    expect(status.reason).toBe('composer-not-found');
  });

  test('is unprotected after fail-closed blocked a paste', () => {
    const status = derivePageProtectionStatus({
      enabled: true,
      composerMatch: 'none',
      pasteBlocked: true,
    });

    expect(status.level).toBe('unprotected');
    expect(status.reason).toBe('paste-blocked');
  });

  test('is degraded when the composer is only a generic guess', () => {
    const status = derivePageProtectionStatus({
      enabled: true,
      composerMatch: 'generic',
      status: healthy(),
    });

    expect(status.level).toBe('degraded');
    expect(status.reason).toBe('generic-composer');
  });

  test('is degraded until the composer is verified', () => {
    const status = derivePageProtectionStatus({
      enabled: true,
      composerMatch: null,
      status: healthy(),
    });

    expect(status.level).toBe('degraded');
    expect(status.reason).toBe('composer-unverified');
  });

  test('is degraded when the model failed but the composer is known', () => {
    const status = derivePageProtectionStatus({
      enabled: true,
      composerMatch: 'adapter',
      status: healthy({ localAiState: 'off-load-failure' }),
    });

    expect(status.level).toBe('degraded');
    expect(status.reason).toBe('model-failed');
  });

  test('is protected with a verified composer and a healthy pipeline', () => {
    const status = derivePageProtectionStatus({
      enabled: true,
      composerMatch: 'adapter',
      status: healthy(),
    });

    expect(status.level).toBe('protected');
    expect(status.reason).toBe('protected');
    expect(status.message.level).toBe('protected');
  });

  test('suppresses the chip while the critical Local AI modal is pending', () => {
    expect(
      shouldSuppressPageChip(
        healthy({
          tier: 'critical',
          localAiState: 'off-low-memory-auto',
          criticalModal: 'pending',
        }),
      ),
    ).toBe(true);
  });

  test('does not suppress the chip once the critical modal is dismissed', () => {
    expect(
      shouldSuppressPageChip(
        healthy({
          tier: 'critical',
          localAiState: 'off-low-memory-auto',
          criticalModal: 'dismissed',
        }),
      ),
    ).toBe(false);
    expect(shouldSuppressPageChip(healthy())).toBe(false);
    expect(shouldSuppressPageChip(null)).toBe(false);
  });
});
