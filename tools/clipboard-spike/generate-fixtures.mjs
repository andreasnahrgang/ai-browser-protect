#!/usr/bin/env node
// Generates the synthetic A1 clipboard fixtures (docs/plans/s1-a1-clipboard-spike.md §3).
// No dependencies, deterministic output. All cell contents are invented; never paste real data.
//
// Run: node tools/clipboard-spike/generate-fixtures.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), 'fixtures');
const CREATED = '2026-12-28';
const REFRESH_BY = '2027-06-28';
const WARNING = 'synthetic — never paste real data';

function htmlHeader(source) {
  return `<!-- fixture: synthetic | source: ${source} | structure: reconstructed | created: ${CREATED} | refresh-by: ${REFRESH_BY} | ${WARNING} -->`;
}

function plainHeader(source) {
  return `# fixture: synthetic | source: ${source} | structure: reconstructed | created: ${CREATED} | refresh-by: ${REFRESH_BY} | ${WARNING}`;
}

function expectedTable(matrix, merges = []) {
  const rows = matrix.length;
  const cols = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  return {
    kind: 'table',
    rows,
    cols,
    matrix,
    merges,
    nonEmptyCells: matrix.flat().filter((text) => text.trim() !== '').length,
  };
}

const tds = (body) => body.replace(/<td(?=[ >])/g, '<td class="xl65"');

function wrapExcel(body) {
  return [
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">',
    '<head>',
    '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">',
    '<style><!--\ntable { mso-displayed-decimal-separator: ","; }\ntd { mso-number-format: General; font-family: Calibri, sans-serif; }\n--></style>',
    '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Tabelle1</x:Name><x:WorksheetOptions/></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->',
    '</head>',
    '<body link="#0563C1" vlink="#954F72">',
    '<!--StartFragment-->',
    tds(body).replace('<table', '<table border=0 cellpadding=0 cellspacing=0 class=xl65 width=192'),
    '<!--EndFragment-->',
    '</body>',
    '</html>',
  ].join('\n');
}

function wrapLibreOffice(body) {
  return [
    '<html>',
    '<head>',
    '<meta http-equiv="content-type" content="text/html; charset=utf-8"/>',
    '<meta name="generator" content="LibreOffice 24.8.4.2 (MacOSX)"/>',
    '<style type="text/css">\ntable { border-collapse: collapse; }\ntd { font-family: Liberation Sans; }\n</style>',
    '</head>',
    '<body>',
    body.replace('<table', '<table cellspacing="0" border="1" cellpadding="4"'),
    '</body>',
    '</html>',
  ].join('\n');
}

function wrapGoogleSheets(body) {
  return [
    '<html>',
    '<head><meta charset="utf-8"></head>',
    '<body>',
    '<google-sheets-html-origin>',
    '<style type="text/css"><!--\ntd { padding: 2px 3px; }\n--></style>',
    body.replace('<table', '<table style="border-collapse:collapse;width:300px" cellspacing="0" cellpadding="0"'),
    '</google-sheets-html-origin>',
    '</body>',
    '</html>',
  ].join('\n');
}

function wrapNumbers(body) {
  return [
    '<html>',
    '<head>',
    '<meta charset="utf-8">',
    '<title>Zahlentabelle</title>',
    '<style>table { border-collapse: collapse; } td { vertical-align: top; }</style>',
    '</head>',
    '<body>',
    body.replace('<table', '<table cellspacing="0" cellpadding="0" style="border-collapse:collapse"'),
    '</body>',
    '</html>',
  ].join('\n');
}

function wrapPlain(body) {
  return ['<html>', '<head><meta charset="utf-8"></head>', '<body>', body, '</body>', '</html>'].join('\n');
}

const SOURCES = [
  { key: 'excel', label: 'Excel', wrap: wrapExcel },
  { key: 'libreoffice-calc', label: 'LibreOffice Calc', wrap: wrapLibreOffice },
  { key: 'google-sheets', label: 'Google Sheets', wrap: wrapGoogleSheets },
  { key: 'apple-numbers', label: 'Apple Numbers', wrap: wrapNumbers },
];

const SIMPLE_3X3 = {
  html: [
    '<table>',
    '<tr><td>Muster GmbH</td><td>42</td><td>Alpha</td></tr>',
    '<tr><td>Beta</td><td></td><td>Gamma</td></tr>',
    '<tr><td>Delta</td><td>17</td><td>Epsilon</td></tr>',
    '</table>',
  ].join('\n'),
  plain: 'Muster GmbH\t42\tAlpha\nBeta\t\tGamma\nDelta\t17\tEpsilon',
  expected: expectedTable([
    ['Muster GmbH', '42', 'Alpha'],
    ['Beta', '', 'Gamma'],
    ['Delta', '17', 'Epsilon'],
  ]),
};

const MERGED = {
  html: [
    '<table>',
    '<tr><td rowspan="2">Nord</td><td colspan="2">Summe</td></tr>',
    '<tr><td>10</td><td>20</td></tr>',
    '<tr><td rowspan="2" colspan="2">Block</td><td>Ende</td></tr>',
    '<tr><td>Zusatz</td></tr>',
    '</table>',
  ].join('\n'),
  plain: 'Nord\tSumme\t\n\t10\t20\nBlock\t\tEnde\n\t\tZusatz',
  expected: expectedTable(
    [
      ['Nord', 'Summe', ''],
      ['', '10', '20'],
      ['Block', '', 'Ende'],
      ['', '', 'Zusatz'],
    ],
    [
      { row: 0, col: 0, rowSpan: 2, colSpan: 1 },
      { row: 0, col: 1, rowSpan: 1, colSpan: 2 },
      { row: 2, col: 0, rowSpan: 2, colSpan: 2 },
    ],
  ),
};

const MULTILINE_QUOTE = {
  html: [
    '<table>',
    '<tr><td>Zeile 1<br>Zeile 2</td><td>Mit&#9;Tab und &quot;Zitat&quot;</td></tr>',
    '<tr><td>&lt;tag&gt;&amp;&nbsp;Wert</td><td>Ende</td></tr>',
    '</table>',
  ].join('\n'),
  plain: '"Zeile 1\nZeile 2"\t"Mit\tTab und ""Zitat"""\n"<tag>& Wert"\tEnde',
  expected: expectedTable([
    ['Zeile 1\nZeile 2', 'Mit\tTab und "Zitat"'],
    ['<tag>& Wert', 'Ende'],
  ]),
};

const UNICODE_LOCALE = {
  html: [
    '<table>',
    '<tr><td>Grüße aus Köln</td><td>12,50 €</td></tr>',
    '<tr><td>東京</td><td>😀 emoji</td></tr>',
    '<tr><td>2026-12-28</td><td>Straße 1</td></tr>',
    '</table>',
  ].join('\n'),
  plain: 'Grüße aus Köln\t12,50 €\n東京\t😀 emoji\n2026-12-28\tStraße 1',
  expected: expectedTable([
    ['Grüße aus Köln', '12,50 €'],
    ['東京', '😀 emoji'],
    ['2026-12-28', 'Straße 1'],
  ]),
};

const SINGLE_CELL = {
  html: '<table><tr><td>Nur ein Wert</td></tr></table>',
  plain: 'Nur ein Wert',
  expected: { kind: 'no-table' },
};

const NESTED = {
  html: [
    '<table>',
    '<tr><td>Außen A</td><td>Außen B</td></tr>',
    '<tr><td>Außen C</td><td><table><tr><td>Innen 1</td><td>Innen 2</td></tr><tr><td>Innen 3</td><td>Innen 4</td></tr></table></td></tr>',
    '</table>',
  ].join('\n'),
  plain: 'Außen A\tAußen B\nAußen C\t"Innen 1\tInnen 2\nInnen 3\tInnen 4"',
  expected: expectedTable([
    ['Außen A', 'Außen B'],
    ['Außen C', 'Innen 1\tInnen 2\nInnen 3\tInnen 4'],
  ]),
};

const SOURCE_CASES = [
  ['simple-3x3', SIMPLE_3X3],
  ['merged', MERGED],
  ['multiline-quote', MULTILINE_QUOTE],
  ['unicode-locale', UNICODE_LOCALE],
  ['single-cell', SINGLE_CELL],
  ['nested', NESTED],
];

function capHtml(inner) {
  return `<table>${inner}</table>`;
}

const capRows = Array.from({ length: 2001 }, (_, index) => `<tr><td>r${index}</td><td>x</td></tr>`).join('');
const capCharsRow = `<tr>${Array.from({ length: 11 }, () => `<td>${'x'.repeat(10000)}</td>`).join('')}</tr>`;

const EDGE_CASES = [
  {
    name: 'one-row',
    html: '<table><tr><td>Eins</td><td>Zwei</td><td>Drei</td></tr></table>',
    plain: 'Eins\tZwei\tDrei',
    expected: { kind: 'no-table' },
  },
  {
    name: 'malformed',
    html: '<td>ohne tr</td><table><tr><td>alpha<td>beta<tr><td>gamma<td>delta</table>',
    plain: 'alpha\tbeta\ngamma\tdelta',
    expected: expectedTable([
      ['alpha', 'beta'],
      ['gamma', 'delta'],
    ]),
  },
  {
    name: 'xss',
    html: [
      '<table>',
      '<tr><td><script>alert("x")</script>Alpha</td><td><img src="x" onerror="alert(\'y\')">Beta</td></tr>',
      '<tr><td><style>body { display: none; }</style>Gamma</td><td>Delta &amp; &lt;b&gt;</td></tr>',
      '</table>',
    ].join('\n'),
    plain: 'Alpha\tBeta\nGamma\tDelta & <b>',
    expected: expectedTable([
      ['Alpha', 'Beta'],
      ['Gamma', 'Delta & <b>'],
    ]),
  },
  {
    name: 'hidden',
    html: '<table><tr><td><span style="display:none">Versteckt</span> Sichtbar</td><td>Offen</td></tr><tr><td>Zwei</td><td>Drei</td></tr></table>',
    plain: 'Versteckt Sichtbar\tOffen\nZwei\tDrei',
    expected: expectedTable([
      ['Versteckt Sichtbar', 'Offen'],
      ['Zwei', 'Drei'],
    ]),
  },
  {
    name: 'many-tables',
    html: [
      '<table><tr><td>Eins</td><td>Zwei</td></tr><tr><td>Drei</td><td>Vier</td></tr></table>',
      '<table><tr><td>Fünf</td><td>Sechs</td></tr><tr><td>Sieben</td><td>Acht</td></tr></table>',
    ].join('\n'),
    plain: 'Eins\tZwei\nDrei\tVier\nFünf\tSechs\nSieben\tAcht',
    expected: { kind: 'no-table' },
  },
  {
    name: 'cap-rows',
    html: capHtml(capRows),
    plain: 'cap rows synthetic plain fallback',
    expected: { kind: 'cap-exceeded', reason: 'rows' },
  },
  {
    name: 'cap-cells',
    html: '<table><tr><td colspan="20001">x</td></tr><tr><td>b</td><td>c</td></tr></table>',
    plain: 'cap cells synthetic plain fallback',
    expected: { kind: 'cap-exceeded', reason: 'cells' },
  },
  {
    name: 'cap-chars',
    html: capHtml(capCharsRow + capCharsRow),
    plain: 'cap chars synthetic plain fallback',
    expected: { kind: 'cap-exceeded', reason: 'chars' },
  },
  {
    name: 'cap-cell-chars',
    html: `<table><tr><td>${'x'.repeat(10001)}</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>`,
    plain: 'cap cell-chars synthetic plain fallback',
    expected: { kind: 'cap-exceeded', reason: 'cell-chars' },
  },
];

function writeFixture(dir, name, source, html, plain, expected) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.html`), `${htmlHeader(source)}\n${html}\n`, 'utf8');
  writeFileSync(join(dir, `${name}.plain.txt`), `${plainHeader(source)}\n${plain}\n`, 'utf8');
  writeFileSync(join(dir, `${name}.expected.json`), `${JSON.stringify(expected, null, 2)}\n`, 'utf8');
}

let count = 0;
for (const source of SOURCES) {
  const dir = join(ROOT, source.key);
  for (const [name, fixture] of SOURCE_CASES) {
    const html = source.wrap(fixture.html);
    writeFixture(dir, name, source.label, html, fixture.plain, fixture.expected);
    count += 1;
  }
}
for (const edge of EDGE_CASES) {
  const html = wrapPlain(edge.html);
  writeFixture(join(ROOT, '_edge'), edge.name, 'edge', html, edge.plain, edge.expected);
  count += 1;
}

console.log(`generated ${count} synthetic fixtures under ${ROOT}`);
