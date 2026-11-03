function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function mockChromeSession(setAccessLevel: jest.Mock | undefined): void {
  (globalThis as any).chrome = {
    storage: {
      session: setAccessLevel ? { setAccessLevel } : {},
    },
  };
}

async function loadModule(): Promise<typeof import('../../src/background/session-storage-access')> {
  jest.resetModules();
  return import('../../src/background/session-storage-access');
}

describe('ensureContentScriptSessionAccess', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('grants access once even when asked repeatedly', async () => {
    const setAccessLevel = jest.fn().mockResolvedValue(undefined);
    mockChromeSession(setAccessLevel);
    const { ensureContentScriptSessionAccess } = await loadModule();

    await Promise.all([ensureContentScriptSessionAccess(), ensureContentScriptSessionAccess()]);
    await ensureContentScriptSessionAccess();

    expect(setAccessLevel).toHaveBeenCalledTimes(1);
    expect(setAccessLevel).toHaveBeenCalledWith({
      accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS',
    });
  });

  test('does not resolve before the access level is granted', async () => {
    const grant = deferred();
    mockChromeSession(jest.fn(() => grant.promise));
    const { ensureContentScriptSessionAccess } = await loadModule();

    let settled = false;
    const pending = ensureContentScriptSessionAccess().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    grant.resolve();
    await pending;
    expect(settled).toBe(true);
  });

  test('resolves when the grant rejects, and says so', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = new Error('denied');
    mockChromeSession(jest.fn().mockRejectedValue(error));
    const { ensureContentScriptSessionAccess } = await loadModule();

    await expect(ensureContentScriptSessionAccess()).resolves.toBeUndefined();

    expect(warn).toHaveBeenCalledWith(
      '[PG:background] Failed to grant content scripts session storage access',
      error,
    );
  });

  test('retries a failed grant instead of latching the failure', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const setAccessLevel = jest
      .fn()
      .mockRejectedValueOnce(new Error('denied'))
      .mockResolvedValue(undefined);
    mockChromeSession(setAccessLevel);
    const { ensureContentScriptSessionAccess } = await loadModule();

    await expect(ensureContentScriptSessionAccess()).resolves.toBeUndefined();
    await expect(ensureContentScriptSessionAccess()).resolves.toBeUndefined();

    expect(setAccessLevel).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('resolves when the browser does not expose setAccessLevel', async () => {
    mockChromeSession(undefined);
    const { ensureContentScriptSessionAccess } = await loadModule();

    await expect(ensureContentScriptSessionAccess()).resolves.toBeUndefined();
  });
});
