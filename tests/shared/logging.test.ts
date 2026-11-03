import { createDebugLogger, createLogger, fireAndForget } from '../../src/shared/logging';

describe('createLogger', () => {
  afterEach(() => jest.restoreAllMocks());

  test('folds the tag into a leading string so existing log text stays readable', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    createLogger('PG:test').log('Started in %dms', 12);

    expect(log).toHaveBeenCalledWith('[PG:test] Started in %dms', 12);
  });

  test('keeps a non-string first argument separate from the tag', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const payload = { reason: 'denied' };
    createLogger('PG:test').warn(payload);

    expect(warn).toHaveBeenCalledWith('[PG:test]', payload);
  });

  test('logs the bare tag when called without arguments', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    createLogger('PG:test').error();

    expect(error).toHaveBeenCalledWith('[PG:test]');
  });

  test('routes each level to its console method', () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const logger = createLogger('PG:levels');

    logger.debug('d');
    logger.log('l');
    logger.warn('w');
    logger.error('e');

    expect(debug).toHaveBeenCalledWith('[PG:levels] d');
    expect(log).toHaveBeenCalledWith('[PG:levels] l');
    expect(warn).toHaveBeenCalledWith('[PG:levels] w');
    expect(error).toHaveBeenCalledWith('[PG:levels] e');
  });
});

describe('createDebugLogger', () => {
  afterEach(() => jest.restoreAllMocks());

  test('drops debug breadcrumbs while the gate is closed', () => {
    const debug = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    let enabled = false;
    const logger = createDebugLogger('PG:gated', () => enabled);

    logger.debug('early');
    expect(debug).not.toHaveBeenCalled();

    enabled = true;
    logger.debug('after');
    expect(debug).toHaveBeenCalledWith('[PG:gated] after');
  });

  test('keeps the other levels unconditional', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const logger = createDebugLogger('PG:gated', () => false);

    logger.log('l');
    logger.warn('w');
    logger.error('e');

    expect(log).toHaveBeenCalledWith('[PG:gated] l');
    expect(warn).toHaveBeenCalledWith('[PG:gated] w');
    expect(error).toHaveBeenCalledWith('[PG:gated] e');
  });
});

describe('fireAndForget', () => {
  afterEach(() => jest.restoreAllMocks());

  test('logs a rejection under the caller tag and resolves instead of rethrowing', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new Error('boom');

    await expect(
      fireAndForget(Promise.reject(failure), 'warm-up', createLogger('PG:test')),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledWith('[PG:test] warm-up failed:', failure);
  });

  test('stays silent when the work succeeds', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(
      fireAndForget(Promise.resolve('ok'), 'sync', createLogger('PG:test')),
    ).resolves.toBeUndefined();

    expect(error).not.toHaveBeenCalled();
  });
});
