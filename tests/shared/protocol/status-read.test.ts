import {
  readStatus,
  statusFailure,
  statusOk,
  type StatusRead,
} from '../../../src/shared/protocol/status-read';
import type { BackgroundOperationError } from '../../../src/shared/protocol/message-types';
import type { TaggedLogger } from '../../../src/shared/logging';

function fakeLogger() {
  return {
    debug: jest.fn(),
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  } satisfies TaggedLogger;
}

interface Reply {
  type: 'STATUS';
  payload: { value: string };
}

const okReply: Reply = { type: 'STATUS', payload: { value: 'ready' } };
const errorReply: BackgroundOperationError = { ok: false, error: 'engine missing' };

const selectValue = (reply: Reply): string => reply.payload.value;

describe('readStatus', () => {
  test('returns the selected value from a well-formed reply', async () => {
    const logger = fakeLogger();
    const result = await readStatus('Status', async () => okReply, selectValue, logger);

    expect(result).toEqual({ ok: true, value: 'ready' });
    expect(logger.debug).not.toHaveBeenCalled();
  });

  test('keeps the handler error instead of collapsing it to a missing value', async () => {
    const logger = fakeLogger();
    const result = await readStatus('Status', async () => errorReply, selectValue, logger);

    expect(result).toEqual({ ok: false, error: 'engine missing' });
    expect(logger.debug).toHaveBeenCalledWith('Status failed:', 'engine missing');
  });

  test('reports a rejected send with the transport error text', async () => {
    const logger = fakeLogger();
    const result = await readStatus(
      'Status',
      async () => {
        throw new Error('Receiving end does not exist.');
      },
      selectValue,
      logger,
    );

    expect(result).toEqual({ ok: false, error: 'Receiving end does not exist.' });
    expect(logger.debug).toHaveBeenCalledWith('Status failed:', expect.any(Error));
  });

  test('does not select from an unanswered send', async () => {
    const logger = fakeLogger();
    const select = jest.fn(selectValue);
    const result = await readStatus(
      'Status',
      async () => undefined as unknown as Reply,
      select,
      logger,
    );

    expect(result).toEqual({ ok: false, error: 'Status returned no reply' });
    expect(select).not.toHaveBeenCalled();
    expect(logger.debug).toHaveBeenCalledWith('Status failed:', 'Status returned no reply');
  });

  test('does not select from a failed reply', async () => {
    const select = jest.fn(selectValue);
    await readStatus('Status', async () => errorReply, select, fakeLogger());

    expect(select).not.toHaveBeenCalled();
  });
});

describe('status envelope constructors', () => {
  test('statusOk builds the value arm and statusFailure the error arm', () => {
    expect(statusOk('ready')).toEqual({ ok: true, value: 'ready' });
    expect(statusFailure('engine missing')).toEqual({ ok: false, error: 'engine missing' });
  });

  test('a failure names no value yet satisfies any StatusRead', () => {
    const forSettings: StatusRead<{ theme: string }> = statusFailure('still loading');
    const forVoid: StatusRead<void> = statusFailure('still loading');

    expect(forSettings).toEqual(forVoid);
  });

  test('readStatus returns exactly the arms the constructors build', async () => {
    const value = await readStatus('Status', async () => okReply, selectValue, fakeLogger());
    const failure = await readStatus('Status', async () => errorReply, selectValue, fakeLogger());

    expect(value).toEqual(statusOk('ready'));
    expect(failure).toEqual(statusFailure('engine missing'));
  });
});
