/**
 * Table review mode (ADR 0012 A4): the overlay renders the parsed table as a
 * matrix and every cell behaves like one span — same accept/retype/dismiss
 * actions, same severity lock, same approve path.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { get } from 'svelte/store';
import type { PiiSpan } from '../../src/shared/message-types';
import type { ParsedTable } from '../../src/content/structured/table-parser';
import {
  OverlayModel,
  type OverlayCallbacks,
  type TableReview,
} from '../../src/ui/overlay/overlay-model';
import { buildTableView, cellKey } from '../../src/ui/overlay/overlay-table';

const TEXT = 'Report\tQ3\nAda\tada@example.test\tPRJ-42\n\tBob\tX Y';

function callbacks() {
  return {
    onConfirm: jest.fn(),
    onPasteOriginal: jest.fn(),
    onCancel: jest.fn(),
    onFeedback: jest.fn(),
    onAddToAllowlist: jest.fn(),
    onEditDetails: jest.fn(),
  };
}

const TABLE: ParsedTable = {
  kind: 'table',
  rows: 3,
  cols: 3,
  totalChars: 48,
  status: 'complete',
  merges: [{ row: 0, col: 0, rowSpan: 1, colSpan: 2 }],
  cells: [
    { row: 0, col: 0, text: 'Report', status: 'complete' },
    { row: 0, col: 1, text: '', status: 'complete' },
    { row: 0, col: 2, text: 'Q3', status: 'complete' },
    { row: 1, col: 0, text: 'Ada <b>Lovelace</b>', status: 'complete' },
    { row: 1, col: 1, text: 'ada@example.test', status: 'partial' },
    { row: 1, col: 2, text: 'PRJ-42', status: 'skipped' },
    { row: 2, col: 0, text: '', status: 'complete' },
    { row: 2, col: 1, text: 'Bob', status: 'complete' },
    { row: 2, col: 2, text: 'X Y', status: 'complete' },
  ],
};

const SPANS: PiiSpan[] = [
  { start: 0, end: 3, entity_type: 'PERSON', score: 0.9, text: 'Ada', source: 'regex' },
  { start: 4, end: 20, entity_type: 'EMAIL', score: 0.9, text: 'ada@example.test', source: 'regex' },
  // Below threshold on purpose: the high-severity lock keeps it selected.
  { start: 21, end: 27, entity_type: 'PROJECT_CODE', score: 0.3, text: 'PRJ-42', source: 'regex', severity: 'high' },
  { start: 28, end: 31, entity_type: 'PERSON', score: 0.9, text: 'Bob', source: 'regex' },
  // Two findings in one cell, with differing types.
  { start: 32, end: 33, entity_type: 'PERSON', score: 0.9, text: 'X', source: 'regex' },
  { start: 34, end: 35, entity_type: 'EMAIL', score: 0.9, text: 'Y', source: 'regex' },
];

const REVIEW: TableReview = {
  table: TABLE,
  cellSpanIndices: {
    [cellKey(1, 0)]: [0],
    [cellKey(1, 1)]: [1],
    [cellKey(1, 2)]: [2],
    [cellKey(2, 1)]: [3],
    [cellKey(2, 2)]: [4, 5],
  },
};

function lockedBySeverity(span: PiiSpan): boolean {
  return span.severity === 'high';
}

function buildModel(
  cb: OverlayCallbacks = callbacks(),
  review: TableReview | null = REVIEW,
  spans: PiiSpan[] = SPANS,
): OverlayModel {
  return new OverlayModel(TEXT, spans, cb, 0.5, undefined, undefined, lockedBySeverity, review);
}

function view(model: OverlayModel) {
  const current = get(model.tableView);
  if (!current) throw new Error('expected a table view');
  return current;
}

describe('buildTableView', () => {
  it('maps every slot and renders a merge once at its anchor', () => {
    const matrix = buildTableView(TABLE, REVIEW.cellSpanIndices, get(buildModel().spanStates));

    expect(matrix.rows).toBe(3);
    expect(matrix.cols).toBe(3);
    expect(matrix.grid[0][0].text).toBe('Report');
    expect(matrix.grid[0][0].colSpan).toBe(2);
    expect(matrix.grid[0][0].covered).toBe(false);
    expect(matrix.grid[0][1].covered).toBe(true);
    expect(matrix.grid[0][1].anchor).toEqual({ row: 0, col: 0 });
    // Covered slots mirror the anchor instead of carrying their own controls.
    expect(matrix.grid[0][1].decision).toBe(matrix.grid[0][0].decision);
  });

  it('moves findings bound to a covered slot onto the anchor', () => {
    const review: TableReview = {
      table: {
        ...TABLE,
        cells: TABLE.cells.map((cell) =>
          cell.row === 0 && cell.col === 1 ? { ...cell, text: 'Report' } : cell,
        ),
      },
      // A mis-wired caller bound the finding to the covered slot.
      cellSpanIndices: { [cellKey(0, 1)]: [3] },
    };

    const matrix = buildTableView(review.table, review.cellSpanIndices, get(buildModel().spanStates));

    expect(matrix.grid[0][0].spanIndices).toEqual([3]);
    expect(matrix.grid[0][1].spanIndices).toEqual([3]);
    expect(matrix.grid[0][1].decision).toBe(matrix.grid[0][0].decision);
  });

  it('derives accepted, rejected and mixed decisions from the span state', () => {
    const states = get(buildModel().spanStates);
    const matrix = buildTableView(TABLE, REVIEW.cellSpanIndices, states);

    expect(matrix.grid[1][0].decision).toBe('accepted');
    expect(matrix.grid[1][1].decision).toBe('accepted');
    expect(matrix.grid[2][2].decision).toBe('accepted');
    expect(matrix.grid[0][2].decision).toBe('none');
    expect(matrix.grid[0][2].spanIndices).toEqual([]);

    const mixed = buildTableView(TABLE, REVIEW.cellSpanIndices, [
      ...states.slice(0, 4),
      { ...states[4], enabled: false },
      states[5],
    ]);
    expect(mixed.grid[2][2].decision).toBe('mixed');
  });

  it('reports incomplete scans instead of treating the table as clean', () => {
    const matrix = buildTableView(TABLE, REVIEW.cellSpanIndices, get(buildModel().spanStates));
    expect(matrix.uncheckedCount).toBe(2);
    expect(matrix.fullyChecked).toBe(false);
    expect(matrix.grid[1][1].status).toBe('partial');
    expect(matrix.grid[1][2].status).toBe('skipped');

    const complete = buildTableView(
      { ...TABLE, cells: TABLE.cells.map((cell) => ({ ...cell, status: 'complete' as const })) },
      REVIEW.cellSpanIndices,
      get(buildModel().spanStates),
    );
    expect(complete.uncheckedCount).toBe(0);
    expect(complete.fullyChecked).toBe(true);
  });

  it('keeps cell text as raw text, never as markup', () => {
    const matrix = buildTableView(TABLE, REVIEW.cellSpanIndices, get(buildModel().spanStates));
    expect(matrix.grid[1][0].text).toBe('Ada <b>Lovelace</b>');
    expect(matrix.findingCells).toBe(5);
    expect(matrix.enabledCells).toBe(5);
  });
});

describe('OverlayModel table mode', () => {
  it('has no table view on the plain-text path', () => {
    const model = new OverlayModel(TEXT, SPANS, callbacks(), 0.5);
    expect(get(model.tableView)).toBeNull();
    model.toggleCell(1, 0, false);
    expect(get(model.spanStates)[0].enabled).toBe(true);
  });

  it('accepts and rejects one cell without touching another', () => {
    const model = buildModel();
    model.toggleCell(1, 0, false);

    expect(get(model.spanStates)[0].enabled).toBe(false);
    expect(get(model.spanStates)[1].enabled).toBe(true);
    expect(view(model).grid[1][0].decision).toBe('rejected');
    expect(view(model).grid[1][1].decision).toBe('accepted');

    model.toggleCell(1, 0, true);
    expect(view(model).grid[1][0].decision).toBe('accepted');
  });

  it('acts through the merge anchor when a covered slot is addressed', () => {
    const review: TableReview = {
      table: TABLE,
      cellSpanIndices: { ...REVIEW.cellSpanIndices, [cellKey(0, 0)]: [3] },
    };
    const model = buildModel(callbacks(), review);

    model.toggleCell(0, 1, false);
    expect(get(model.spanStates)[3].enabled).toBe(false);
    expect(view(model).grid[0][0].decision).toBe('rejected');
    expect(view(model).grid[0][1].decision).toBe('rejected');
  });

  it('leaves cells without findings neutral', () => {
    const model = buildModel();
    model.toggleCell(0, 2, false);
    model.retypeCell(0, 2, 'PHONE');

    expect(view(model).grid[0][2].decision).toBe('none');
    expect(get(model.spanStates).map((state) => state.enabled)).toEqual([
      true, true, true, true, true, true,
    ]);
  });

  it('keeps a high-severity cell selected, retype-proof and dismiss-proof', () => {
    const cb = callbacks();
    const model = buildModel(cb);

    expect(view(model).grid[1][2].lockedCount).toBe(1);

    model.toggleCell(1, 2, false);
    expect(get(model.spanStates)[2].enabled).toBe(true);
    expect(view(model).grid[1][2].decision).toBe('accepted');

    model.retypeCell(1, 2, 'PERSON');
    expect(get(model.spanStates)[2].entityType).toBe('PROJECT_CODE');

    model.openDismissMenuCell(1, 2, { top: 0, right: 0, bottom: 0, left: 0 });
    expect(get(model.dismissMenu)).toBeNull();
    model.dismissCell(1, 2, 'none');
    expect(get(model.spanStates)[2].enabled).toBe(true);
    expect(cb.onFeedback).not.toHaveBeenCalled();

    model.setThreshold(1);
    expect(get(model.spanStates)[2].enabled).toBe(true);
  });

  it('retypes every finding of a multi-finding cell', () => {
    const cb = callbacks();
    const model = buildModel(cb);

    expect(view(model).grid[2][2].entityType).toBeNull();

    model.retypeCell(2, 2, 'PHONE');
    const states = get(model.spanStates);
    expect(states[4].entityType).toBe('PHONE');
    expect(states[5].entityType).toBe('PHONE');
    expect(view(model).grid[2][2].entityType).toBe('PHONE');
    expect(cb.onFeedback).toHaveBeenCalledTimes(2);
  });

  it('dismisses a cell with the same feedback and allowlist path as a span', () => {
    const cb = callbacks();
    const model = buildModel(cb);

    model.dismissCell(1, 0, 'value');
    expect(get(model.spanStates)[0].whitelisted).toBe(true);
    expect(get(model.spanStates)[0].enabled).toBe(false);
    expect(cb.onAddToAllowlist).toHaveBeenCalledWith('Ada');
    expect(cb.onFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ detectedType: 'PERSON', correctedType: 'NOT_PII' }),
    );
  });

  it('opens the dismiss menu for the first unlocked finding of a cell', () => {
    const model = buildModel();
    model.openDismissMenuCell(2, 2, { top: 1, right: 2, bottom: 3, left: 4 });
    expect(get(model.dismissMenu)).toEqual(
      expect.objectContaining({ index: 4, spanText: 'X' }),
    );
    model.confirmDismiss('none');
    expect(get(model.spanStates)[4].enabled).toBe(false);
    expect(get(model.spanStates)[5].enabled).toBe(true);
  });

  it('confirms cell decisions through the existing span approve path', () => {
    const cb = callbacks();
    const model = buildModel(cb);
    model.toggleCell(1, 0, false);

    const approved = view(model);
    expect(approved.grid[1][0].decision).toBe('rejected');

    const spans = model.confirm();
    expect(cb.onConfirm).toHaveBeenCalledWith(spans, expect.any(Array));
    const approvedCells = cb.onConfirm.mock.calls[0][1];
    // One whole-cell decision per accepted cell; the rejected cell is not in it.
    expect(approvedCells).toEqual([
      { row: 1, col: 1, entityType: 'EMAIL', text: 'ada@example.test' },
      { row: 1, col: 2, entityType: 'PROJECT_CODE', text: 'PRJ-42' },
      { row: 2, col: 1, entityType: 'PERSON', text: 'Bob' },
      { row: 2, col: 2, entityType: 'PERSON', text: 'X Y' },
    ]);
    // Same objects, same offsets, same effective type — the anonymiser sees
    // exactly what it sees for a plain-span review.
    expect(spans.map((span) => [span.start, span.end, span.text])).toEqual([
      [4, 20, 'ada@example.test'],
      [21, 27, 'PRJ-42'],
      [28, 31, 'Bob'],
      [32, 33, 'X'],
      [34, 35, 'Y'],
    ]);
    expect(spans[1].entity_type).toBe('PROJECT_CODE');
  });
});

describe('table rendering safety', () => {
  const SOURCE = readFileSync(
    join(__dirname, '..', '..', 'src/ui/overlay/components/TableReview.svelte'),
    'utf8',
  );

  it('never injects cell text as HTML', () => {
    expect(SOURCE).not.toContain('{@html');
    expect(SOURCE).toContain('{cell.text}');
  });

  it('exposes table semantics and a keyboard-reachable region', () => {
    expect(SOURCE).toContain('<table');
    expect(SOURCE).toContain('aria-label="Pasted table"');
    expect(SOURCE).toContain('tabindex="0"');
    expect(SOURCE).toContain('aria-label={`Accept findings in ${cellLabel(cell)}`}');
  });
});
