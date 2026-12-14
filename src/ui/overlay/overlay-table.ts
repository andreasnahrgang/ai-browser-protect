/**
 * Privacy Guardrail — Review Overlay table view
 *
 * Pure builder for the cell matrix shown by the overlay (ADR 0012 A4). The
 * table is rendered as a matrix of review units; a cell behaves like one span
 * (accept / retype / dismiss), so this module only folds the span state into
 * cells and never renders HTML itself. Cell text stays text — the component
 * interpolates it, so pasted HTML can never reach the shadow root.
 */

import type { EntityType } from '../../shared/message-types';
import type {
  ParsedTable,
  StructuredCellStatus,
} from '../../content/structured/table-parser';

/** Smallest slice of the overlay span state a cell needs. */
export type CellSpanState = {
  enabled: boolean;
  locked: boolean;
  entityType: EntityType;
};

export type CellDecision = 'none' | 'accepted' | 'rejected' | 'mixed';

export type TableCellView = {
  row: number;
  col: number;
  /** Merge expansion for the anchor; 1 for a plain cell. */
  rowSpan: number;
  colSpan: number;
  /** Slot covered by a merge anchored at `anchor`; renders nothing. */
  covered: boolean;
  anchor: { row: number; col: number } | null;
  text: string;
  status: StructuredCellStatus;
  /** Finding span indices of the anchor cell; empty means a neutral cell. */
  spanIndices: number[];
  decision: CellDecision;
  /** Shared type of the cell's findings; `null` when they differ. */
  entityType: EntityType | null;
  lockedCount: number;
};

export type TableView = {
  rows: number;
  cols: number;
  /** Row-major, every slot — covered slots mirror their anchor. */
  grid: TableCellView[][];
  /** Renderable cells whose scan status is not `complete` (ADR 0012 §7). */
  uncheckedCount: number;
  /** A table is only "clean" when every cell was scanned completely. */
  fullyChecked: boolean;
  /** Renderable cells holding at least one finding. */
  findingCells: number;
  /** …of those, the ones with at least one accepted finding. */
  enabledCells: number;
};

/** Stable cell key of the parser's `{row, col}` address. */
export function cellKey(row: number, col: number): string {
  return `${row}:${col}`;
}

/**
 * Folds span state into the parser's cell matrix. `cellSpanIndices` maps a
 * cell key to span indices; findings bound to a covered slot are moved onto
 * the merge anchor so a merged value can never be decided on a hidden slot
 * (ADR 0012 §5).
 */
export function buildTableView(
  table: ParsedTable,
  cellSpanIndices: Readonly<Record<string, readonly number[]>>,
  states: readonly CellSpanState[],
): TableView {
  const source = new Map(table.cells.map((cell) => [cellKey(cell.row, cell.col), cell]));
  const { anchored, anchorOf, coveredBy } = indexMerges(table.merges);

  const spanIndicesOf = (key: string): number[] => [
    ...(cellSpanIndices[key] ?? []),
    ...(coveredBy.get(key) ?? []).flatMap((covered) => cellSpanIndices[covered] ?? []),
  ];

  const grid: TableCellView[][] = [];
  let uncheckedCount = 0;
  let findingCells = 0;
  let enabledCells = 0;

  for (let row = 0; row < table.rows; row++) {
    const line: TableCellView[] = [];
    for (let col = 0; col < table.cols; col++) {
      const key = cellKey(row, col);
      const anchor = anchorOf.get(key) ?? null;
      const spanIndices = anchor ? [] : spanIndicesOf(key);
      const span = anchored.get(key);
      const status = source.get(key)?.status ?? 'complete';

      if (!anchor) {
        if (status !== 'complete') uncheckedCount++;
        if (spanIndices.length > 0) {
          findingCells++;
          if (spanIndices.some((index) => states[index]?.enabled)) enabledCells++;
        }
      }

      line.push({
        row,
        col,
        rowSpan: span?.rowSpan ?? 1,
        colSpan: span?.colSpan ?? 1,
        covered: anchor !== null,
        anchor,
        text: source.get(key)?.text ?? '',
        status,
        spanIndices,
        ...measure(spanIndices, states),
      });
    }
    grid.push(line);
  }

  mirrorAnchors(grid);

  return {
    rows: grid.length,
    cols: table.cols,
    grid,
    uncheckedCount,
    fullyChecked: uncheckedCount === 0,
    findingCells,
    enabledCells,
  };
}

/** Merge lookup tables: anchor spans, covered slot → anchor, anchor → covered slots. */
function indexMerges(merges: ParsedTable['merges']) {
  const anchored = new Map<string, { rowSpan: number; colSpan: number }>();
  const anchorOf = new Map<string, { row: number; col: number }>();
  const coveredBy = new Map<string, string[]>();

  for (const merge of merges) {
    const anchorKey = cellKey(merge.row, merge.col);
    anchored.set(anchorKey, { rowSpan: merge.rowSpan, colSpan: merge.colSpan });
    const covered: string[] = [];
    for (let dr = 0; dr < merge.rowSpan; dr++) {
      for (let dc = 0; dc < merge.colSpan; dc++) {
        if (dr === 0 && dc === 0) continue;
        const coveredKey = cellKey(merge.row + dr, merge.col + dc);
        anchorOf.set(coveredKey, { row: merge.row, col: merge.col });
        covered.push(coveredKey);
      }
    }
    coveredBy.set(anchorKey, covered);
  }

  return { anchored, anchorOf, coveredBy };
}

/**
 * Covered slots mirror the anchor: same decision, same findings, no separate
 * controls anywhere in the UI.
 */
function mirrorAnchors(grid: TableCellView[][]): void {
  for (const line of grid) {
    for (const cell of line) {
      if (!cell.covered || !cell.anchor) continue;
      const anchorCell = grid[cell.anchor.row]?.[cell.anchor.col];
      if (!anchorCell) continue;
      cell.spanIndices = anchorCell.spanIndices;
      cell.decision = anchorCell.decision;
      cell.entityType = anchorCell.entityType;
      cell.lockedCount = anchorCell.lockedCount;
    }
  }
}

function measure(
  spanIndices: readonly number[],
  states: readonly CellSpanState[],
): Pick<TableCellView, 'decision' | 'entityType' | 'lockedCount'> {
  const found = spanIndices
    .map((index) => states[index])
    .filter((state): state is CellSpanState => state !== undefined);
  if (found.length === 0) {
    return { decision: 'none', entityType: null, lockedCount: 0 };
  }
  const enabled = found.filter((state) => state.enabled).length;
  const decision: CellDecision =
    enabled === 0 ? 'rejected' : enabled === found.length ? 'accepted' : 'mixed';
  const first = found[0].entityType;
  return {
    decision,
    entityType: found.every((state) => state.entityType === first) ? first : null,
    lockedCount: found.filter((state) => state.locked).length,
  };
}
