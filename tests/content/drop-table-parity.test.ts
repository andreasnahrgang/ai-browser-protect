/**
 * Drop/paste parity for structured tables (ADR 0012 §2, WP-13).
 * Runs every A1 synthetic fixture through both events and asserts the same
 * table routing, request cells, fallback labels and rendered TSV.
 *
 * @jest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import { PasteInterceptor, type PasteInterceptorCallbacks } from '../../src/content/paste-interceptor';
import type { SiteAdapter } from '../../src/content/site-adapters/adapter-interface';
import type { PiiResultResponse } from '../../src/shared/message-types';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';

const FIXTURE_ROOT = path.join(__dirname, '../../tools/clipboard-spike/fixtures');

function fixtureFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.name.endsWith('.html')) out.push(abs);
    }
  };
  walk(FIXTURE_ROOT);
  return out.sort();
}

function readFixture(htmlPath: string): { html: string; plain: string } {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const plain = fs
    .readFileSync(htmlPath.replace(/\.html$/, '.plain.txt'), 'utf8')
    .split('\n')
    .slice(1)
    .join('\n')
    .replace(/\n$/, '');
  return { html, plain };
}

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

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Snapshot {
  prevented: boolean;
  requests: Array<{ type: string; text?: string; cells?: unknown }>;
  fallback: unknown[];
  errors: unknown[];
  noPii: unknown[];
  tableDetected: number;
  failClosedBlocked: number;
}

async function run(
  kind: 'paste' | 'drop',
  payload: { html: string; plain: string },
  options: {
    mode?: 'assistive' | 'block';
    failClosed?: boolean;
    target?: HTMLElement;
    adapterInput?: () => HTMLElement | null;
  } = {},
): Promise<Snapshot> {
  document.body.replaceChildren();
  const input = options.target ?? document.createElement('textarea');
  if (!input.isConnected) document.body.append(input);

  const requests: Array<{ type: string; text?: string; cells?: unknown }> = [];
  (chrome.runtime.sendMessage as jest.Mock).mockReset();
  (chrome.runtime.sendMessage as jest.Mock).mockImplementation(async (request: any) => {
    requests.push({
      type: request.type,
      text: request.payload?.text,
      cells: request.payload?.cells,
    });
    if (request.type !== 'DETECT_PII') return {};
    if (request.payload.cells) {
      return {
        type: 'PII_RESULT',
        payload: {
          requestId: request.payload.requestId,
          spans: [],
          cells: request.payload.cells.map((cell: { index: number }) => ({
            index: cell.index,
            status: 'complete',
            spans: [],
          })),
          cellsComplete: true,
          timings: { totalMs: 1 },
        },
      } satisfies PiiResultResponse;
    }
    return {
      type: 'PII_RESULT',
      payload: { requestId: request.payload.requestId, spans: [], timings: { totalMs: 1 } },
    } satisfies PiiResultResponse;
  });

  const callbacks = makeCallbacks();
  const getInputElement = options.adapterInput ?? (() => input);
  const interceptor = new PasteInterceptor({ ...adapter, getInputElement }, callbacks);
  if (options.mode) interceptor.setEnforcementMode(options.mode);
  if (options.failClosed) interceptor.setFailClosed(true);
  interceptor.start();

  const event = new Event(kind, { bubbles: true, cancelable: true, composed: true }) as
    | ClipboardEvent
    | DragEvent;
  const data = {
    getData: (type: string) =>
      type === 'text/html' ? payload.html : type === 'text/plain' ? payload.plain : '',
  };
  Object.defineProperty(event, kind === 'paste' ? 'clipboardData' : 'dataTransfer', { value: data });
  input.dispatchEvent(event);
  await flush();

  const snapshot: Snapshot = {
    prevented: event.defaultPrevented,
    requests,
    fallback: (callbacks.onTableFallback as jest.Mock).mock.calls,
    errors: (callbacks.onError as jest.Mock).mock.calls,
    noPii: (callbacks.onNoPii as jest.Mock).mock.calls,
    tableDetected: (callbacks.onTableDetected as jest.Mock).mock.calls.length,
    failClosedBlocked: (callbacks.onFailClosedBlocked as jest.Mock).mock.calls.length,
  };
  interceptor.stop();
  return snapshot;
}

describe('drop/paste structured-table parity (A1 fixtures)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    document.body.replaceChildren();
    (chrome.storage.local.get as jest.Mock).mockResolvedValue({ pg_settings: DEFAULT_SETTINGS });
  });

  const files = fixtureFiles();
  test('fixtures are present', () => {
    expect(files.length).toBeGreaterThanOrEqual(33);
  });

  it.each(files.map((file) => [path.relative(FIXTURE_ROOT, file), file]))(
    'drop matches paste for %s',
    async (_label, file) => {
      const fixture = readFixture(file as string);
      const paste = await run('paste', fixture);
      const drop = await run('drop', fixture);

      expect(drop).toEqual(paste);
      expect(drop.prevented).toBe(true);
    },
  );

  it('blocks an unreadable table drop in block mode instead of inserting the flat text', async () => {
    const broken = '<!-- <table> --><div>broken</div>';
    const plain = 'Synthetic private text that cannot be read as a table.';
    const paste = await run('paste', { html: broken, plain }, { mode: 'block' });
    const drop = await run('drop', { html: broken, plain }, { mode: 'block' });

    expect(drop).toEqual(paste);
    expect(drop.prevented).toBe(true);
    expect(drop.requests).toEqual([]);
    expect(drop.errors).toEqual([['Table could not be read. Paste blocked by policy.']]);
    expect(drop.noPii).toEqual([]);
  });

  it('parses a short-plain table before the length gate on drop and paste', async () => {
    const html = '<table><tr><td>Anna</td><td>42</td></tr><tr><td>Bodo</td><td></td></tr></table>';
    const paste = await run('paste', { html, plain: 'A' });
    const drop = await run('drop', { html, plain: 'A' });

    expect(drop).toEqual(paste);
    expect(drop.prevented).toBe(true);
    expect(drop.requests).toHaveLength(1);
    expect(drop.requests[0].cells).toEqual([
      { index: 0, text: 'Anna' },
      { index: 1, text: '42' },
      { index: 2, text: 'Bodo' },
      { index: 3, text: '' },
    ]);
    expect(drop.noPii).toEqual([['Anna\t42\nBodo\t']]);
  });

  it('keeps fail-closed on an unverified editable drop target', async () => {
    const input = document.createElement('input');
    input.type = 'text';
    document.body.append(input);
    const html = '<table><tr><td>Anna</td><td>42</td></tr><tr><td>Bodo</td><td>x</td></tr></table>';

    const drop = await run(
      'drop',
      { html, plain: 'Anna\t42\nBodo\tx' },
      { failClosed: true, target: input, adapterInput: () => null },
    );

    expect(drop.prevented).toBe(true);
    expect(drop.requests).toEqual([]);
    expect(drop.noPii).toEqual([]);
    expect(drop.failClosedBlocked).toBe(1);
  });
});
