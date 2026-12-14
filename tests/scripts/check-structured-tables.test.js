const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  CHECKS,
  CONFORMANCE,
  EXPECTED_CAPS,
  assertNoTruncation,
  capValueErrors,
  goldenMismatchErrors,
  spansOf,
} = require('../../scripts/checks/check-structured-tables');

const ROOT = path.resolve(__dirname, '../..');

function conformanceCase() {
  return JSON.parse(fs.readFileSync(CONFORMANCE, 'utf8'));
}

describe('structured table guard', () => {
  test('the check script passes on this repository', () => {
    const result = spawnSync(
      process.execPath,
      [path.join(ROOT, 'scripts/checks/check-structured-tables.js')],
      { cwd: ROOT, encoding: 'utf8' },
    );

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout.match(/^PASS /gm)?.length).toBe(CHECKS.length);
    expect(result.stdout).toContain(`Structured table checks passed (${CHECKS.length} checks).`);
  });

  test('a raised or misaligned cap is a failure', () => {
    expect(capValueErrors(EXPECTED_CAPS, EXPECTED_CAPS.MAX_TABLE_CHARS)).toEqual([]);
    expect(
      capValueErrors(
        { ...EXPECTED_CAPS, MAX_TABLE_CELLS: EXPECTED_CAPS.MAX_TABLE_CELLS + 1 },
        EXPECTED_CAPS.MAX_TABLE_CHARS,
      ),
    ).not.toEqual([]);
    expect(
      capValueErrors(EXPECTED_CAPS, EXPECTED_CAPS.MAX_TABLE_CHARS - 1),
    ).not.toEqual([]);
  });

  test('a fallback that lost characters is a failure', () => {
    expect(() => assertNoTruncation({ status: 'skipped', text: 'a' }, 'a')).not.toThrow();
    expect(() => assertNoTruncation({ status: 'skipped', text: 'Muster' }, 'Muster GmbH')).toThrow(
      /never truncate/,
    );
    expect(() => assertNoTruncation({ status: 'complete', text: 'a' }, 'a')).toThrow(/expected skipped/);
  });

  test('cell spans never reach across a cell boundary', () => {
    const table = {
      cells: [
        { row: 0, col: 0, text: 'x PRJ-A' },
        { row: 0, col: 1, text: 'PRJ-B' },
      ],
    };

    expect(spansOf(table, [{ id: 'project-code', pattern: 'PRJ-[A-Z]' }])).toEqual([
      { row: 0, col: 0, rule: 'project-code', start: 2, end: 7 },
      { row: 0, col: 1, rule: 'project-code', start: 0, end: 5 },
    ]);
  });

  test('the conformance case documents cells, merged slots and spans', () => {
    const caseFile = conformanceCase();
    const { expected } = caseFile;

    expect(expected.cells).toHaveLength(expected.rows * expected.cols);
    expect(expected.status).toBe('complete');
    expect(expected.merges).toEqual([{ row: 2, col: 0, rowSpan: 2, colSpan: 1 }]);
    // Der überdeckte Verbund-Slot ist leer und trägt keinen zweiten Span.
    expect(expected.cells).toContainEqual({ row: 3, col: 0, text: '' });
    expect(expected.spans.some((span) => span.row === 3 && span.col === 0)).toBe(false);

    // Jeder Span liegt in seiner Zelle und wird von genau dieser Zelle getroffen.
    for (const span of expected.spans) {
      const cell = expected.cells.find((entry) => entry.row === span.row && entry.col === span.col);
      const rule = caseFile.rules.find((entry) => entry.id === span.rule);
      expect(cell.text.slice(span.start, span.end)).toMatch(new RegExp(`^(?:${rule.pattern})$`));
    }

    // Fließtext trifft, Zellmodus nicht: genau der Unterschied, den der Pack-Checker erzwingt.
    expect(new RegExp(caseFile.crossCellProbe.pattern).test(caseFile.plainText)).toBe(true);
    expect(expected.cells.some((cell) => new RegExp(caseFile.crossCellProbe.pattern).test(cell.text))).toBe(false);
  });

  test('a drifted golden is reported, an identical one is not', () => {
    const { expected } = conformanceCase();
    const drifted = expected.cells.map((cell, index) =>
      index === 4 ? { ...cell, text: 'nicht-mehr-max@example.com' } : cell,
    );

    expect(goldenMismatchErrors(expected, expected)).toEqual([]);
    expect(
      goldenMismatchErrors(expected, { ...expected, cells: drifted }),
    ).toEqual([expect.stringContaining('expected.cells')]);
    expect(
      goldenMismatchErrors(expected, {
        ...expected,
        spans: expected.spans.map((span, index) => (index === 0 ? { ...span, end: span.end + 1 } : span)),
      }),
    ).toEqual([expect.stringContaining('expected.spans')]);
  });
});
