import { syncSignedPolicy } from '../../src/background/signed-policy-sync';
import {
  POLICY_BUNDLE_SCHEMA_VERSION,
  SIGNED_POLICY_STORAGE_KEY,
} from '../../src/shared/signed-policy';

const NOW = Date.now();

function storedPolicy(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: POLICY_BUNDLE_SCHEMA_VERSION,
    policyVersion: 2,
    issuedAt: NOW - 1000,
    expiresAt: NOW + 86_400_000,
    rollbackCounter: 3,
    policy: { enabled: false, failClosed: true },
    keyId: '00112233445566778899aabbccddeeff',
    verifiedAt: NOW,
    signatureRequired: true,
    ...overrides,
  };
}

function response(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    policy: { enabled: false, failClosed: true },
    policyVersion: 4,
    issuedAt: NOW - 1000,
    expiresAt: NOW + 86_400_000,
    rollbackCounter: 4,
    keyId: '00112233445566778899aabbccddeeff',
    signatureValid: true,
    signatureRequired: true,
    ...overrides,
  };
}

function installChrome(options: {
  store?: Record<string, unknown>;
  native?: unknown;
} = {}) {
  const store: Record<string, unknown> = options.store ?? {};
  const sendNativeMessage = jest.fn(async () => {
    if (options.native instanceof Error) throw options.native;
    return options.native;
  });
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Record<string, unknown>) => {
          Object.assign(store, value);
        }),
        remove: jest.fn(async (key: string) => {
          delete store[key];
        }),
      },
    },
    runtime: { sendNativeMessage },
  };
  return { store, sendNativeMessage };
}

describe('signed policy sync', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    delete (globalThis as any).__ENTERPRISE__;
  });

  test('stores a verified bundle and reports the metadata', async () => {
    const { store } = installChrome({ native: response() });

    const result = await syncSignedPolicy();

    expect(result.status).toBe('applied');
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toMatchObject({
      policyVersion: 4,
      rollbackCounter: 4,
      keyId: '00112233445566778899aabbccddeeff',
      signatureRequired: true,
    });
  });

  test('reports an unchanged bundle without writing it again', async () => {
    const stored = storedPolicy({
      policyVersion: 4,
      rollbackCounter: 4,
      expiresAt: NOW + 86_400_000,
    });
    const { store } = installChrome({
      store: { [SIGNED_POLICY_STORAGE_KEY]: stored },
      native: response(),
    });

    const result = await syncSignedPolicy();

    expect(result.status).toBe('unchanged');
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toBe(stored);
    expect((globalThis as any).chrome.storage.local.set).not.toHaveBeenCalled();
  });

  test('rejects a bundle below the stored rollback counter', async () => {
    const { store } = installChrome({
      store: { [SIGNED_POLICY_STORAGE_KEY]: storedPolicy({ rollbackCounter: 5 }) },
      native: response({ rollbackCounter: 4 }),
    });

    const result = await syncSignedPolicy();

    expect(result.status).toBe('rejected');
    expect(result.error).toMatch(/rollback/);
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toMatchObject({ rollbackCounter: 5 });
  });

  test('rejects an expired bundle', async () => {
    installChrome({ native: response({ issuedAt: NOW - 2000, expiresAt: NOW - 1 }) });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('rejected');
    expect(result.error).toMatch(/expired/);
  });

  test('rejects a required signature that is not valid', async () => {
    installChrome({ native: response({ signatureValid: false }) });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('rejected');
    expect(result.error).toMatch(/signature is required/);
  });

  test('drops the stored bundle when the administrator removes it', async () => {
    const { store } = installChrome({
      store: { [SIGNED_POLICY_STORAGE_KEY]: storedPolicy() },
      native: { success: false, error: 'no policy bundle available' },
    });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('none');
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toBeUndefined();
  });

  test('keeps the last good bundle when the host is unavailable', async () => {
    const { store } = installChrome({
      store: { [SIGNED_POLICY_STORAGE_KEY]: storedPolicy() },
      native: new Error('no host'),
    });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('unavailable');
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toMatchObject({ rollbackCounter: 3 });
  });

  test('rejects incomplete metadata', async () => {
    installChrome({ native: response({ policyVersion: undefined }) });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('rejected');
    expect(result.error).toMatch(/incomplete/);
  });

  test('enterprise rejects an unsigned policy reply', async () => {
    (globalThis as any).__ENTERPRISE__ = true;
    const { store } = installChrome({
      native: response({
        policySignatureRequired: undefined,
        policySignatureValid: undefined,
        signatureRequired: undefined,
        signatureValid: undefined,
      }),
    });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('rejected');
    expect(result.error).toMatch(/signature is required/);
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toBeUndefined();
  });

  test('enterprise accepts a signed policy reply with host wire field names', async () => {
    (globalThis as any).__ENTERPRISE__ = true;
    const { store } = installChrome({
      native: response({
        policyIssuedAt: NOW - 1000,
        policyExpiresAt: NOW + 86_400_000,
        policyRollbackCounter: 4,
        policyKeyId: '00112233445566778899aabbccddeeff',
        policySignatureValid: true,
        policySignatureRequired: true,
        issuedAt: undefined,
        expiresAt: undefined,
        rollbackCounter: undefined,
        keyId: undefined,
        signatureValid: undefined,
        signatureRequired: undefined,
      }),
    });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('applied');
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toMatchObject({
      policyVersion: 4,
      rollbackCounter: 4,
      keyId: '00112233445566778899aabbccddeeff',
      signatureRequired: true,
    });
  });

  test('public build accepts an unsigned policy reply when the host does not require a signature', async () => {
    const { store } = installChrome({
      native: response({
        policySignatureRequired: false,
        policySignatureValid: false,
        signatureRequired: false,
        signatureValid: false,
      }),
    });

    const result = await syncSignedPolicy();
    expect(result.status).toBe('applied');
    expect(store[SIGNED_POLICY_STORAGE_KEY]).toMatchObject({ signatureRequired: false });
  });
});
