/** @jest-environment jsdom */

const addListener = jest.fn();

jest.mock('../../src/offscreen/detection', () => ({
  detectWithExternalNer: jest.fn(async () => ({ spans: [], nerMs: 0 })),
  getNerStatus: jest.fn(),
}));
jest.mock('../../src/offscreen/wasm-bridge', () => ({
  updateCompanyRules: jest.fn(),
  detectCompanyCells: jest.fn(),
}));
jest.mock('../../src/offscreen/rule-hit-recorder', () => ({
  recordHitsFromSpans: jest.fn(async () => undefined),
}));

describe('offscreen message routing', () => {
  let listener: (message: any, sender: any, sendResponse: jest.Mock) => boolean | undefined;

  beforeAll(async () => {
    (globalThis as any).chrome = {
      runtime: { onMessage: { addListener }, sendMessage: jest.fn() },
    };
    await import('../../src/offscreen/offscreen');
    listener = addListener.mock.calls[0][0];
  });

  it('ignores DETECT_PII sent directly by a content script', () => {
    const sendResponse = jest.fn();
    const handled = listener(
      { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'r1', config: {} } },
      { tab: { id: 3 } },
      sendResponse
    );
    expect(handled).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('ignores UPDATE_COMPANY_RULES sent by a content script', () => {
    const sendResponse = jest.fn();
    const handled = listener(
      { type: 'UPDATE_COMPANY_RULES', payload: { rules: [] } },
      { tab: { id: 3 } },
      sendResponse
    );
    expect(handled).toBe(false);
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('still accepts DETECT_PII from the service worker', async () => {
    const sendResponse = jest.fn();
    const handled = listener(
      { type: 'DETECT_PII', payload: { text: 'hello', requestId: 'r2', config: {} } },
      { id: 'extension-id' },
      sendResponse
    );
    expect(handled).toBe(true);
    await Promise.resolve();
  });

  it('scans a forwarded cell list and returns per-cell spans plus the complete flag', async () => {
    const { detectCompanyCells } = jest.requireMock('../../src/offscreen/wasm-bridge');
    const cells = [
      {
        index: 0,
        status: 'partial',
        spans: [{ start: 0, end: 3, entity_type: 'PERSON', score: 0.9, text: 'Ada', source: 'regex' }],
      },
      { index: 1, status: 'skipped', spans: [] },
    ];
    detectCompanyCells.mockResolvedValueOnce({ cells, complete: false });
    const sendResponse = jest.fn();

    const handled = listener(
      {
        type: 'DETECT_PII',
        payload: { text: 'Ada\tX', requestId: 'r4', config: {}, cells: [{ index: 0, text: 'Ada' }, { index: 1, text: 'X' }] },
      },
      { id: 'extension-id' },
      sendResponse
    );

    expect(handled).toBe(true);
    expect(detectCompanyCells).toHaveBeenCalledWith([
      { index: 0, text: 'Ada' },
      { index: 1, text: 'X' },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(sendResponse).toHaveBeenCalledWith({
      type: 'PII_RESULT',
      payload: expect.objectContaining({
        requestId: 'r4',
        cells,
        cellsComplete: false,
        spans: [expect.objectContaining({ text: 'Ada' })],
      }),
    });
  });
});
