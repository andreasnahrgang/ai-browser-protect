import {
  openExternalUrl,
  openImpressum,
  openIssueReport,
  openOptionsPage,
  openPrivacyPolicy,
  openPrivacySupport,
  openSecurityReport,
  openTermsOfUse,
  openVaultOptions,
  packagedTermsUrl,
  PACKAGED_TERMS_PATH,
  PUBLIC_PROJECT_LINKS,
  PUBLIC_PROJECT_REPO_URL,
  SECURITY_SUPPORT_EMAIL,
} from '../../src/shared/project-links';

describe('public project links', () => {
  test('centralizes GitHub public beta URLs under the public repo', () => {
    expect(PUBLIC_PROJECT_REPO_URL).toBe(
      'https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets',
    );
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

  test('launchers open the page each label names', () => {
    const originalChrome = globalThis.chrome;
    const create = jest.fn().mockResolvedValue({});
    const openOptionsPageMock = jest.fn().mockResolvedValue(undefined);
    (globalThis as any).chrome = {
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
        openOptionsPage: openOptionsPageMock,
      },
      tabs: { create },
    };

    openIssueReport();
    openSecurityReport();
    openPrivacySupport();
    openPrivacyPolicy();
    openImpressum();
    openTermsOfUse();
    openVaultOptions();
    openOptionsPage();

    expect(create.mock.calls.map(([argument]: [{ url: string }]) => argument.url)).toEqual([
      PUBLIC_PROJECT_LINKS.newIssue,
      PUBLIC_PROJECT_LINKS.security,
      PUBLIC_PROJECT_LINKS.support,
      PUBLIC_PROJECT_LINKS.privacy,
      PUBLIC_PROJECT_LINKS.impressum,
      'chrome-extension://test/TERMS.html',
      'chrome-extension://test/options/options.html#vault-section',
    ]);
    expect(openOptionsPageMock).toHaveBeenCalledTimes(1);

    globalThis.chrome = originalChrome;
  });

  test('logs a rejected tab open instead of leaving it unhandled', async () => {
    const originalChrome = globalThis.chrome;
    const create = jest.fn().mockRejectedValue(new Error('no tabs permission'));
    (globalThis as any).chrome = { tabs: { create } };
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    openExternalUrl(PUBLIC_PROJECT_LINKS.repo);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(create).toHaveBeenCalledWith({ url: PUBLIC_PROJECT_LINKS.repo });
    expect(error).toHaveBeenCalledWith('[PG:links] open external link failed:', expect.any(Error));

    error.mockRestore();
    globalThis.chrome = originalChrome;
  });

  test('logs a rejected options-page open instead of leaving it unhandled', async () => {
    const originalChrome = globalThis.chrome;
    const openOptionsPageMock = jest.fn().mockRejectedValue(new Error('no options page'));
    (globalThis as any).chrome = { runtime: { openOptionsPage: openOptionsPageMock } };
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    openOptionsPage();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(openOptionsPageMock).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('[PG:links] open options page failed:', expect.any(Error));

    error.mockRestore();
    globalThis.chrome = originalChrome;
  });
});
