/**
 * @jest-environment jsdom
 */
import {
  MAX_CELL_CHARS,
  MAX_TABLE_CELLS,
  MAX_TABLE_HTML_CHARS,
  MAX_TABLE_ROWS,
  parsePastedTable,
  type ParsedTable,
  type TableFallback,
} from '../../src/content/structured/table-parser';

function table(rowsHtml: string): string {
  return `<table><tbody>${rowsHtml}</tbody></table>`;
}

function row(cellsHtml: string): string {
  return `<tr>${cellsHtml}</tr>`;
}

function expectTable(result: ReturnType<typeof parsePastedTable>): ParsedTable {
  if (result.kind !== 'table') throw new Error(`expected table, got ${result.reason}`);
  return result;
}

function expectFallback(result: ReturnType<typeof parsePastedTable>): TableFallback {
  if (result.kind !== 'fallback') throw new Error('expected fallback');
  return result;
}

describe('parsePastedTable', () => {
  it('parses a plain 2x2 table with umlauts and an empty cell', () => {
    const html = table(
      row('<td>Müller</td><td>42</td>') + row('<td>Straße</td><td></td>'),
    );

    const parsed = expectTable(parsePastedTable(html, 'Müller\t42\nStraße\t'));

    expect(parsed.rows).toBe(2);
    expect(parsed.cols).toBe(2);
    expect(parsed.totalChars).toBe('Müller'.length + 2 + 'Straße'.length);
    expect(parsed.status).toBe('complete');
    expect(parsed.merges).toEqual([]);
    expect(parsed.cells.map((cell) => [cell.row, cell.col, cell.text])).toEqual([
      [0, 0, 'Müller'],
      [0, 1, '42'],
      [1, 0, 'Straße'],
      [1, 1, ''],
    ]);
    expect(parsed.cells.every((cell) => cell.status === 'complete')).toBe(true);
  });

  it('expands rowspan/colspan and keeps the value only at the anchor', () => {
    // (0,0) spans 2x2, (0,2) is the remaining row-0 cell, (1,2) must skip the
    // covered columns of row 1.
    const html = table(
      row('<td rowspan="2" colspan="2">Anker</td><td>B-Zelle</td>') + row('<td>C-Zelle</td>'),
    );

    const parsed = expectTable(parsePastedTable(html, ''));

    expect(parsed.rows).toBe(2);
    expect(parsed.cols).toBe(3);
    expect(parsed.cells.map((cell) => cell.text)).toEqual([
      'Anker',
      '',
      'B-Zelle',
      '',
      '',
      'C-Zelle',
    ]);
    expect(parsed.merges).toEqual([{ row: 0, col: 0, rowSpan: 2, colSpan: 2 }]);
    expect(parsed.totalChars).toBe('Anker'.length + 'B-Zelle'.length + 'C-Zelle'.length);
  });

  it('treats 0 and non-numeric spans as 1', () => {
    const html = table(
      row('<td rowspan="0" colspan="abc">Alpha</td><td>Beta</td>') +
        row('<td>Gamma</td><td>Delta</td>'),
    );

    const parsed = expectTable(parsePastedTable(html, ''));

    expect(parsed.rows).toBe(2);
    expect(parsed.cols).toBe(2);
    expect(parsed.merges).toEqual([]);
  });

  it('flattens a nested table into its carrier cell', () => {
    const inner = table(row('<td>Innen 1</td><td>Innen 2</td>'));
    const html = table(
      row(`<td>Außen A<br>Zeile 2</td><td>${inner}</td>`) +
        row('<td>Außen C</td><td>Außen D</td>'),
    );

    const parsed = expectTable(parsePastedTable(html, ''));

    expect(parsed.rows).toBe(2);
    expect(parsed.cols).toBe(2);
    expect(parsed.cells[0].text).toBe('Außen A\nZeile 2');
    expect(parsed.cells[1].text).toBe('Innen 1\tInnen 2');
  });

  it('drops script/style content and decodes entities exactly once', () => {
    const html = table(
      row('<td><script>alert(1)</script>A&amp;B&nbsp;C</td><td><style>p{}</style>Text&nbsp;</td>') +
        row('<td><img src="x" onerror="alert(2)">Bildlos</td><td>&lt;b&gt;</td>'),
    );

    const parsed = expectTable(parsePastedTable(html, ''));

    expect(parsed.cells[0].text).toBe('A&B C');
    expect(parsed.cells[1].text).toBe('Text');
    expect(parsed.cells[2].text).toBe('Bildlos');
    expect(parsed.cells[3].text).toBe('<b>');
    expect(parsed.cells.map((cell) => cell.text).join('')).not.toContain('alert');
  });

  it('normalizes CRLF and numeric newline entities to LF', () => {
    const html = table(
      row('<td>Eins&#10;Zwei</td><td>Drei<br>Vier</td>') + row('<td>Fünf</td><td>Sechs</td>'),
    );

    const parsed = expectTable(parsePastedTable(html, ''));

    expect(parsed.cells[0].text).toBe('Eins\nZwei');
    expect(parsed.cells[1].text).toBe('Drei\nVier');
  });

  it('keeps non-ASCII content (umlauts, emoji, CJK) intact', () => {
    const html = table(
      row('<td>Grüße aus Köln</td><td>Straße 1</td>') + row('<td>😀 emoji</td><td>東京</td>'),
    );

    const parsed = expectTable(parsePastedTable(html, ''));

    expect(parsed.cells.map((cell) => cell.text)).toEqual([
      'Grüße aus Köln',
      'Straße 1',
      '😀 emoji',
      '東京',
    ]);
  });

  it('is deterministic for identical input', () => {
    const html = table(row('<td>Eins</td><td>Zwei</td>') + row('<td>Drei</td><td>Vier</td>'));

    expect(parsePastedTable(html, 'x')).toEqual(parsePastedTable(html, 'x'));
  });

  describe('cell trimming (spike R8)', () => {
    it('trims outer whitespace only and keeps inner tabs and spaces', () => {
      const html = table(
        row('<td>  Anna  </td><td>\tZwei\t</td>') +
          row('<td>  a\tb  </td><td>\nDrei\n</td>'),
      );

      const parsed = expectTable(parsePastedTable(html, ''));

      expect(parsed.cells.map((cell) => cell.text)).toEqual(['Anna', 'Zwei', 'a\tb', 'Drei']);
      expect(parsed.totalChars).toBe(4 + 4 + 3 + 4);
    });

    it('normalizes NBSP first so edges are trimmed but inner NBSP becomes a space', () => {
      const html = table(
        row('<td>&nbsp;Name&nbsp;</td><td>\u00A0Wert</td>') +
          row('<td>Innen&nbsp;Wert</td><td>x</td>'),
      );

      const parsed = expectTable(parsePastedTable(html, ''));

      expect(parsed.cells.map((cell) => cell.text)).toEqual([
        'Name',
        'Wert',
        'Innen Wert',
        'x',
      ]);
    });

    it('keeps inner line breaks in multiline cells while trimming the edges', () => {
      const html = table(
        row('<td>\nZeile 1\nZeile 2\n</td><td><br>Kopf<br></td>') + row('<td>a</td><td>b</td>'),
      );

      const parsed = expectTable(parsePastedTable(html, ''));

      expect(parsed.cells[0].text).toBe('Zeile 1\nZeile 2');
      expect(parsed.cells[1].text).toBe('Kopf');
    });

    it('treats a cell of only whitespace as empty for the minimum check', () => {
      // Two non-empty cells + one whitespace-only cell: still a valid 2x2.
      const html = table(
        row('<td>Anna</td><td>   </td>') + row('<td>Bodo12</td><td>\u00A0\t\u00A0</td>'),
      );

      const parsed = expectTable(parsePastedTable(html, ''));

      expect(parsed.cells.map((cell) => cell.text)).toEqual(['Anna', '', 'Bodo12', '']);
    });
  });

  it('falls back to plain text when no table is present', () => {
    const plain = 'Nur ein Absatz ohne Tabelle';
    const result = expectFallback(parsePastedTable('<p>Nur ein Absatz</p>', plain));

    expect(result.reason).toBe('no-table');
    expect(result.status).toBe('skipped');
    expect(result.text).toBe(plain);
    expect(result.message).toContain('Fließtext-Modus');
  });

  it('falls back when the table token has no readable table element', () => {
    const result = expectFallback(
      parsePastedTable('<script>var html = "<table>";</script>', 'plain'),
    );

    expect(result.reason).toBe('parse-error');
    expect(result.text).toBe('plain');
  });

  it('falls back before DOMParser when the raw HTML exceeds the size guard', () => {
    const huge = `<table>${'x'.repeat(MAX_TABLE_HTML_CHARS)}`;
    const plain = 'plain text that must survive';
    const result = expectFallback(parsePastedTable(huge, plain));

    expect(result.reason).toBe('too-large');
    expect(result.status).toBe('skipped');
    expect(result.cap).toBeUndefined();
    expect(result.text).toBe(plain);
    expect(result.message).toContain('Fließtext-Modus');
  });

  it('parses a small table even when the flat text is below MIN_PASTE_LENGTH', () => {
    // R11: the table decision is its own criterion (ADR 0012 §5) and must not
    // ride on the plain-text minimum. Here `plain` is one character, yet the
    // table has enough content for the table minimum.
    const html = table(row('<td>Anna</td><td>42</td>') + row('<td>Bodo</td><td></td>'));
    const parsed = expectTable(parsePastedTable(html, 'A'));

    expect(parsed.rows).toBe(2);
    expect(parsed.cols).toBe(2);
    expect(parsed.totalChars).toBe(4 + 2 + 4);
  });

  it('flags short tables instead of dropping them silently', () => {
    const oneCell = expectFallback(parsePastedTable(table(row('<td>Einzelwert</td>')), 'Einzelwert'));
    expect(oneCell.reason).toBe('too-small');

    const oneRow = expectFallback(
      parsePastedTable(table(row('<td>Eins</td><td>Zwei</td>')), ''),
    );
    expect(oneRow.reason).toBe('too-small');

    // 2x2 but only 2 characters of content: below MIN_PASTE_LENGTH.
    const tooShort = expectFallback(
      parsePastedTable(table(row('<td>a</td><td>b</td>') + row('<td></td><td></td>')), ''),
    );
    expect(tooShort.reason).toBe('too-small');
  });

  it('falls back on two top-level tables instead of picking one', () => {
    const html = table(row('<td>Eins</td><td>Zwei</td>') + row('<td>Drei</td><td>Vier</td>')) +
      table(row('<td>Fünf</td><td>Sechs</td>') + row('<td>Sieben</td><td>Acht</td>'));

    const result = expectFallback(parsePastedTable(html, ''));

    expect(result.reason).toBe('multiple-tables');
  });

  describe('caps', () => {
    it('accepts exactly MAX_TABLE_ROWS rows without truncation', () => {
      const rows = Array.from({ length: MAX_TABLE_ROWS }, (_, i) => row(`<td>Zeile ${i}</td><td>x</td>`));
      const parsed = expectTable(parsePastedTable(table(rows.join('')), ''));

      expect(parsed.rows).toBe(MAX_TABLE_ROWS);
      expect(parsed.cols).toBe(2);
      expect(parsed.cells).toHaveLength(MAX_TABLE_ROWS * 2);
    });

    it('reports the rows cap when one row too many arrives', () => {
      const rows = Array.from({ length: MAX_TABLE_ROWS + 1 }, (_, i) => row(`<td>Zeile ${i}</td><td>x</td>`));
      const plain = 'Zeile 0\tx';
      const result = expectFallback(parsePastedTable(table(rows.join('')), plain));

      expect(result.reason).toBe('cap-exceeded');
      expect(result.cap).toBe('rows');
      expect(result.status).toBe('skipped');
      // No truncation: the untouched plain text is handed back for the fallback.
      expect(result.text).toBe(plain);
    });

    it('reports the cells cap', () => {
      const wide = row(`<td colspan="${MAX_TABLE_CELLS / 2 + 1}">x</td>`);
      const result = expectFallback(parsePastedTable(table(wide + wide), ''));

      expect(result.reason).toBe('cap-exceeded');
      expect(result.cap).toBe('cells');
    });

    it('reports the chars cap', () => {
      const chunk = 'a'.repeat(MAX_CELL_CHARS);
      const cells = `<td>${chunk}</td>`.repeat(11);
      const result = expectFallback(parsePastedTable(table(row(cells) + row(cells)), ''));

      expect(result.reason).toBe('cap-exceeded');
      expect(result.cap).toBe('chars');
    });

    it('reports the cell-chars cap', () => {
      const result = expectFallback(
        parsePastedTable(table(row(`<td>${'a'.repeat(MAX_CELL_CHARS + 1)}</td><td>b</td>`)), ''),
      );

      expect(result.reason).toBe('cap-exceeded');
      expect(result.cap).toBe('cell-chars');
    });
  });
});
