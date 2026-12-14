#!/usr/bin/env node
// A1 clipboard-spike helper: expand a pasted text/html table into a cell matrix.
// Not production code. See docs/plans/s1-a1-clipboard-spike.md.
//
// Usage:
//   node tools/clipboard-spike/parse-sample.mjs <sample.html>
//   node tools/clipboard-spike/parse-sample.mjs --self-check
//
// jsdom is not a direct devDependency: it arrives transitively via
// jest-environment-jsdom (package.json). Run "npm install" first.

import { readFileSync } from 'node:fs';
import process from 'node:process';

// Mirrors the A2 caps (ADR 0012 section 5). The spike tool reports a breach
// instead of truncating.
const CAPS = { rows: 2000, cells: 20000, chars: 200000, cellChars: 10000 };

function textOf(cell) {
  const clone = cell.cloneNode(true);
  for (const el of clone.querySelectorAll('script, style, template')) el.remove();
  for (const br of clone.querySelectorAll('br')) br.replaceWith('\n');
  for (const table of clone.querySelectorAll('table')) {
    const lines = Array.from(table.rows, (row) =>
      Array.from(row.cells, (c) => c.textContent || '').join('\t'),
    );
    table.replaceWith(lines.join('\n'));
  }
  return (clone.textContent || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n?/g, '\n');
}

function buildGrid(table) {
  const cells = [];
  const merges = [];
  const occupied = new Set();
  let maxRow = -1;
  let maxCol = -1;
  let chars = 0;
  let expanded = 0;
  const rows = Array.from(table.rows);

  if (rows.length > CAPS.rows) return { kind: 'cap-exceeded', reason: 'rows' };

  for (let r = 0; r < rows.length; r++) {
    let c = 0;
    for (const cell of Array.from(rows[r].cells)) {
      while (occupied.has(r + ':' + c)) c++;
      const rowSpan = cell.rowSpan > 0 ? cell.rowSpan : 1; // rowspan=0: spike treats it as 1
      const colSpan = Math.max(1, cell.colSpan);
      if (r + rowSpan > CAPS.rows) return { kind: 'cap-exceeded', reason: 'rows' };
      if (expanded + rowSpan * colSpan > CAPS.cells) {
        return { kind: 'cap-exceeded', reason: 'cells' };
      }

      const text = textOf(cell);
      if (text.length > CAPS.cellChars) return { kind: 'cap-exceeded', reason: 'cell-chars' };
      chars += text.length;
      if (chars > CAPS.chars) return { kind: 'cap-exceeded', reason: 'chars' };

      cells.push({ row: r, col: c, text });
      if (rowSpan > 1 || colSpan > 1) merges.push({ row: r, col: c, rowSpan, colSpan });
      for (let dr = 0; dr < rowSpan; dr++) {
        for (let dc = 0; dc < colSpan; dc++) {
          occupied.add((r + dr) + ':' + (c + dc));
          if (r + dr > maxRow) maxRow = r + dr;
          if (c + dc > maxCol) maxCol = c + dc;
        }
      }
      expanded += rowSpan * colSpan;
      c += colSpan;
    }
  }

  const matrix = Array.from({ length: maxRow + 1 }, () => Array(maxCol + 1).fill(''));
  for (const cell of cells) matrix[cell.row][cell.col] = cell.text;
  return {
    kind: 'table',
    rows: maxRow + 1,
    cols: maxCol + 1,
    cells: expanded,
    chars,
    merges,
    matrix,
  };
}

async function parse(html) {
  let DOMParserImpl;
  try {
    const { JSDOM } = await import('jsdom');
    DOMParserImpl = new JSDOM('').window.DOMParser;
  } catch {
    throw new Error('jsdom fehlt: zuerst "npm install" ausführen (transitiv über jest-environment-jsdom).');
  }
  const doc = new DOMParserImpl().parseFromString(html, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'))
    .filter((table) => !table.parentElement || !table.parentElement.closest('table'));
  return tables.map(buildGrid);
}

function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(label + ': erwartet ' + e + ', bekommen ' + a);
}

const SELF_CHECK = [
  '<table>',
  '  <tr><td rowspan="2">A</td><td>B</td><td>C</td></tr>',
  '  <tr><td colspan="2">D</td></tr>',
  '  <tr><td>E</td><td>F<br>G</td><td>&amp;&nbsp;H</td></tr>',
  '</table>',
].join('\n');

async function selfCheck() {
  const [grid] = await parse(SELF_CHECK);
  assertEqual(grid.matrix, [
    ['A', 'B', 'C'],
    ['', 'D', ''],
    ['E', 'F\nG', '& H'],
  ], 'matrix');
  assertEqual(grid.merges, [
    { row: 0, col: 0, rowSpan: 2, colSpan: 1 },
    { row: 1, col: 1, rowSpan: 1, colSpan: 2 },
  ], 'merges');
  console.log('self-check ok');
}

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error('usage: node tools/clipboard-spike/parse-sample.mjs <sample.html> | --self-check');
    process.exit(2);
  }
  if (arg === '--self-check') {
    await selfCheck();
    return;
  }
  const results = await parse(readFileSync(arg, 'utf8'));
  console.log(JSON.stringify(results, null, 2));
}

await main();
