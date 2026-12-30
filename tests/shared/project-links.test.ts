import {
  packagedTermsUrl,
  PACKAGED_TERMS_PATH,
  PUBLIC_PROJECT_LINKS,
  PUBLIC_PROJECT_REPO_URL,
  SECURITY_SUPPORT_EMAIL,
} from '../../src/shared/project-links';

describe('public project links', () => {
  test('centralizes GitHub public beta URLs under the public repo', () => {
    expect(PUBLIC_PROJECT_REPO_URL).toBe('https://github.com/dfki-dsa/pii-guardrail-browser-extension');
    expect(PUBLIC_PROJECT_LINKS).toEqual({
      repo: PUBLIC_PROJECT_REPO_URL,
      issues: `${PUBLIC_PROJECT_REPO_URL}/issues`,
      newIssue: `${PUBLIC_PROJECT_REPO_URL}/issues/new/choose`,
      privacy: `${PUBLIC_PROJECT_REPO_URL}/blob/main/PRIVACY.md`,
      security: `${PUBLIC_PROJECT_REPO_URL}/blob/main/SECURITY.md`,
      support: `${PUBLIC_PROJECT_REPO_URL}/blob/main/SUPPORT.md`,
      impressum: `${PUBLIC_PROJECT_REPO_URL}/blob/main/IMPRESSUM.md`,
      terms: `${PUBLIC_PROJECT_REPO_URL}/blob/main/TERMS.md`,
    });
  });

  test('exposes the sensitive-report contact explicitly', () => {
    expect(SECURITY_SUPPORT_EMAIL).toBe('pii@dfki.de');
  });

  test('keeps the public product name in the limits disclaimer', () => {
    expect(
      require('../../src/shared/project-links').LIMITS_DISCLAIMER
    ).toBe(
      'Privacy Guardrail is assistive only and can miss or mis-flag sensitive content. Always review text before you send it.'
    );
  });

  test('uses the Enterprise provider links and contact in Enterprise builds', () => {
    (globalThis as any).__ENTERPRISE__ = true;
    jest.resetModules();
    try {
      const enterprise = require('../../src/shared/project-links');
      expect(enterprise.PUBLIC_PROJECT_REPO_URL).toBe(
        'https://github.com/andreasnahrgang/ai-browser-protect'
      );
      expect(enterprise.PUBLIC_PROJECT_LINKS.privacy).toBe(
        'https://github.com/andreasnahrgang/ai-browser-protect/blob/main/PRIVACY.md'
      );
      expect(enterprise.SECURITY_SUPPORT_EMAIL).toBe('andreas.nahrgang@gmail.com');
      expect(enterprise.LIMITS_DISCLAIMER).toBe(
        'ai browser protect is assistive only and can miss or mis-flag sensitive content. Always review text before you send it.'
      );
    } finally {
      delete (globalThis as any).__ENTERPRISE__;
      jest.resetModules();
    }
  });

  test('resolves terms to the packaged extension file when Chrome runtime is available', () => {
    const originalChrome = globalThis.chrome;
    (globalThis as any).chrome = {
      runtime: {
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      },
    };

    expect(PACKAGED_TERMS_PATH).toBe('TERMS.html');
    expect(packagedTermsUrl()).toBe('chrome-extension://test/TERMS.html');

    globalThis.chrome = originalChrome;
  });

  test('falls back to the public repo terms URL outside the extension runtime', () => {
    const originalChrome = globalThis.chrome;
    delete (globalThis as any).chrome;

    expect(packagedTermsUrl()).toBe(PUBLIC_PROJECT_LINKS.terms);

    globalThis.chrome = originalChrome;
  });
});
