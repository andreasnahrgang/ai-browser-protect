import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Drift guard for the severity tables that every standalone gate hook carries
 * as a hand-copied literal (customers copy these files, so nothing can import
 * a shared module). Change a type severity in one hook and this fails until
 * the other two follow.
 */

const ROOT = path.resolve(__dirname, '../..');

const HOOKS = [
  'vs-plugin/src/hook/pg-hook.mjs',
  'vs-plugin/templates/pre-commit.mjs',
  'mcp-server/src/hook/pg-hook-claude.mjs',
] as const;

type Tables = {
  rank: Record<string, number>;
  severity: Record<string, string>;
};

/** Reads a `const NAME = { key: value, … };` literal block into an object. */
function readTable(source: string, name: string): Record<string, string | number> {
  const block = source.match(new RegExp(`const ${name}\\s*=\\s*\\{([\\s\\S]*?)\\};`));
  if (!block) throw new Error(`${name} not found`);

  const out: Record<string, string | number> = {};
  for (const entry of block[1].split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const [key, rawValue] = trimmed.split(':').map((part) => part.trim());
    out[key] = rawValue.startsWith("'") ? rawValue.slice(1, -1) : Number(rawValue);
  }
  return out;
}

function readTables(file: string): Tables {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  return {
    rank: readTable(source, 'SEVERITY_RANK') as Record<string, number>,
    severity: readTable(source, 'TYPE_SEVERITY') as Record<string, string>,
  };
}

const [canonicalFile, ...otherFiles] = HOOKS;
const canonical = readTables(canonicalFile);

describe('hook severity table drift guard', () => {
  test('parses non-empty tables from the canonical hook', () => {
    expect(Object.keys(canonical.rank).sort()).toEqual(['critical', 'high', 'low', 'medium']);
    expect(Object.keys(canonical.severity).length).toBeGreaterThan(0);
  });

  test.each(otherFiles)('%s mirrors the canonical severity tables', (file) => {
    expect(readTables(file)).toEqual(canonical);
  });
});
