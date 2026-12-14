/**
 * Detection-layer wiring of the cell mode (ADR 0012 §3/§7): cell-local spans
 * are lifted onto the review text and grouped back by cell address. The cell
 * address stays transport data; the PiiSpan keeps its fields.
 */
import { JSDOM } from 'jsdom';
import { parsePastedTable, type ParsedTable } from '../../src/content/structured/table-parser';
import { prepareTableReview } from '../../src/content/structured/table-review';
import { cellKey } from '../../src/ui/overlay/overlay-table';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { CellScanResult, PiiSpan } from '../../src/shared/message-types';

beforeAll(() => {
  // The parser needs a DOMParser; TextEncoder must stay the Node one.
  (globalThis as { DOMParser?: unknown }).DOMParser =
    new JSDOM('').window.DOMParser;
});

function parsed(): ParsedTable {
  const result = parsePastedTable(
    [
      '<table><tr><td>Ada Lovelace</td><td>ada@example.test</td></tr>',
      '<tr><td>Berlin</td><td>Q3</td></tr></table>',
    ].join(''),
    'Ada Lovelace\tada@example.test\nBerlin\tQ3',
  );
  if (result.kind !== 'table') throw new Error(`fixture fell back: ${result.reason}`);
  return result;
}

function span(start: number, end: number, text: string, type: PiiSpan['entity_type']): PiiSpan {
  return { start, end, entity_type: type, score: 0.9, text, source: 'regex' };
}

const RESULTS: CellScanResult[] = [
  { index: 0, status: 'complete', spans: [span(0, 3, 'Ada', 'PERSON')] },
  { index: 1, status: 'partial', spans: [span(0, 16, 'ada@example.test', 'EMAIL')] },
  { index: 2, status: 'complete', spans: [] },
  { index: 3, status: 'skipped', spans: [] },
];

describe('prepareTableReview', () => {
  it('applies the per-cell status and lifts cell-local offsets onto the review text', () => {
    const prepared = prepareTableReview(
      { table: parsed(), cells: RESULTS, complete: false },
      DEFAULT_SETTINGS,
      {},
    );

    expect(prepared.complete).toBe(false);
    expect(prepared.originalText).toBe('Ada Lovelace\tada@example.test\nBerlin\tQ3');
    expect(prepared.table.cells.map((cell) => cell.status)).toEqual([
      'complete',
      'partial',
      'complete',
      'skipped',
    ]);
    expect(prepared.spans).toEqual([
      expect.objectContaining({ start: 0, end: 3, text: 'Ada', entity_type: 'PERSON' }),
      expect.objectContaining({
        start: 13,
        end: 29,
        text: 'ada@example.test',
        entity_type: 'EMAIL',
      }),
    ]);
    expect(prepared.cellSpanIndices).toEqual({
      [cellKey(0, 0)]: [0],
      [cellKey(0, 1)]: [1],
    });
  });

  it('marks a cell without a scan result as skipped, never clean', () => {
    const prepared = prepareTableReview(
      { table: parsed(), cells: RESULTS.slice(0, 1), complete: true },
      DEFAULT_SETTINGS,
      {},
    );

    expect(prepared.table.cells.map((cell) => cell.status)).toEqual([
      'complete',
      'skipped',
      'skipped',
      'skipped',
    ]);
  });

  it('drops allowlisted cell findings through the shared review filter', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      allowlist: [{ pattern: 'ada@example.test', scope: 'any' as const, addedAt: 0, source: 'manual' as const }],
    };
    const prepared = prepareTableReview(
      { table: parsed(), cells: RESULTS, complete: false },
      settings,
      {},
    );

    expect(prepared.spans.map((entry) => entry.text)).toEqual(['Ada']);
    expect(prepared.cellSpanIndices).toEqual({ [cellKey(0, 0)]: [0] });
  });
});
