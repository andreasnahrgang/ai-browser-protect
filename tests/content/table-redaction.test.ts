/**
 * @jest-environment jsdom
 */
import {
  parsePastedTable,
  parseTsvTable,
  type ParsedTable,
  type StructuredCellStatus,
} from '../../src/content/structured/table-parser';
import {
  renderTableMarkdown,
  renderTableTsv,
} from '../../src/content/structured/table-redaction';
import { EntityMap } from '../../src/shared/entity-map';

function table(rowsHtml: string): string {
  return `<table><tbody>${rowsHtml}</tbody></table>`;
}

function row(cellsHtml: string): string {
  return `<tr>${cellsHtml}</tr>`;
}

function parse(html: string): ParsedTable {
  const result = parsePastedTable(html, '');
  if (result.kind !== 'table') throw new Error(`expected table, got ${result.reason}`);
  return result;
}

function parseTsv(tsv: string): ParsedTable {
  const result = parseTsvTable(tsv);
  if (result.kind !== 'table') throw new Error(`expected table, got ${result.reason}`);
  return result;
}

function matrix(parsed: ParsedTable): Array<[number, number, string]> {
  return parsed.cells.map((cell) => [cell.row, cell.col, cell.text]);
}

/** Same table, but with the scan statuses the WASM cell scan would return. */
function withStatus(
  parsed: ParsedTable,
  statuses: Array<[number, number, StructuredCellStatus]>,
): ParsedTable {
  const byAddress = new Map(statuses.map(([row, col, status]) => [`${row}:${col}`, status]));
  return {
    ...parsed,
    cells: parsed.cells.map((cell) => ({
      ...cell,
      status: byAddress.get(`${cell.row}:${cell.col}`) ?? cell.status,
    })),
  };
}

describe('renderTableTsv', () => {
  it('quotes TAB, LF and quotes RFC-4180-style', () => {
    const parsed = parse(
      table(
        row('<td>sagt &quot;Hallo&quot;</td><td>Mit&#9;Tab</td>') +
          row('<td>Zeile1&#10;Zeile2</td><td>Ende</td>'),
      ),
    );

    expect(renderTableTsv(parsed)).toBe(
      '"sagt ""Hallo"""\t"Mit\tTab"\n"Zeile1\nZeile2"\tEnde',
    );
  });

  it('keeps empty cells empty and does not quote plain text', () => {
    const parsed = parse(
      table(row('<td>Müller</td><td></td>') + row('<td>Straße</td><td></td>')),
    );

    expect(renderTableTsv(parsed)).toBe('Müller\t\nStraße\t');
  });

  it('writes a merged cell only at its anchor and keeps covered slots empty', () => {
    const parsed = parse(
      table(
        row('<td rowspan="2" colspan="2">Anker</td><td>B-Zelle</td>') +
          row('<td>C-Zelle</td>'),
      ),
    );

    const tsv = renderTableTsv(parsed, [{ row: 0, col: 0, placeholder: '[PERSON_1]' }]);

    expect(tsv).toBe('[PERSON_1]\t\tB-Zelle\n\t\tC-Zelle');
    expect(tsv).not.toContain('Anker');
    expect(matrix(parseTsv(tsv))).toEqual([
      [0, 0, '[PERSON_1]'],
      [0, 1, ''],
      [0, 2, 'B-Zelle'],
      [1, 0, ''],
      [1, 1, ''],
      [1, 2, 'C-Zelle'],
    ]);
  });

  it('rejects a redaction on a covered merged slot', () => {
    const parsed = parse(
      table(
        row('<td rowspan="2" colspan="2">Anker</td><td>B-Zelle</td>') +
          row('<td>C-Zelle</td>'),
      ),
    );

    expect(() =>
      renderTableTsv(parsed, [{ row: 0, col: 1, placeholder: '[PERSON_1]' }]),
    ).toThrow('überdeckten Verbund-Slot');
    expect(() =>
      renderTableTsv(parsed, [{ row: 1, col: 1, placeholder: '[PERSON_1]' }]),
    ).toThrow('überdeckten Verbund-Slot');
  });
});

describe('redaction decisions', () => {
  const parsed = parse(
    table(row('<td>Müller</td><td>42</td>') + row('<td>Straße</td><td></td>')),
  );

  it('accepts the placeholder format the anonymizer produces', () => {
    const map = new EntityMap();
    const placeholder = map.add({
      start: 0,
      end: 6,
      entity_type: 'PERSON',
      score: 0.9,
      text: 'Müller',
      source: 'regex',
    });

    expect(placeholder).toBe('[PERSON_1]');
    const tsv = renderTableTsv(parsed, [{ row: 0, col: 0, placeholder }]);

    expect(tsv).toBe('[PERSON_1]\t42\nStraße\t');
    expect(tsv).not.toContain('Müller');
    // Only the deliberately kept cells carry their original values.
    expect(tsv).toContain('Straße');
    expect(tsv).toContain('42');
  });

  it('rejects replacements that are not canonical placeholders', () => {
    expect(() =>
      renderTableTsv(parsed, [{ row: 0, col: 0, placeholder: 'Müller' }]),
    ).toThrow('Platzhalter');
    expect(() =>
      renderTableMarkdown(parsed, [{ row: 0, col: 0, placeholder: 'mueller@example.test' }]),
    ).toThrow('Platzhalter');
  });

  it('rejects out-of-range and duplicate decisions', () => {
    expect(() =>
      renderTableTsv(parsed, [{ row: 9, col: 0, placeholder: '[PERSON_1]' }]),
    ).toThrow('außerhalb der Tabelle');
    expect(() =>
      renderTableTsv(parsed, [
        { row: 0, col: 0, placeholder: '[PERSON_1]' },
        { row: 0, col: 0, placeholder: '[PERSON_2]' },
      ]),
    ).toThrow('Doppelte Zell-Redaktion');
  });

  it('is deterministic for identical input', () => {
    const replacements = [{ row: 1, col: 0, placeholder: '[LOCATION_1]' }];

    expect(renderTableTsv(parsed, replacements)).toBe(renderTableTsv(parsed, replacements));
    expect(renderTableMarkdown(parsed, replacements)).toBe(
      renderTableMarkdown(parsed, replacements),
    );
  });
});

describe('renderTableMarkdown', () => {
  it('renders a header, separator and escaped single-line cells', () => {
    const parsed = parse(
      table(row('<td>A|B&#10;Cd</td><td>Xyz</td>') + row('<td>-</td><td>😀</td>')),
    );

    const markdown = renderTableMarkdown(parsed, [
      { row: 0, col: 1, placeholder: '[PERSON_1]' },
    ]);

    expect(markdown).toBe('| A\\|B Cd | [PERSON_1] |\n| --- | --- |\n| - | 😀 |');
    expect(markdown).not.toContain('<br>');
  });
});

describe('unvollständig geprüfte Zellen (ADR 0012 §7)', () => {
  const parsed = parse(
    table(row('<td>Müller</td><td>42</td>') + row('<td>Straße</td><td>Ende</td>')),
  );

  it('markiert partial und skipped als TSV-Kommentarzeilen, ohne Zellinhalte zu verändern', () => {
    const marked = withStatus(parsed, [
      [0, 1, 'partial'],
      [1, 0, 'skipped'],
    ]);

    expect(renderTableTsv(marked)).toBe(
      '# partial: r1c2\n# skipped: r2c1\nMüller\t42\nStraße\tEnde',
    );
    // Die Matrix bleibt unangetastet: nichts wird an eine Zelle angehängt.
    expect(renderTableTsv(marked).split('\n').slice(2)).toEqual(
      renderTableTsv(parsed).split('\n'),
    );
  });

  it('lässt eine vollständig gescannte Tabelle ohne Marker', () => {
    expect(renderTableTsv(parsed)).toBe('Müller\t42\nStraße\tEnde');
    expect(renderTableTsv(parsed)).not.toContain('#');
    expect(renderTableMarkdown(parsed)).not.toContain('>');
  });

  it('behält den Marker, wenn die Zelle redigiert wird', () => {
    const marked = withStatus(parsed, [[0, 0, 'partial']]);
    const tsv = renderTableTsv(marked, [{ row: 0, col: 0, placeholder: '[PERSON_1]' }]);

    expect(tsv).toBe('# partial: r1c1\n[PERSON_1]\t42\nStraße\tEnde');
  });

  it('markiert partial und skipped im Markdown als Blockquote, nie als HTML', () => {
    const marked = withStatus(parsed, [
      [0, 0, 'partial'],
      [1, 1, 'skipped'],
    ]);

    expect(renderTableMarkdown(marked)).toBe(
      '> partial: r1c1\n> skipped: r2c2\n\n| Müller | 42 |\n| --- | --- |\n| Straße | Ende |',
    );
    expect(renderTableMarkdown(marked)).not.toContain('<!--');
    expect(renderTableMarkdown(marked)).not.toContain('<br>');
  });

  it('nutzt einbasierte Koordinaten, Zeile zuerst', () => {
    const single = withStatus(parsed, [[1, 0, 'skipped']]);

    expect(renderTableTsv(single).split('\n')[0]).toBe('# skipped: r2c1');
    expect(renderTableMarkdown(single).split('\n')[0]).toBe('> skipped: r2c1');
  });

  it('markiert unvollständige Zellen auch in einer Verbund-Tabelle', () => {
    const merged = parse(
      table(
        row('<td rowspan="2" colspan="2">Anker</td><td>B-Zelle</td>') +
          row('<td>C-Zelle</td>'),
      ),
    );
    const marked = withStatus(merged, [[0, 0, 'partial']]);

    expect(renderTableTsv(marked).split('\n')[0]).toBe('# partial: r1c1');
    expect(renderTableTsv(marked)).toContain('Anker\t\tB-Zelle');
  });
});

describe('TSV round-trip (release blocker, ADR 0012 §8)', () => {
  it('restores the same cell matrix after tab/newline/quote cells', () => {
    const parsed = parse(
      table(
        row('<td>sagt &quot;Hallo&quot;</td><td>Mit&#9;Tab</td>') +
          row('<td>Zeile1&#10;Zeile2</td><td>Ende</td>'),
      ),
    );

    const roundTripped = parseTsv(renderTableTsv(parsed));

    expect(roundTripped.rows).toBe(parsed.rows);
    expect(roundTripped.cols).toBe(parsed.cols);
    expect(matrix(roundTripped)).toEqual(matrix(parsed));
  });

  it('restores umlauts, emoji and CJK unchanged', () => {
    const parsed = parse(
      table(row('<td>Grüße aus Köln</td><td>Straße 1</td>') + row('<td>😀 emoji</td><td>東京</td>')),
    );

    expect(matrix(parseTsv(renderTableTsv(parsed)))).toEqual(matrix(parsed));
  });

  it('accepts CRLF and a trailing line break', () => {
    const roundTripped = parseTsv('"a\tbb"\t"c\ndd"\r\nE\tF\r\n');

    expect(roundTripped.rows).toBe(2);
    expect(roundTripped.cols).toBe(2);
    expect(matrix(roundTripped)).toEqual([
      [0, 0, 'a\tbb'],
      [0, 1, 'c\ndd'],
      [1, 0, 'E'],
      [1, 1, 'F'],
    ]);
  });

  it('falls back instead of truncating undersized TSV', () => {
    const result = parseTsvTable('Einzelwert');

    expect(result.kind).toBe('fallback');
    if (result.kind === 'fallback') {
      expect(result.reason).toBe('too-small');
      expect(result.text).toBe('Einzelwert');
    }
  });
});

describe('annotated TSV round trip', () => {
  it('reparses annotated TSV by dropping partial and skipped review markers', () => {
    const parsed = parse(
      table(row('<td>alpha</td><td>beta</td>') + row('<td>gamma</td><td>delta</td>')),
    );
    const marked = withStatus(parsed, [
      [0, 0, 'partial'],
      [1, 1, 'skipped'],
    ]);
    const annotated = renderTableTsv(marked);
    expect(annotated).toContain('# partial: r1c1');
    expect(annotated).toContain('# skipped: r2c2');

    const stripped = renderTableTsv(marked, [], { annotate: false });
    const reparsed = parseTsvTable(annotated);
    expect(reparsed).toEqual(parseTsvTable(stripped));
    expect(reparsed.kind).toBe('table');
    if (reparsed.kind === 'table') {
      expect(matrix(reparsed)).toEqual(matrix(marked));
    }
  });
});
