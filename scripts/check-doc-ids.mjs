/**
 * Fails when the same identifier is defined twice in one Markdown document.
 *
 * Definitions are bullets with a bold ID (`- **K1:**`) or the first cell of a
 * table row (`| K1 |`). References in prose or later cells do not count.
 * `docs/archive/` is skipped because archived snapshots are historical.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const docsRoot = path.join(root, 'docs');
const skippedDirs = new Set(['archive']);

function markdownFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (!skippedDirs.has(entry)) markdownFiles(full, out);
    } else if (entry.endsWith('.md')) {
      out.push(full);
    }
  }
  return out;
}

const BULLET = /^\s*[-*]\s*\*\*([A-Z][A-Z0-9]*\d+)/;
const TABLE = /^\|\s*([A-Z][A-Z0-9]*\d+)\s*\|/;
// Only namespaces that are defined as unique records. Extend when another ID
// namespace becomes definitional; priority labels (P0) and work items (B2) are
// intentionally not checked because they repeat as categories.
const CHECKED = /^(?:K|E)\d+$/;

const errors = [];
for (const file of markdownFiles(docsRoot)) {
  const seen = new Map();
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const id = line.match(BULLET)?.[1] ?? line.match(TABLE)?.[1];
    if (!id || !CHECKED.test(id)) return;
    // Issue-index tables repeat IDs as links; they are references, not definitions.
    if (TABLE.test(line) && line.includes('](http')) return;
    const first = seen.get(id);
    if (first) {
      errors.push(
        `${path.relative(root, file)}:${index + 1}: duplicate definition of ${id} (first at line ${first})`
      );
    } else {
      seen.set(id, index + 1);
    }
  });
}

if (errors.length > 0) {
  console.error(`Duplicate document IDs:\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log('Document IDs are unique.');
