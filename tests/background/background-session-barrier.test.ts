const mockEnsureAccess = jest.fn<Promise<void>, []>();
const mockEnsureSystemCheckResult = jest.fn();

jest.mock('../../src/background/session-storage-access', () => ({
  ensureContentScriptSessionAccess: () => mockEnsureAccess(),
}));

jest.mock('../../src/background/system-check-runtime', () => ({
  applyCriticalRecommendation: jest.fn(),
  dismissCriticalLocalAiModal: jest.fn(),
  ensureSystemCheckResult: () => mockEnsureSystemCheckResult(),
  rerunSystemCheck: jest.fn(),
  setLocalAiDetection: jest.fn(),
}));

jest.mock('../../src/background/local-ai-runtime', () => ({
  persistResolvedNerModel: jest.fn(),
  runLocalAiWarmup: jest.fn(),
}));

import { BACKGROUND_HANDLERS } from '../../src/background/background-routes';

function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('GET_SYSTEM_COMPATIBILITY_STATUS readiness barrier', () => {
  beforeEach(() => {
    mockEnsureAccess.mockReset();
    mockEnsureSystemCheckResult.mockReset();
    mockEnsureSystemCheckResult.mockResolvedValue({ ok: true, value: {} });
  });

  test('replies only after content scripts may read session storage', async () => {
    const grant = deferred();
    mockEnsureAccess.mockReturnValue(grant.promise);
    const sendResponse = jest.fn();
    const handler = BACKGROUND_HANDLERS.GET_SYSTEM_COMPATIBILITY_STATUS;

    const handling = handler(
      { type: 'GET_SYSTEM_COMPATIBILITY_STATUS' },
      {} as chrome.runtime.MessageSender,
      sendResponse,
    );
    await Promise.resolve();
    expect(mockEnsureSystemCheckResult).not.toHaveBeenCalled();
    expect(sendResponse).not.toHaveBeenCalled();

    grant.resolve();
    await handling;

    expect(mockEnsureSystemCheckResult).toHaveBeenCalledTimes(1);
    expect(sendResponse).toHaveBeenCalledWith({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: {} });
  });
});
