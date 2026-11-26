import {
  VAULT_AUTOLOCK_ALARM,
  handleVaultAutoLockAlarm,
  scheduleVaultAutoLock,
  touchVaultAutoLock,
} from '../../src/background/vault-autolock';
import { AUDIT_STORAGE_KEY, resetAuditQueueForTests } from '../../src/shared/audit/audit-log';
import {
  VAULT_SESSION_KEY,
  resetVaultKeyStoreForTests,
} from '../../src/shared/crypto/vault-key-store';

const DATA_KEY = Buffer.alloc(32, 5).toString('base64');

describe('vault auto-lock', () => {
  const local: Record<string, unknown> = {};
  const session: Record<string, unknown> = {};

  beforeEach(() => {
    for (const key of Object.keys(local)) delete local[key];
    for (const key of Object.keys(session)) delete session[key];
    resetVaultKeyStoreForTests();
    resetAuditQueueForTests();
    jest.clearAllMocks();

    (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in local) result[key] = local[key];
      return result;
    });
    (chrome.storage.local.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(local, data);
    });
    (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete local[key];
    });
    (chrome.storage.session.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in session) result[key] = session[key];
      return result;
    });
    (chrome.storage.session.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(session, data);
    });
    (chrome.storage.session.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete session[key];
    });
    (chrome.storage.managed.get as jest.Mock).mockResolvedValue({});
  });

  test('schedules and clears the one-shot alarm', async () => {
    await scheduleVaultAutoLock(15);
    expect(chrome.alarms.clear).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM);
    expect(chrome.alarms.create).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM, {
      delayInMinutes: 15,
    });

    jest.clearAllMocks();
    await scheduleVaultAutoLock(0);
    expect(chrome.alarms.clear).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM);
    expect(chrome.alarms.create).not.toHaveBeenCalled();
  });

  test('does nothing while the vault is locked', async () => {
    await touchVaultAutoLock();
    expect(chrome.alarms.create).not.toHaveBeenCalled();
  });

  test('resets the timer while the vault is unlocked', async () => {
    session[VAULT_SESSION_KEY] = DATA_KEY;
    await touchVaultAutoLock();
    expect(chrome.alarms.create).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM, {
      delayInMinutes: 15,
    });
  });

  test('uses the configured value, including a managed override', async () => {
    session[VAULT_SESSION_KEY] = DATA_KEY;
    local.pg_settings = { vaultAutoLockMinutes: 30 };
    await touchVaultAutoLock();
    expect(chrome.alarms.create).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM, {
      delayInMinutes: 30,
    });

    jest.clearAllMocks();
    (chrome.storage.managed.get as jest.Mock).mockResolvedValue({ vaultAutoLockMinutes: 5 });
    await touchVaultAutoLock();
    expect(chrome.alarms.create).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM, {
      delayInMinutes: 5,
    });
  });

  test('the alarm clears the session key and records metadata only', async () => {
    session[VAULT_SESSION_KEY] = DATA_KEY;

    await handleVaultAutoLockAlarm();

    expect(session[VAULT_SESSION_KEY]).toBeUndefined();
    expect(chrome.alarms.clear).toHaveBeenCalledWith(VAULT_AUTOLOCK_ALARM);
    const store = local[AUDIT_STORAGE_KEY] as {
      events: Array<{ type: string; reasonCode?: string; source: string }>;
    };
    const event = store.events.at(-1);
    expect(event).toMatchObject({
      type: 'vault.locked',
      reasonCode: 'idle-timeout',
      source: 'background',
    });
    expect(JSON.stringify(event)).not.toContain(DATA_KEY);
  });
});
