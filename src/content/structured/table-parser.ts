import { MAX_DETECTION_TEXT_LENGTH, MIN_PASTE_LENGTH } from '../../shared/constants';

/**
 * Caps for the cell mode (ADR 0012 §5). Lowering them needs no ADR, raising
 * them does. They sit in the parser so pathological HTML never reaches the
 * matcher or the overlay.
 */
export const MAX_TABLE_ROWS = 2_000;
export const MAX_TABLE_CELLS = 20_000;
export const MAX_CELL_CHARS = 10_000;
/** Same number as the pre-WASM detection cap by design (ADR 0012 §5). */
export const MAX_TABLE_CHARS = MAX_DETECTION_TEXT_LENGTH;

/**
 * Cheap guard on the raw `text/html` string *before* DOMParser runs (spike R3).
 * A multi-MB string can pin memory and the main thread before any cell cap can
 * apply, because the cell caps only take effect after parsing. 4 MB is far
 * above any real spreadsheet selection; raising it needs a measurement, not a
 * guess. The check counts UTF-16 code units, which is the same unit the string
 * already occupies. A breach is a normal fallback, never a truncation.
 */
export const MAX_TABLE_HTML_CHARS = 4_000_000;

/**
 * Per-cell scan status of the cell-mode wire contract (ADR 0012 §7).
 * `partial` is set by the detection layer, never by this parser; a cell is
 * only "clean" while its status is `complete`.
 */
export type StructuredCellStatus = 'complete' | 'partial' | 'skipped';

export type TableCell = {
  row: number;
  col: number;
  text: string;
  status: StructuredCellStatus;
};

/** Merged rectangle; text lives only at the anchor (min row, min col). */
export type TableMerge = {
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
};

export type ParsedTable = {
  kind: 'table';
  rows: number;
  cols: number;
  /** Row-major, every expanded slot; covered slots are empty. */
  cells: TableCell[];
  merges: TableMerge[];
  totalChars: number;
  status: 'complete';
};

export type TableFallbackReason =
  | 'no-table'
  | 'too-large'
  | 'too-small'
  | 'cap-exceeded'
  | 'multiple-tables'
  | 'parse-error';

export type TableFallback = {
  kind: 'fallback';
  reason: TableFallbackReason;
  status: 'skipped';
  /** Which cap broke, when `reason` is 'cap-exceeded'. */
  cap?: 'rows' | 'cells' | 'chars' | 'cell-chars';
  /** Plain text unchanged; the caller owns paste/block (ADR 0012 §6). */
  text: string;
  /** Visible overlay label — a fallback is never silent (ADR 0012 §6). */
  message: string;
};

export type TableParseResult = ParsedTable | TableFallback;

const TABLE_TOKEN = /<table[\s>]/i;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT']);

const FALLBACK_MESSAGES: Record<TableFallbackReason, string> = {
  'no-table': 'Keine Tabelle erkannt — Fließtext-Modus',
  'too-large': 'Tabelle zu groß — Fließtext-Modus',
  'too-small': 'Tabelle zu klein — Fließtext-Modus',
  'cap-exceeded': 'Tabelle zu groß — Fließtext-Modus',
  'multiple-tables': 'Mehrere Tabellen — Fließtext-Modus',
  'parse-error': 'Tabelle nicht lesbar — Fließtext-Modus',
};

/**
 * Parses a clipboard `text/html` payload into a cell matrix (ADR 0012 Stufe A).
 * Pure and deterministic: no DOM attachment, no storage, no network, no timers.
 *
 * A cap breach never truncates the table — the whole table falls back to the
 * plain-text path with a visible label (ADR 0012 §5/§6).
 */
export function parsePastedTable(html: string, plainText: string): TableParseResult {
  if (!TABLE_TOKEN.test(html)) return fallback('no-table', plainText);
  // Cheap size guard before the parser touches a multi-MB string (spike R3).
  // Only table candidates reach this point, so a huge non-table paste keeps
  // its silent `no-table` path. A breach falls back, it is never truncated.
  if (html.length > MAX_TABLE_HTML_CHARS) return fallback('too-large', plainText);

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(html, 'text/html');
  } catch {
    return fallback('parse-error', plainText);
  }

  // Detached document: nothing is ever appended to the live page (ADR 0012 §2).
  const tables = topLevelTables(doc);
  if (tables.length === 0) return fallback('parse-error', plainText);
  if (tables.length > 1) return fallback('multiple-tables', plainText);

  return parseTable(tables[0], plainText);
}

function parseTable(table: HTMLTableElement, plainText: string): TableParseResult {
  const domRows = Array.from(table.rows);
  if (domRows.length > MAX_TABLE_ROWS) return fallback('cap-exceeded', plainText, 'rows');

  const grid: TableCell[][] = [];
  const merges: TableMerge[] = [];
  let cols = 0;
  let totalChars = 0;

  for (let row = 0; row < domRows.length; row++) {
    let col = 0;
    for (const cellEl of Array.from(domRows[row].cells)) {
      const rowSpan = spanAttr(cellEl.getAttribute('rowspan'));
      const colSpan = spanAttr(cellEl.getAttribute('colspan'));
      const text = cellText(cellEl);

      if (text.length > MAX_CELL_CHARS) return fallback('cap-exceeded', plainText, 'cell-chars');
      if (row + rowSpan > MAX_TABLE_ROWS) return fallback('cap-exceeded', plainText, 'rows');
      const nextCols = Math.max(cols, col + colSpan);
      if ((row + rowSpan) * nextCols > MAX_TABLE_CELLS) {
        return fallback('cap-exceeded', plainText, 'cells');
      }
      totalChars += text.length;
      if (totalChars > MAX_TABLE_CHARS) return fallback('cap-exceeded', plainText, 'chars');
      cols = nextCols;

      // Anchor is the first free column of the row; covered slots stay empty.
      while (grid[row]?.[col] !== undefined) col++;
      for (let dr = 0; dr < rowSpan; dr++) {
        for (let dc = 0; dc < colSpan; dc++) {
          const r = row + dr;
          const c = col + dc;
          grid[r] ??= [];
          grid[r][c] = {
            row: r,
            col: c,
            text: dr === 0 && dc === 0 ? text : '',
            status: 'complete',
          };
        }
      }
      if (rowSpan > 1 || colSpan > 1) merges.push({ row, col, rowSpan, colSpan });
      col += colSpan;
    }
  }

  return finalizeTable(grid, merges, plainText);
}

/**
 * Shared tail of both input formats: fills the rectangular matrix, enforces
 * the caps and the table minimum without truncating (ADR 0012 §5).
 */
function finalizeTable(
  grid: TableCell[][],
  merges: TableMerge[],
  plainText: string,
): TableParseResult {
  const rows = grid.length;
  const cols = grid.reduce((max, cells) => Math.max(max, cells.length), 0);
  if (rows > MAX_TABLE_ROWS) return fallback('cap-exceeded', plainText, 'rows');
  if (rows * cols > MAX_TABLE_CELLS) return fallback('cap-exceeded', plainText, 'cells');

  const cells: TableCell[] = [];
  let totalChars = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = grid[r]?.[c] ?? { row: r, col: c, text: '', status: 'complete' as const };
      if (cell.text.length > MAX_CELL_CHARS) return fallback('cap-exceeded', plainText, 'cell-chars');
      totalChars += cell.text.length;
      if (totalChars > MAX_TABLE_CHARS) return fallback('cap-exceeded', plainText, 'chars');
      cells.push(cell);
    }
  }

  const nonEmptyCells = cells.filter((cell) => cell.text.trim() !== '').length;
  if (rows < 2 || cols < 2 || nonEmptyCells < 2 || totalChars < MIN_PASTE_LENGTH) {
    return fallback('too-small', plainText);
  }

  return { kind: 'table', rows, cols, cells, merges, totalChars, status: 'complete' };
}

/**
 * Parses TSV — including the output of `renderTableTsv` — back into the same
 * cell matrix. RFC-4180-style quoting: TAB, CR, LF and `"` force quoting,
 * `""` inside a quoted field is a literal quote. Merged cells do not survive
 * TSV; only the anchor value and the empty covered slots do (ADR 0012 §5).
 */
export function parseTsvTable(tsv: string): TableParseResult {
  // Review markers (`# partial: r3c2`) carry status, not data; dropping them
  // keeps the round trip intact for annotated tables as well.
  const data = tsv
    .split('\n')
    .filter((line) => !/^# (?:partial|skipped): r\d+c\d+$/.test(line))
    .join('\n');
  tsv = data;
  const rowsText: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  let i = 0;

  const endField = (): void => {
    row.push(value);
    value = '';
  };
  const endRow = (): void => {
    endField();
    rowsText.push(row);
    row = [];
  };

  while (i < tsv.length) {
    const ch = tsv[i];
    if (quoted) {
      if (ch === '"') {
        if (tsv[i + 1] === '"') {
          value += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i += 1;
        continue;
      }
      if (ch === '\r') {
        value += '\n';
        i += tsv[i + 1] === '\n' ? 2 : 1;
        continue;
      }
      value += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && value === '') {
      quoted = true;
      i += 1;
      continue;
    }
    if (ch === '\t') {
      endField();
      i += 1;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      endRow();
      i += ch === '\r' && tsv[i + 1] === '\n' ? 2 : 1;
      continue;
    }
    value += ch;
    i += 1;
  }
  // A trailing line break already closed its row; anything else is a last row.
  if (value !== '' || row.length > 0) endRow();

  if (rowsText.length > MAX_TABLE_ROWS) return fallback('cap-exceeded', tsv, 'rows');
  const cols = rowsText.reduce((max, cells) => Math.max(max, cells.length), 0);
  if (rowsText.length * cols > MAX_TABLE_CELLS) return fallback('cap-exceeded', tsv, 'cells');

  const grid: TableCell[][] = rowsText.map((texts, row) =>
    Array.from({ length: cols }, (_, col) => ({
      row,
      col,
      text: texts[col] ?? '',
      status: 'complete' as const,
    })),
  );
  return finalizeTable(grid, [], tsv);
}

function topLevelTables(doc: Document): HTMLTableElement[] {
  return Array.from(doc.querySelectorAll('table')).filter(
    (table) => table.parentElement?.closest('table') == null,
  );
}

/** Non-numeric, negative and 0 spans become 1 (spike R7; `rowspan=0` open point). */
function spanAttr(value: string | null): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Text only, never HTML: script/style/template dropped, `<br>` → `\n`, nested
 * tables flattened with TAB/LF. Entities are already decoded by DOMParser and
 * must not be decoded twice.
 *
 * Trimming (spike R8, S1): only outer whitespace is removed, so leading
 * indentation and trailing padding from clipboard HTML do not leak into cell
 * content or match spans. Inner whitespace — tabs, line breaks, runs of
 * spaces — stays untouched, because it is cell content. NBSP is normalized to
 * a plain space first, so a `&nbsp;` at the edge is trimmed deterministically
 * as well; `String.prototype.trim` removes the full Unicode whitespace set.
 */
function cellText(cell: Element): string {
  const parts: string[] = [];
  appendText(cell, parts);
  return parts.join('').replace(/\r\n?/g, '\n').replace(/\u00A0/g, ' ').trim();
}

function appendText(node: Element, parts: string[]): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) {
      parts.push(child.nodeValue ?? '');
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toUpperCase();
    if (SKIP_TAGS.has(tag)) continue;
    if (tag === 'BR') {
      parts.push('\n');
      continue;
    }
    if (tag === 'TABLE') {
      parts.push(nestedTableText(el as HTMLTableElement));
      continue;
    }
    appendText(el, parts);
  }
}

function nestedTableText(table: HTMLTableElement): string {
  return Array.from(table.rows)
    .map((row) => Array.from(row.cells).map((cell) => cellText(cell)).join('\t'))
    .join('\n');
}

function fallback(
  reason: TableFallbackReason,
  plainText: string,
  cap?: TableFallback['cap'],
): TableFallback {
  return { kind: 'fallback', reason, status: 'skipped', cap, text: plainText, message: FALLBACK_MESSAGES[reason] };
}
