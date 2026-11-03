import type { WasmCompanyRule } from '../../../src/shared/protocol/company-secrets';

const mockWarn = jest.fn();

jest.mock('../../../src/shared/logging', () => ({
  createLogger: () => ({
    log: jest.fn(),
    debug: jest.fn(),
    warn: (...args: unknown[]) => mockWarn(...args),
    error: jest.fn(),
  }),
}));

type Rules = typeof import('../../../src/background/company-secrets/company-secrets-rules');

const ACME_RULE: WasmCompanyRule = {
  pattern: 'ACME-\\d+',
  entity_type: 'PROJECT_CODE',
  replacement: '[PROJECT]',
  priority: 0,
  source: 'company-secret',
};

function source(rules: WasmCompanyRule[] = []) {
  return {
    getActiveRuleBatch: jest.fn(() => ({ token: 1, rules })),
    applyRuntimeReport: jest.fn(),
  };
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

async function loadRules(): Promise<{ module: Rules; sendMessage: jest.Mock }> {
  jest.resetModules();
  const sendMessage = jest.fn(async (message: { payload?: { rules?: unknown[] } }) => ({
    type: 'UPDATE_COMPANY_RULES_RESULT',
    payload: { accepted: message.payload?.rules?.length ?? 0, rejected: [] },
  }));
  (globalThis as any).chrome = { runtime: { sendMessage } };
  return {
    module: await import('../../../src/background/company-secrets/company-secrets-rules'),
    sendMessage,
  };
}

describe('company secrets rules', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('nothing is pushed until tenant configuration has been resolved', async () => {
    const { module, sendMessage } = await loadRules();

    await module.pushCompanyRulesIfDirty();

    expect(sendMessage).not.toHaveBeenCalled();
  });

  test('a resolved source is pushed once and the empty set clears the pipeline', async () => {
    const { module, sendMessage } = await loadRules();
    const rules = source();

    module.resolveCompanyRulesSource(rules);
    expect(module.areCompanyRulesResolved()).toBe(true);
    await module.pushCompanyRulesIfDirty();
    await module.pushCompanyRulesIfDirty();

    // The second call is a no-op once the pipeline is current.
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'UPDATE_COMPANY_RULES',
      payload: { rules: [] },
    });
    expect(rules.applyRuntimeReport).toHaveBeenCalledWith(
      { token: 1, rules: [] },
      expect.anything(),
    );
  });

  test('marking the rules dirty pushes the new set on the next operation', async () => {
    const { module, sendMessage } = await loadRules();
    const rules = source([ACME_RULE]);

    module.resolveCompanyRulesSource(rules);
    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    module.markCompanyRulesDirty();
    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  test('a re-resolution pushes nothing from the previous source while unresolved', async () => {
    const { module, sendMessage } = await loadRules();
    const first = source();

    module.resolveCompanyRulesSource(first);
    await module.pushCompanyRulesIfDirty();

    // Invalidation forgets the source; a push in this window must not fall
    // back to the previous tenant's rules.
    module.resetCompanyRules();
    expect(module.areCompanyRulesResolved()).toBe(false);
    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    // The reset also leaves the pipeline dirty, so the fresh resolution is
    // pushed on the next operation instead of being treated as current.
    module.resolveCompanyRulesSource(source([ACME_RULE]));
    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenLastCalledWith({
      type: 'UPDATE_COMPANY_RULES',
      payload: { rules: [ACME_RULE] },
    });
  });

  test('concurrent operations share one push', async () => {
    const { module, sendMessage } = await loadRules();
    module.resolveCompanyRulesSource(source());

    await Promise.all([module.pushCompanyRulesIfDirty(), module.pushCompanyRulesIfDirty()]);

    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  test('a dirty mark during an in-flight push sends the superseding set', async () => {
    const { module, sendMessage } = await loadRules();
    let rules: WasmCompanyRule[] = [];
    const live = {
      getActiveRuleBatch: jest.fn(() => ({ token: 1, rules })),
      applyRuntimeReport: jest.fn(),
    };
    const inFlight = deferred<unknown>();
    sendMessage.mockReturnValueOnce(inFlight.promise);

    module.resolveCompanyRulesSource(live);
    const push = module.pushCompanyRulesIfDirty();
    await Promise.resolve();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    rules = [ACME_RULE];
    module.markCompanyRulesDirty();
    inFlight.resolve({
      type: 'UPDATE_COMPANY_RULES_RESULT',
      payload: { accepted: 0, rejected: [] },
    });
    await push;

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenLastCalledWith({
      type: 'UPDATE_COMPANY_RULES',
      payload: { rules: [ACME_RULE] },
    });

    // The superseding batch made the pipeline current.
    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  test('a re-resolution during an in-flight push supersedes the old source', async () => {
    const { module, sendMessage } = await loadRules();
    const inFlight = deferred<unknown>();
    sendMessage.mockReturnValueOnce(inFlight.promise);

    module.resolveCompanyRulesSource(source());
    const push = module.pushCompanyRulesIfDirty();
    await Promise.resolve();
    expect(sendMessage).toHaveBeenCalledTimes(1);

    module.resolveCompanyRulesSource(source([ACME_RULE]));
    inFlight.resolve({
      type: 'UPDATE_COMPANY_RULES_RESULT',
      payload: { accepted: 0, rejected: [] },
    });
    await push;

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenLastCalledWith({
      type: 'UPDATE_COMPANY_RULES',
      payload: { rules: [ACME_RULE] },
    });
  });

  test('a failed push stays dirty for the next operation', async () => {
    const { module, sendMessage } = await loadRules();
    sendMessage.mockRejectedValueOnce(new Error('Receiving end does not exist'));
    module.resolveCompanyRulesSource(source());

    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(mockWarn).toHaveBeenCalled();

    await module.pushCompanyRulesIfDirty();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });
});
