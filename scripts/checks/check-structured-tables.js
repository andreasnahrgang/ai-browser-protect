#!/usr/bin/env node
'use strict';

/**
 * Structured table guard (ADR 0012 §5/§7/§8).
 *
 * Runs the core invariants of `table-parser.ts` and `table-redaction.ts` as
 * executable checks:
 *  - caps sit in the parser at the ADR values and a breach never truncates,
 *  - every cell carries a scan status and a fallback is never "complete",
 *  - rendered TSV reparses to the same cell matrix (round-trip identity),
 *  - the conformance table-paste case still yields its documented
 *    cell/merge/span output.
 *
 * The parser modules are TypeScript, so this gate strips types on require
 * instead of adding a second copy of the cell semantics. It is a check, not a
 * product dependency: nothing outside this script loads the hook.
 *
 * Run: node scripts/checks/check-structured-tables.js
 */

const fs = require('fs');
const path = require('path');
const Module = require('module');

const ROOT = path.resolve(__dirname, '../..');
const PARSER = path.join(ROOT, 'src/content/structured/table-parser.ts');
const REDACTION = path.join(ROOT, 'src/content/structured/table-redaction.ts');
const CONSTANTS = path.join(ROOT, 'src/shared/constants.ts');
const CONFORMANCE = path.join(ROOT, 'conformance/structured-paste-corpus.json');

/** ADR 0012 §5. Raising a cap needs an ADR update; this gate fails on drift. */
const EXPECTED_CAPS = Object.freeze({
  MAX_TABLE_CHARS: 200_000,
  MAX_TABLE_ROWS: 2_000,
  MAX_TABLE_CELLS: 20_000,
  MAX_CELL_CHARS: 10_000,
});

/** ADR 0012 §7: the cell-mode wire contract carries exactly these states. */
const TABLE_STATUSES = Object.freeze(['complete', 'partial', 'skipped']);

let cached = null;

function loadStructured() {
  if (cached !== null) return cached;
  if (Module._extensions['.ts'] !== tsLoader) Module._extensions['.ts'] = tsLoader;
  if (typeof globalThis.DOMParser !== 'function') {
    const { JSDOM } = require('jsdom');
    globalThis.DOMParser = new JSDOM('').window.DOMParser;
  }
  cached = {
    parser: require(PARSER),
    redaction: require(REDACTION),
    constants: require(CONSTANTS),
  };
  return cached;
}

function tsLoader(module, filename) {
  const ts = require('typescript');
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  module._compile(outputText, filename);
}

function capValueErrors(caps, detectionCap) {
  const errors = [];
  for (const [name, expected] of Object.entries(EXPECTED_CAPS)) {
    if (caps[name] !== expected) errors.push(`${name} is ${caps[name]}, expected ${expected}`);
  }
  if (caps.MAX_TABLE_CHARS > detectionCap) {
    errors.push(
      `MAX_TABLE_CHARS (${caps.MAX_TABLE_CHARS}) exceeds MAX_DETECTION_TEXT_LENGTH (${detectionCap})`,
    );
  }
  return errors;
}

/** A cap breach may only fall back; it must hand the untouched text through. */
function assertNoTruncation(fallback, plainText) {
  if (fallback.status !== 'skipped') {
    throw new Error(`fallback status is ${fallback.status}, expected skipped`);
  }
  if (fallback.text !== plainText) {
    throw new Error(
      `fallback kept ${fallback.text.length} of ${plainText.length} characters; a cap must never truncate`,
    );
  }
}

function shortTable(html) {
  return { html, plainText: 'plain text that must survive the fallback' };
}

/** One case per cap, each just above the limit and cheap to parse. */
function capCases() {
  const overCell = 'x'.repeat(EXPECTED_CAPS.MAX_CELL_CHARS + 1);
  const wideRow = `<tr>${Array.from({ length: 7 }, () => `<td>${'x'.repeat(EXPECTED_CAPS.MAX_CELL_CHARS)}</td>`).join('')}</tr>`;
  const fullRows = '<tr><td>a</td><td>b</td></tr>'.repeat(EXPECTED_CAPS.MAX_TABLE_ROWS + 1);
  return [
    { cap: 'cell-chars', ...shortTable(`<table><tr><td>${overCell}</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>`) },
    { cap: 'chars', ...shortTable(`<table>${wideRow + wideRow + wideRow}</table>`) },
    { cap: 'cells', ...shortTable('<table><tr><td colspan="20001">a</td></tr><tr><td>b</td><td>c</td></tr></table>') },
    { cap: 'rows', ...shortTable(`<table>${fullRows}</table>`) },
  ];
}

function matrixOf(table) {
  return table.cells.map((cell) => [cell.row, cell.col, cell.text]);
}

/** Cell-scoped spans: a rule runs per cell, offsets stay inside the cell. */
function spansOf(table, rules) {
  const spans = [];
  for (const cell of table.cells) {
    for (const rule of rules) {
      const regex = new RegExp(rule.pattern, 'g');
      let match;
      while ((match = regex.exec(cell.text)) !== null) {
        spans.push({ row: cell.row, col: cell.col, rule: rule.id, start: match.index, end: match.index + match[0].length });
        if (match[0] === '') break;
      }
    }
  }
  return spans.sort(
    (left, right) =>
      left.row - right.row || left.col - right.col || left.start - right.start || left.rule.localeCompare(right.rule),
  );
}

function goldenMismatchErrors(expected, actual) {
  const errors = [];
  for (const field of ['kind', 'rows', 'cols', 'status', 'totalChars', 'tsv']) {
    if (JSON.stringify(expected[field]) !== JSON.stringify(actual[field])) {
      errors.push(`expected.${field} is ${JSON.stringify(expected[field])}, parser returned ${JSON.stringify(actual[field])}`);
    }
  }
  const pairs = [
    ['merges', expected.merges, actual.merges, (merge) => [merge.row, merge.col, merge.rowSpan, merge.colSpan]],
    ['cells', expected.cells, actual.cells, (cell) => [cell.row, cell.col, cell.text]],
    ['spans', expected.spans, actual.spans, (span) => [span.row, span.col, span.rule, span.start, span.end]],
  ];
  for (const [field, want, got, shape] of pairs) {
    if (JSON.stringify((want ?? []).map(shape)) !== JSON.stringify((got ?? []).map(shape))) {
      errors.push(`expected.${field} differs from the parser output`);
    }
  }
  return errors;
}

function checkCaps() {
  const { parser, constants } = loadStructured();
  const errors = capValueErrors(parser, constants.MAX_DETECTION_TEXT_LENGTH);
  if (errors.length > 0) throw new Error(errors[0]);
  return Object.entries(EXPECTED_CAPS)
    .map(([name, value]) => `${name}=${value}`)
    .join(', ');
}

function checkNoTruncation() {
  const { parser } = loadStructured();
  const cases = capCases();
  for (const { cap, html, plainText } of cases) {
    const result = parser.parsePastedTable(html, plainText);
    if (result.kind !== 'fallback' || result.reason !== 'cap-exceeded' || result.cap !== cap) {
      throw new Error(`${cap}: expected fallback cap-exceeded/${cap}, got ${result.kind}:${result.reason}/${result.cap}`);
    }
    assertNoTruncation(result, plainText);
  }
  return cases.map(({ cap }) => cap).join(', ');
}

function checkCellStatus() {
  const { parser } = loadStructured();
  const table = parser.parsePastedTable(
    '<table><tr><td>alpha</td><td>beta</td></tr><tr><td>gamma</td><td>delta</td></tr></table>',
    'alpha\tbeta\ngamma\tdelta',
  );
  if (table.kind !== 'table') throw new Error(`expected a table, got ${table.reason}`);
  if (table.status !== 'complete') throw new Error(`table status is ${table.status}`);
  for (const cell of table.cells) {
    if (!TABLE_STATUSES.includes(cell.status)) {
      throw new Error(`cell ${cell.row}/${cell.col} has status ${cell.status}`);
    }
    if (cell.status !== 'complete') throw new Error(`parsed cell ${cell.row}/${cell.col} is ${cell.status}`);
  }

  const tooSmall = parser.parsePastedTable('<table><tr><td>a</td></tr></table>', 'a');
  if (tooSmall.kind !== 'fallback' || tooSmall.status !== 'skipped') {
    throw new Error('a table that is not scanned must be skipped, never complete');
  }

  // The union is the wire contract with the WASM cell scan; losing `partial`
  // would make an incomplete scan indistinguishable from a clean one.
  const source = fs.readFileSync(PARSER, 'utf8');
  if (!/'complete'\s*\|\s*'partial'\s*\|\s*'skipped'/.test(source)) {
    throw new Error('StructuredCellStatus no longer declares complete|partial|skipped');
  }
  return `${TABLE_STATUSES.join('/')}; fallback=skipped`;
}

function checkRoundTrip() {
  const { parser, redaction } = loadStructured();
  const html = [
    '<table><tr>',
    '<td>a&#9;b</td><td>sagt &quot;Hallo&quot;</td><td>Zeile1&#10;Zeile2</td>',
    '</tr><tr><td></td><td>Müller</td><td>x</td></tr></table>',
  ].join('');
  const parsed = parser.parsePastedTable(html, 'a\tb\tsagt "Hallo"\tZeile1\nZeile2\n\tMüller\tx');
  if (parsed.kind !== 'table') throw new Error(`expected a table, got ${parsed.reason}`);

  const tsv = redaction.renderTableTsv(parsed);
  const reparsed = parser.parseTsvTable(tsv);
  if (reparsed.kind !== 'table') throw new Error(`rendered TSV does not reparse: ${reparsed.reason}`);
  if (JSON.stringify(matrixOf(reparsed)) !== JSON.stringify(matrixOf(parsed))) {
    throw new Error(`TSV round trip changed the matrix: ${JSON.stringify(tsv)}`);
  }

  const redacted = redaction.renderTableTsv(parsed, [{ row: 1, col: 1, placeholder: '[PERSON_1]' }]);
  if (redacted.includes('Müller')) throw new Error('redacted TSV still contains the original cell text');
  const afterRedaction = parser.parseTsvTable(redacted);
  const replaced = afterRedaction.kind === 'table' ? afterRedaction.cells[1 * afterRedaction.cols + 1].text : null;
  if (replaced !== '[PERSON_1]') throw new Error(`redacted cell reparsed as ${JSON.stringify(replaced)}`);

  const mergedHtml = '<table><tr><td rowspan="2" colspan="2">Anker</td><td>B-Zelle</td></tr><tr><td>C-Zelle</td></tr></table>';
  const merged = parser.parsePastedTable(mergedHtml, '');
  if (merged.kind !== 'table' || merged.merges.length !== 1) throw new Error('merged fixture did not parse');
  const mergedReparsed = parser.parseTsvTable(redaction.renderTableTsv(merged));
  if (mergedReparsed.kind !== 'table') throw new Error(`merged TSV does not reparse: ${mergedReparsed.reason}`);
  if (JSON.stringify(matrixOf(mergedReparsed)) !== JSON.stringify(matrixOf(merged))) {
    throw new Error('merged table round trip changed the matrix');
  }
  if (mergedReparsed.merges.length !== 0) {
    throw new Error('merges must not survive TSV; only the anchor value does (ADR 0012 §5)');
  }

  // A5: annotated TSV with partial/skipped review markers must round-trip too.
  const marked = {
    ...parsed,
    cells: parsed.cells.map((cell, index) => {
      if (index === 0) return { ...cell, status: 'partial' };
      if (index === parsed.cells.length - 1) return { ...cell, status: 'skipped' };
      return cell;
    }),
  };
  const annotated = redaction.renderTableTsv(marked);
  if (!annotated.startsWith('# partial: r1c1\n') || !annotated.includes('# skipped: r2c3\n')) {
    throw new Error('annotated TSV is missing partial/skipped review markers');
  }
  const annotatedReparsed = parser.parseTsvTable(annotated);
  if (annotatedReparsed.kind !== 'table') {
    throw new Error(`annotated TSV does not reparse: ${annotatedReparsed.reason}`);
  }
  if (JSON.stringify(matrixOf(annotatedReparsed)) !== JSON.stringify(matrixOf(parsed))) {
    throw new Error('annotated TSV round trip changed the matrix');
  }
  return 'HTML → TSV → cells, redaction, merged and partial/skipped-marker tables unchanged';
}

function checkConformance() {
  const { parser, redaction } = loadStructured();
  const caseFile = JSON.parse(fs.readFileSync(CONFORMANCE, 'utf8'));
  const table = parser.parsePastedTable(caseFile.html, caseFile.plainText);
  if (table.kind !== 'table') throw new Error(`conformance case fell back: ${table.reason}`);

  const actual = {
    kind: table.kind,
    rows: table.rows,
    cols: table.cols,
    status: table.status,
    totalChars: table.totalChars,
    merges: table.merges,
    cells: table.cells,
    tsv: redaction.renderTableTsv(table),
    spans: spansOf(table, caseFile.rules),
  };
  const errors = goldenMismatchErrors(caseFile.expected, actual);

  const probe = caseFile.crossCellProbe;
  if (probe) {
    const inPlainText = new RegExp(probe.pattern).test(caseFile.plainText);
    const inCell = table.cells.some((cell) => new RegExp(probe.pattern).test(cell.text));
    if (inPlainText !== probe.matchesPlainText) {
      errors.push(`crossCellProbe ${probe.pattern}: plainText match is ${inPlainText}`);
    }
    if (inCell !== probe.matchesAnyCell) {
      errors.push(`crossCellProbe ${probe.pattern}: cell match is ${inCell}`);
    }
  }
  if (errors.length > 0) throw new Error(errors[0]);
  return `${caseFile.id}: ${actual.rows}×${actual.cols}, ${actual.spans.length} span(s)`;
}

const CHECKS = Object.freeze([
  { name: 'caps match ADR 0012 §5 and the pre-WASM cap', run: checkCaps },
  { name: 'a cap breach falls back with the full text (no truncation)', run: checkNoTruncation },
  { name: 'each cell carries a scan status, a fallback is never clean', run: checkCellStatus },
  { name: 'TSV output reparses to the same cell matrix', run: checkRoundTrip },
  { name: 'conformance table-paste case matches cell/merge/span output', run: checkConformance },
]);

function runChecks(checks = CHECKS) {
  const passed = [];
  const failures = [];
  for (const { name, run } of checks) {
    try {
      passed.push({ name, detail: run() });
    } catch (error) {
      failures.push({ name, message: error.message });
    }
  }
  return { passed, failures };
}

function main() {
  const { passed, failures } = runChecks();
  for (const { name, detail } of passed) {
    process.stdout.write(`PASS ${name}${detail ? ` — ${detail}` : ''}\n`);
  }
  for (const { name, message } of failures) {
    process.stderr.write(`FAIL ${name} — ${message}\n`);
  }
  if (failures.length > 0) {
    process.stderr.write(
      `\nStructured table check stopped after ${passed.length}/${passed.length + failures.length} checks.\n`,
    );
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`\nStructured table checks passed (${passed.length} checks).\n`);
}

if (require.main === module) main();

module.exports = {
  CHECKS,
  CONFORMANCE,
  EXPECTED_CAPS,
  TABLE_STATUSES,
  assertNoTruncation,
  capValueErrors,
  goldenMismatchErrors,
  runChecks,
  spansOf,
};
