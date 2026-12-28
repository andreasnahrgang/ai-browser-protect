import type { Settings } from '../../src/shared/message-types';
import { getSiemStatus, validateSiemConfig } from '../../src/background/siem-status';
import { validateBackgroundMessage } from '../../src/background/message-validation';

const settingsWith = (siem: Settings['siem']): Settings =>
  ({ siem, customSites: [], curatedUrls: [] }) as unknown as Settings;

describe('getSiemStatus', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (globalThis as any).chrome = {
      runtime: {
        sendNativeMessage: jest.fn(),
      },
    };
  });

  test('sends only enabled and authMode and whitelists the status fields', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      siemStatus: {
        enabled: true,
        authMode: 'mtls',
        endpointHost: 'siem.example:443',
        certPresent: true,
        certSubject: 'CN=client',
        certNotAfter: '2027-03-01T00:00:00Z',
        certDaysLeft: 63,
        rotationWarning: false,
        lastErrorKind: 'http_503',
        spoolEntries: 4,
        spoolDropped: 1,
        nextRetry: '2026-12-28T12:05:00Z',
        authToken: 'must-not-cross-the-page-boundary',
        certFile: 'C:\\ProgramData\\PrivacyGuardrail\\pki\\client.pem',
      },
    });

    const result = await getSiemStatus(settingsWith({ enabled: true, authMode: 'mtls' }));

    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      { type: 'GET_SIEM_STATUS', siem: { enabled: true, authMode: 'mtls' } },
    );
    expect(result).toEqual({
      status: {
        enabled: true,
        authMode: 'mtls',
        endpointHost: 'siem.example:443',
        certPresent: true,
        certSubject: 'CN=client',
        certNotAfter: '2027-03-01T00:00:00Z',
        certDaysLeft: 63,
        rotationWarning: false,
        lastErrorKind: 'http_503',
        spoolEntries: 4,
        spoolDropped: 1,
        nextRetry: '2026-12-28T12:05:00Z',
      },
    });
  });

  test('sends only the opt-in when no SIEM policy is present', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      siemStatus: {
        enabled: false,
        authMode: 'bearer',
        certPresent: false,
        certDaysLeft: 0,
        rotationWarning: false,
        spoolEntries: 0,
        spoolDropped: 0,
      },
    });

    const result = await getSiemStatus(settingsWith(undefined));

    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      { type: 'GET_SIEM_STATUS', siem: { enabled: false } },
    );
    expect(result.error).toBeUndefined();
    expect(result.status).toMatchObject({ enabled: false, authMode: 'bearer' });
  });

  test('reports unavailable native messaging and host rejections without throwing', async () => {
    delete (globalThis as any).chrome.runtime.sendNativeMessage;
    expect(await getSiemStatus(settingsWith(undefined))).toEqual({
      status: null,
      error: 'native messaging is unavailable',
    });

    (globalThis as any).chrome.runtime.sendNativeMessage = jest.fn().mockResolvedValue({
      success: false,
      error: 'siem host config is invalid',
    });
    expect(await getSiemStatus(settingsWith(undefined))).toEqual({
      status: null,
      error: 'siem host config is invalid',
    });
  });

  test('rejects an invalid host status payload', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      siemStatus: { enabled: true, authMode: 'unknown' },
    });

    expect(await getSiemStatus(settingsWith(undefined))).toEqual({
      status: null,
      error: 'the host returned an invalid SIEM status',
    });
  });

  test('message validation allows SIEM status only from the options page', () => {
    const optionsSender = {
      id: 'test-extension-id',
      url: 'chrome-extension://test-extension-id/options/options.html',
    } as chrome.runtime.MessageSender;
    const contentSender = {
      id: 'test-extension-id',
      url: 'https://chatgpt.com/c/1',
      tab: { id: 1, url: 'https://chatgpt.com/c/1' } as chrome.tabs.Tab,
    } as chrome.runtime.MessageSender;

    expect(validateBackgroundMessage({ type: 'GET_SIEM_STATUS' }, optionsSender, 'test-extension-id'))
      .toMatchObject({ ok: true, context: 'options' });
    expect(validateBackgroundMessage({ type: 'GET_SIEM_STATUS' }, contentSender, 'test-extension-id'))
      .toMatchObject({ ok: false, reason: 'sender-not-allowed' });
    expect(validateBackgroundMessage({ type: 'VALIDATE_SIEM_CONFIG' }, optionsSender, 'test-extension-id'))
      .toMatchObject({ ok: true, context: 'options' });
    expect(validateBackgroundMessage({ type: 'VALIDATE_SIEM_CONFIG' }, contentSender, 'test-extension-id'))
      .toMatchObject({ ok: false, reason: 'sender-not-allowed' });
  });
});

describe('validateSiemConfig', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (globalThis as any).chrome = {
      runtime: {
        sendNativeMessage: jest.fn(),
      },
    };
  });

  test('sends only enabled and authMode and whitelists error classes and warnings', async () => {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      siemValidation: {
        valid: false,
        errors: ['config_invalid', 'cert_missing', 7],
        warnings: ['cert_expiring'],
        certFile: 'C:\\ProgramData\\PrivacyGuardrail\\pki\\client.pem',
        authToken: 'must-not-reach-options',
      },
    });

    const result = await validateSiemConfig(settingsWith({ enabled: true, authMode: 'bearer' }));

    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledWith(
      'com.privacyguardrail.secrets',
      { type: 'VALIDATE_SIEM_CONFIG', siem: { enabled: true, authMode: 'bearer' } },
    );
    expect(result).toEqual({
      validation: {
        valid: false,
        errors: ['config_invalid', 'cert_missing'],
        warnings: ['cert_expiring'],
      },
    });
    expect(JSON.stringify(result)).not.toContain('client.pem');
    expect(JSON.stringify(result)).not.toContain('must-not-reach-options');
  });

  test('reports unavailable native messaging, host rejection and invalid payloads', async () => {
    delete (globalThis as any).chrome.runtime.sendNativeMessage;
    expect(await validateSiemConfig(settingsWith(undefined))).toEqual({
      validation: null,
      error: 'native messaging is unavailable',
    });

    (globalThis as any).chrome.runtime.sendNativeMessage = jest.fn().mockResolvedValue({
      success: false,
      error: 'siem host config is invalid',
    });
    expect(await validateSiemConfig(settingsWith(undefined))).toEqual({
      validation: null,
      error: 'siem host config is invalid',
    });

    (globalThis as any).chrome.runtime.sendNativeMessage = jest.fn().mockResolvedValue({
      success: true,
      siemValidation: { valid: 'yes' },
    });
    expect(await validateSiemConfig(settingsWith(undefined))).toEqual({
      validation: null,
      error: 'the host returned an invalid SIEM validation',
    });
  });
});
