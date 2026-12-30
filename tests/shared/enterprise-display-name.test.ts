import { PRODUCT_NAME, PRODUCT_SLUG } from '../../src/shared/build-flags';

describe('product display name', () => {
  test('keeps the public build name and slug', () => {
    expect(PRODUCT_NAME).toBe('Privacy Guardrail');
    expect(PRODUCT_SLUG).toBe('privacy-guardrail');
  });

  test('uses the ai browser protect display name and slug in Enterprise builds', () => {
    (globalThis as any).__ENTERPRISE__ = true;
    jest.resetModules();
    try {
      const enterprise = require('../../src/shared/build-flags');
      expect(enterprise.PRODUCT_NAME).toBe('ai browser protect');
      expect(enterprise.PRODUCT_SLUG).toBe('ai-browser-protect');
    } finally {
      delete (globalThis as any).__ENTERPRISE__;
      jest.resetModules();
    }
  });

  test('uses the Enterprise name in page protection and status chip copy', () => {
    (globalThis as any).__ENTERPRISE__ = true;
    jest.resetModules();
    try {
      const { derivePageProtectionStatus } = require('../../src/shared/page-protection-status');
      const { chipReasonMessage } = require('../../src/shared/page-status-chip-reason');

      const disabled = derivePageProtectionStatus({ enabled: false, composerMatch: 'adapter' });
      expect(disabled.message.detail).toContain('ai browser protect is disabled');
      expect(disabled.message.detail).not.toContain('Privacy Guardrail');

      const generic = derivePageProtectionStatus({
        enabled: true,
        composerMatch: 'generic',
      });
      expect(generic.message.detail).toContain('ai browser protect knows');

      expect(chipReasonMessage('composer-not-found').detail).toContain(
        'ai browser protect cannot find this page’s message box',
      );
      expect(chipReasonMessage('model-failed').detail).toContain(
        'retry from ai browser protect settings',
      );
    } finally {
      delete (globalThis as any).__ENTERPRISE__;
      jest.resetModules();
    }
  });

  test('keeps the public build copy in page protection and status chip messages', () => {
    const { derivePageProtectionStatus } = require('../../src/shared/page-protection-status');
    const { chipReasonMessage } = require('../../src/shared/page-status-chip-reason');

    expect(
      derivePageProtectionStatus({ enabled: false, composerMatch: 'adapter' }).message.detail,
    ).toContain('Privacy Guardrail is disabled');
    expect(chipReasonMessage('composer-not-found').detail).toContain(
      'Privacy Guardrail cannot find this page’s message box',
    );
  });
});
