import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import { parseSettings } from '../../src/shared/persistence/settings-schema';

jest.mock('../../src/background/offscreen-documents/offscreen-lifecycle', () => ({
  closeOffscreenBestEffort: jest.fn(async () => undefined),
  scheduleOffscreenIdleUnload: jest.fn(async () => undefined),
}));

jest.mock('../../src/background/company-secrets/company-secrets-runtime', () => ({
  reinitializeCompanySecrets: jest.fn(async () => undefined),
}));

jest.mock('../../src/background/tab-icon', () => ({
  updateActiveTabIcon: jest.fn(async () => undefined),
}));

import { applySettingsChange } from '../../src/background/settings-transitions';
import * as lifecycle from '../../src/background/offscreen-documents/offscreen-lifecycle';
import * as companySecretsRuntime from '../../src/background/company-secrets/company-secrets-runtime';

const mockedLifecycle = lifecycle as jest.Mocked<typeof lifecycle>;
const mockedCompanySecrets = companySecretsRuntime as jest.Mocked<typeof companySecretsRuntime>;

beforeEach(() => {
  jest.clearAllMocks();
});

describe('applying a stored settings change', () => {
  test('an undefined previous value is treated as the defaults', async () => {
    await applySettingsChange(parseSettings(undefined), parseSettings({ ...DEFAULT_SETTINGS }));

    expect(mockedLifecycle.closeOffscreenBestEffort).not.toHaveBeenCalled();
    expect(mockedCompanySecrets.reinitializeCompanySecrets).not.toHaveBeenCalled();
    expect(mockedLifecycle.scheduleOffscreenIdleUnload).toHaveBeenCalledTimes(1);
  });

  test('a legacy record without companySecrets compares against the default config', async () => {
    const legacyRecord: Record<string, unknown> = { ...DEFAULT_SETTINGS };
    delete legacyRecord.companySecrets;

    await applySettingsChange(
      parseSettings(legacyRecord),
      parseSettings({
        ...legacyRecord,
        companySecrets: { ...DEFAULT_SETTINGS.companySecrets },
        globalSensitivityPosition: 0.7,
      }),
    );

    expect(mockedCompanySecrets.reinitializeCompanySecrets).not.toHaveBeenCalled();
  });
});
