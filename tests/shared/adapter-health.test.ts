/** @jest-environment jsdom */

import {
  checkAdapterHealth,
  isAdapterHealthStale,
  parseAdapterHealth,
} from '../../src/shared/adapter-health';

function adapter(input: HTMLElement | null) {
  return {
    name: 'Test',
    getInputElement: () => input,
    getResponseElements: () => [document.createElement('div')],
    getUserMessageElements: () => [],
  };
}

describe('adapter health', () => {
  test('reports ok when the composer is found', () => {
    document.body.innerHTML = '<textarea></textarea>';
    const report = checkAdapterHealth(adapter(document.querySelector('textarea')), 'Chat.Example', 1000);
    expect(report).toEqual({
      host: 'chat.example',
      adapter: 'Test',
      status: 'ok',
      inputFound: true,
      responseCount: 1,
      userMessageCount: 0,
      checkedAt: 1000,
    });
  });

  test('reports missing input', () => {
    expect(checkAdapterHealth(adapter(null), 'chat.example', 1000)).toMatchObject({
      status: 'missing-input',
      inputFound: false,
    });
  });

  test('detects stale reports and sanitizes stored maps', () => {
    expect(isAdapterHealthStale({ checkedAt: 1000 }, 1000 + 25 * 3_600_000)).toBe(true);
    expect(parseAdapterHealth({
      'chat.example': {
        host: 'chat.example', adapter: 'Test', status: 'ok', inputFound: true,
        responseCount: 1, userMessageCount: 0, checkedAt: 1000,
      },
      broken: { status: 'nope' },
    })).toEqual({
      'chat.example': expect.objectContaining({ status: 'ok' }),
    });
  });
});
