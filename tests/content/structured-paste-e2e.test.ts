/**
 * Structured paste end-to-end (ADR 0012 Stufe A): one ClipboardEvent carries
 * plain text and HTML, the parser turns the HTML into cells, and the cell scan
 * comes back per cell with its status. The flat-text path stays untouched for
 * everything that is not a table.
 *
 * @jest-environment jsdom
 */
import { PasteInterceptor, type PasteInterceptorCallbacks } from '../../src/content/paste-interceptor';
import type { SiteAdapter } from '../../src/content/site-adapters/adapter-interface';
import type { PiiResultResponse } from '../../src/shared/message-types';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';

const adapter: SiteAdapter = {
  name: 'test',
  getInputElement: () => null,
  getResponseElements: () => [],
  insertText: jest.fn(),
  observeResponses: jest.fn() as unknown as SiteAdapter['observeResponses'],
};

function makeCallbacks(): PasteInterceptorCallbacks & Record<string, jest.Mock> {
  return {
    onAnalyzing: jest.fn(),
    onNoPii: jest.fn(),
    onPiiDetected: jest.fn(),
    onTableDetected: jest.fn(),
    onTableFallback: jest.fn(),
    onError: jest.fn(),
    onCanceled: jest.fn(),
    onComposerLookup: jest.fn(),
    onFailClosedBlocked: jest.fn(),
    onBypassBlocked: jest.fn(),
    onBypassWarned: jest.fn(),
  };
}

/** A clipboard payload; `getData` answers by MIME type, as the real one does. */
function pasteEvent(plain: string, html = ''): ClipboardEvent {
  const event = new Event('paste', {
    bubbles: true,
    cancelable: true,
    composed: true,
  }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) =>
        type === 'text/html' ? html : type === 'text/plain' ? plain : '',
    },
  });
  return event;
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const EXCEL_HTML = [
  '<html><body><!--StartFragment-->',
  '<table>',
  '<tr><td rowspan="2">Müller</td><td>max@example.test</td></tr>',
  '<tr><td>PRJ-42</td></tr>',
  '</table>',
  '<!--EndFragment--></body></html>',
].join('');

const EXCEL_PLAIN = 'Müller\tmax@example.test\nPRJ-42';

function cellResponse(
  cells: PiiResultResponse['payload']['cells'],
  complete: boolean,
): PiiResultResponse {
  return {
    type: 'PII_RESULT',
    payload: {
      requestId: 'ignored',
      spans: (cells ?? []).flatMap((cell) => cell.spans),
      cells,
      cellsComplete: complete,
      timings: { totalMs: 3 },
    },
  };
}

const FLAT_EMPTY: PiiResultResponse = {
  type: 'PII_RESULT',
  payload: { requestId: 'ignored', spans: [], timings: { totalMs: 0 } },
};

function setup(html: string, plain: string, response: PiiResultResponse = FLAT_EMPTY) {
  document.body.replaceChildren();
  const textarea = document.createElement('textarea');
  document.body.append(textarea);
  (chrome.runtime.sendMessage as jest.Mock).mockReset();
  (chrome.runtime.sendMessage as jest.Mock).mockResolvedValueOnce(response);
  const callbacks = makeCallbacks();
  const interceptor = new PasteInterceptor({ ...adapter, getInputElement: () => textarea }, callbacks);
  interceptor.start();
  const paste = pasteEvent(plain, html);
  textarea.dispatchEvent(paste);
  return { interceptor, callbacks, paste, textarea };
}

describe('structured paste interception (ADR 0012 Stufe A)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({ pg_settings: DEFAULT_SETTINGS });
  });

  it('parses Excel HTML, sends the cells and hands the per-cell result to the overlay', async () => {
    const response = cellResponse(
      [
        {
          index: 0,
          status: 'complete',
          spans: [{ start: 0, end: 6, entity_type: 'PERSON', score: 0.9, text: 'Müller', source: 'regex' }],
        },
        {
          index: 1,
          status: 'complete',
          spans: [
            {
              start: 0,
              end: 16,
              entity_type: 'EMAIL',
              score: 0.9,
              text: 'max@example.test',
              source: 'regex',
            },
          ],
        },
        { index: 2, status: 'complete', spans: [] },
        { index: 3, status: 'partial', spans: [] },
      ],
      false,
    );
    const { interceptor, callbacks, paste } = setup(EXCEL_HTML, EXCEL_PLAIN, response);

    expect(paste.defaultPrevented).toBe(true);
    await flush();

    const request = (chrome.runtime.sendMessage as jest.Mock).mock.calls[0][0];
    expect(request.type).toBe('DETECT_PII');
    expect(request.payload.text).toBe(EXCEL_PLAIN);
    expect(request.payload.cells).toEqual([
      { index: 0, text: 'Müller' },
      { index: 1, text: 'max@example.test' },
      { index: 2, text: '' },
      { index: 3, text: 'PRJ-42' },
    ]);

    expect(callbacks.onPiiDetected).not.toHaveBeenCalled();
    const [table, cells, complete, timings] = (callbacks.onTableDetected as jest.Mock).mock.calls[0];
    expect(table).toEqual(expect.objectContaining({ kind: 'table', rows: 2, cols: 2 }));
    expect(table.merges).toEqual([{ row: 0, col: 0, rowSpan: 2, colSpan: 1 }]);
    expect(cells.map((cell: { status: string }) => cell.status)).toEqual([
      'complete',
      'complete',
      'complete',
      'partial',
    ]);
    expect(complete).toBe(false);
    expect(timings).toEqual({ totalMs: 3 });

    interceptor.stop();
  });

  it('pastes the table as TSV when every cell is complete and clean', async () => {
    const response = cellResponse(
      [
        { index: 0, status: 'complete', spans: [] },
        { index: 1, status: 'complete', spans: [] },
        { index: 2, status: 'complete', spans: [] },
        { index: 3, status: 'complete', spans: [] },
      ],
      true,
    );
    const { interceptor, callbacks } = setup(EXCEL_HTML, EXCEL_PLAIN, response);
    await flush();

    expect(callbacks.onTableDetected).not.toHaveBeenCalled();
    // Merges flatten to empty covered slots in TSV; only the anchor carries the value.
    expect(callbacks.onNoPii).toHaveBeenCalledWith('Müller\tmax@example.test\n\tPRJ-42');

    interceptor.stop();
  });

  it('keeps an incomplete table on the review path even with no findings', async () => {
    const response = cellResponse(
      [
        { index: 0, status: 'complete', spans: [] },
        { index: 1, status: 'complete', spans: [] },
        { index: 2, status: 'skipped', spans: [] },
        { index: 3, status: 'skipped', spans: [] },
      ],
      false,
    );
    const { interceptor, callbacks } = setup(EXCEL_HTML, EXCEL_PLAIN, response);
    await flush();

    expect(callbacks.onNoPii).not.toHaveBeenCalled();
    expect(callbacks.onTableDetected).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'table' }),
      expect.any(Array),
      false,
      expect.anything(),
    );

    interceptor.stop();
  });

  it('keeps a plain TSV paste on the unchanged flat-text path', async () => {
    const flat: PiiResultResponse = {
      type: 'PII_RESULT',
      payload: {
        requestId: 'ignored',
        spans: [{ start: 0, end: 6, entity_type: 'PERSON', score: 0.9, text: 'Müller', source: 'regex' }],
        timings: { totalMs: 2 },
      },
    };
    const { interceptor, callbacks } = setup('', EXCEL_PLAIN, flat);
    await flush();

    const request = (chrome.runtime.sendMessage as jest.Mock).mock.calls[0][0];
    expect(request.payload.cells).toBeUndefined();
    expect(callbacks.onTableDetected).not.toHaveBeenCalled();
    expect(callbacks.onTableFallback).not.toHaveBeenCalled();
    expect(callbacks.onPiiDetected).toHaveBeenCalledWith(
      EXCEL_PLAIN,
      expect.any(Array),
      expect.anything(),
    );

    interceptor.stop();
  });

  it('labels a too-small table and falls back to the flat-text review', async () => {
    const smallHtml = '<table><tr><td>Ada Lovelace</td></tr></table>';
    const { interceptor, callbacks } = setup(smallHtml, 'Ada Lovelace');
    await flush();

    expect(callbacks.onTableFallback).toHaveBeenCalledWith('Tabelle zu klein — Fließtext-Modus');
    expect(callbacks.onNoPii).toHaveBeenCalledWith('Ada Lovelace');
    expect(callbacks.onTableDetected).not.toHaveBeenCalled();

    interceptor.stop();
  });

  it('blocks an unreadable table in block mode instead of inserting the flat text', async () => {
    // A table token without a real table: the parser reports `parse-error`.
    const brokenHtml = '<!-- <table> --><div>broken</div>';
    document.body.replaceChildren();
    const textarea = document.createElement('textarea');
    document.body.append(textarea);
    (chrome.runtime.sendMessage as jest.Mock).mockReset();
    const callbacks = makeCallbacks();
    const interceptor = new PasteInterceptor(
      { ...adapter, getInputElement: () => textarea },
      callbacks,
    );
    interceptor.setEnforcementMode('block');
    interceptor.start();

    const paste = pasteEvent('Synthetic private text that cannot be read as a table.', brokenHtml);
    textarea.dispatchEvent(paste);
    await flush();

    expect(paste.defaultPrevented).toBe(true);
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledWith(
      'Table could not be read. Paste blocked by policy.',
    );
    expect(callbacks.onNoPii).not.toHaveBeenCalled();
    expect(callbacks.onPiiDetected).not.toHaveBeenCalled();

    interceptor.stop();
  });
});
