import { parsePlaceholder } from '../../shared/placeholder-variants';
import type { ParsedTable } from './table-parser';

/**
 * One cell-review decision: the cell at (row, col) is replaced by
 * `placeholder`. Cells without a decision keep their original text.
 * Merged cells are only reviewable at their anchor (ADR 0012 §5).
 */
export interface CellReplacement {
  row: number;
  col: number;
  /** Canonical extension placeholder, e.g. `[PERSON_1]` or `[EMAIL_2]`. */
  placeholder: string;
}

/**
 * Renders the reviewed table as TSV, the default output format (ADR 0012 §8).
 * Pure and deterministic: no storage, no network, no timers.
 *
 * A cell containing TAB, CR, LF or `"` is quoted RFC-4180-style (`"` doubled)
 * so a redacted cell can never bleed into its neighbour.
 *
 * A cell whose scan status is not `complete` is named in a comment line in
 * front of the data (`# partial: r3c2`), so it never reads as clean
 * (ADR 0012 §7). A fully scanned table renders without any marker.
 * `parseTsvTable` does not strip `# ` lines yet, so a marked table does not
 * round-trip until the parser handles the comment lines (open point).
 */
export function renderTableTsv(
  table: ParsedTable,
  replacements: readonly CellReplacement[] = [],
  options: { annotate?: boolean } = {},
): string {
  const texts = redactedTexts(table, replacements);
  // Review markers belong to the reviewed result. The original-paste path
  // must reproduce the user's table unchanged, so it passes annotate: false.
  const lines: string[] = options.annotate === false ? [] : uncleanCellMarkers(table, '# ');
  for (let row = 0; row < table.rows; row++) {
    lines.push(
      texts
        .slice(row * table.cols, (row + 1) * table.cols)
        .map(quoteTsvCell)
        .join('\t'),
    );
  }
  return lines.join('\n');
}

/**
 * Renders the reviewed table as a Markdown table — optional, never a silent
 * conversion of the TSV default (ADR 0012 §8). Uses the first row as header.
 *
 * Cells that are not `complete` lead as blockquote lines instead of TSV
 * comments: Markdown has no comment syntax and HTML is forbidden (§8).
 */
export function renderTableMarkdown(
  table: ParsedTable,
  replacements: readonly CellReplacement[] = [],
): string {
  if (table.rows === 0) return '';
  const texts = redactedTexts(table, replacements);
  const line = (row: number): string =>
    `| ${texts
      .slice(row * table.cols, (row + 1) * table.cols)
      .map(markdownCell)
      .join(' | ')} |`;
  const separator = `| ${Array.from({ length: table.cols }, () => '---').join(' | ')} |`;
  const lines = [line(0), separator];
  for (let row = 1; row < table.rows; row++) lines.push(line(row));
  const markers = uncleanCellMarkers(table, '> ');
  return markers.length > 0 ? [...markers, '', ...lines].join('\n') : lines.join('\n');
}

/**
 * One marker line per cell that is not `complete` (ADR 0012 §7). Coordinates
 * are 1-based and row-first, like the overlay's cell label; the status decides,
 * never the cell text.
 */
function uncleanCellMarkers(table: ParsedTable, prefix: string): string[] {
  const markers: string[] = [];
  // `cells` is row-major, so the markers come out in reading order.
  for (const cell of table.cells) {
    if (cell.status !== 'complete') {
      markers.push(`${prefix}${cell.status}: r${cell.row + 1}c${cell.col + 1}`);
    }
  }
  return markers;
}

function redactedTexts(table: ParsedTable, replacements: readonly CellReplacement[]): string[] {
  const texts = table.cells.map((cell) => cell.text);
  const seen = new Set<number>();
  for (const { row, col, placeholder } of replacements) {
    if (row < 0 || row >= table.rows || col < 0 || col >= table.cols) {
      throw new Error('Zell-Redaktion außerhalb der Tabelle');
    }
    // Anything else would put the original value back into the output.
    if (parsePlaceholder(placeholder) === null) {
      throw new Error('Zell-Redaktion erwartet einen Platzhalter der Form [TYP_N]');
    }
    const index = row * table.cols + col;
    if (seen.has(index)) throw new Error('Doppelte Zell-Redaktion');
    if (isCoveredSlot(table, row, col)) {
      throw new Error('Zell-Redaktion auf einem überdeckten Verbund-Slot');
    }
    seen.add(index);
    texts[index] = placeholder;
  }
  return texts;
}

function isCoveredSlot(table: ParsedTable, row: number, col: number): boolean {
  return table.merges.some(
    (merge) =>
      row >= merge.row &&
      row < merge.row + merge.rowSpan &&
      col >= merge.col &&
      col < merge.col + merge.colSpan &&
      !(row === merge.row && col === merge.col),
  );
}

function quoteTsvCell(value: string): string {
  return /[\t\n\r"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function markdownCell(value: string): string {
  // shortcut: Markdown cells are single-line; LF becomes a space because
  // `<br>` would emit HTML, which ADR 0012 §8 forbids.
  return value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r\n?|\n/g, ' ');
}
