import type { CellScanResult, PiiSpan, Settings } from '../../shared/message-types';
import { byteLength } from '../../shared/text-offsets';
import { prepareReviewSpans } from '../review-spans';
import { cellKey } from '../../ui/overlay/overlay-table';
import type { ParsedTable } from './table-parser';

/**
 * Review input of the structured paste path (ADR 0012 A4): the parsed matrix
 * plus the cell scan the offscreen document returned.
 */
export interface TableReviewSource {
  table: ParsedTable;
  cells: CellScanResult[];
  /** False when the WASM scan did not finish every cell (ADR 0012 §7). */
  complete: boolean;
}

export interface PreparedTableReview {
  /** The matrix with each cell's scan status applied; missing results are `skipped`. */
  table: ParsedTable;
  /** Cell text laid out as unquoted TSV; the review spans' offsets refer to it. */
  originalText: string;
  spans: PiiSpan[];
  /** Span indices grouped by anchor cell key, see `cellKey(row, col)`. */
  cellSpanIndices: Record<string, number[]>;
  complete: boolean;
}

/**
 * Lays the cells out, lifts the per-cell spans onto that text and runs the
 * same settings filtering as the flat-text path. Pure and deterministic.
 *
 * A cell without a scan result is `skipped`, never `complete`: an unscanned
 * cell must not read as clean (ADR 0012 §7). The cell address stays in this
 * transport/UI representation; PiiSpan gains no field.
 */
export function prepareTableReview(
  source: TableReviewSource,
  settings: Settings,
  adaptiveThresholds: Record<string, number>,
): PreparedTableReview {
  const { table } = source;
  const statusByIndex = new Map(source.cells.map((cell) => [cell.index, cell.status]));
  const ranged: ParsedTable = {
    ...table,
    cells: table.cells.map((cell) => ({
      ...cell,
      status: statusByIndex.get(cell.row * table.cols + cell.col) ?? 'skipped',
    })),
  };

  const rangeByIndex = new Map<number, { start: number; end: number }>();
  let originalText = '';
  let offset = 0;
  for (let row = 0; row < ranged.rows; row++) {
    for (let col = 0; col < ranged.cols; col++) {
      const cell = ranged.cells[row * ranged.cols + col];
      const start = offset;
      originalText += cell.text;
      offset += byteLength(cell.text);
      rangeByIndex.set(row * ranged.cols + col, { start, end: offset });
      if (col + 1 < ranged.cols) {
        originalText += '\t';
        offset += 1;
      }
    }
    if (row + 1 < ranged.rows) {
      originalText += '\n';
      offset += 1;
    }
  }

  const lifted: PiiSpan[] = [];
  for (const cell of source.cells) {
    const range = rangeByIndex.get(cell.index);
    if (!range) continue;
    for (const span of cell.spans) {
      lifted.push({ ...span, start: range.start + span.start, end: range.start + span.end });
    }
  }

  const spans = prepareReviewSpans(originalText, lifted, settings, adaptiveThresholds).sort(
    (left, right) => left.start - right.start || left.end - right.end,
  );

  const cellSpanIndices: Record<string, number[]> = {};
  const ranges = [...cellRanges(ranged, rangeByIndex)];
  spans.forEach((span, index) => {
    for (const [key, range] of ranges) {
      if (span.start >= range.start && span.start < range.end) {
        (cellSpanIndices[key] ??= []).push(index);
        break;
      }
    }
  });

  return { table: ranged, originalText, spans, cellSpanIndices, complete: source.complete };
}

function* cellRanges(
  table: ParsedTable,
  rangeByIndex: Map<number, { start: number; end: number }>,
): Generator<[string, { start: number; end: number }]> {
  for (let row = 0; row < table.rows; row++) {
    for (let col = 0; col < table.cols; col++) {
      const range = rangeByIndex.get(row * table.cols + col);
      if (range) yield [cellKey(row, col), range];
    }
  }
}
