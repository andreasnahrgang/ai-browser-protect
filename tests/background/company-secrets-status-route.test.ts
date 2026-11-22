import { BACKGROUND_HANDLERS } from '../../src/background/background-routes';
import {
  resetCompanySecretsStatus,
  setCompanySecretsStatus,
} from '../../src/background/company-secrets/company-secrets-status';
import { COMPANY_SECRET_STORAGE_KEYS } from '../../src/shared/protocol/company-secrets';
import type { CompanySecretsStatus } from '../../src/shared/company-secrets/status';
import type { CompanySecretsStatusResponse } from '../../src/shared/protocol/message-types';

function status(overrides: Partial<CompanySecretsStatus> = {}): CompanySecretsStatus {
  return {
    hostState: 'reachable',
    source: 'native',
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    signatureState: 'verified',
    activeRuleCount: 4,
    rejectedRules: [],
    lastSyncAt: 1_700_000_000_000,
    lastError: null,
    lastErrorCode: null,
    cacheAgeHours: null,
    ...overrides,
  };
}

function requestStatus(): Promise<CompanySecretsStatusResponse> {
  const handler = BACKGROUND_HANDLERS.GET_COMPANY_SECRETS_STATUS;
  return new Promise((resolve) => {
    void handler(
      { type: 'GET_COMPANY_SECRETS_STATUS' },
      {} as chrome.runtime.MessageSender,
      ((reply: unknown) => resolve(reply as CompanySecretsStatusResponse)) as never,
    );
  });
}

describe('GET_COMPANY_SECRETS_STATUS', () => {
  beforeEach(() => {
    (chrome.storage.local.get as jest.Mock).mockReset().mockResolvedValue({});
    (chrome.storage.local.set as jest.Mock).mockReset().mockResolvedValue(undefined);
    (chrome.storage.local.remove as jest.Mock).mockReset().mockResolvedValue(undefined);
    resetCompanySecretsStatus();
  });

  afterEach(() => {
    resetCompanySecretsStatus();
  });

  test('answers with the in-memory status and an empty rule list in a fresh worker', async () => {
    setCompanySecretsStatus(status());

    const reply = await requestStatus();

    expect(reply.type).toBe('COMPANY_SECRETS_STATUS');
    expect(reply.payload.status).toEqual(status());
    expect(reply.payload.rules).toEqual([]);
  });

  test('falls back to the persisted status when memory is empty', async () => {
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({
      [COMPANY_SECRET_STORAGE_KEYS.STATUS]: status({ source: 'cache', cacheAgeHours: 4 }),
    });

    const reply = await requestStatus();

    expect(reply.payload.status).toEqual(status({ source: 'cache', cacheAgeHours: 4 }));
  });

  test('reports null when no sync has ever completed', async () => {
    const reply = await requestStatus();

    expect(reply.payload.status).toBeNull();
    expect(reply.payload.rules).toEqual([]);
  });
});
