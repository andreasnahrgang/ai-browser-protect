// Import-direction contract test.
//
// Purpose: resolve the real ESLint config for one probe path per layer and
// extension, then assert the documented arrows in docs/developer/architecture.md
// are enforced. `--print-config` works for paths that do not exist, so this
// inspects the layer table without writing probe files into src/. Reading
// `eslint.config.js` as data would only restate it; resolving a path is what
// catches a `files` glob that misses an extension — e.g. content *.svelte
// widgets escaping the layer table.
//
// The layer table states a direction, not just a set of forbidden edges, so a
// module that is individually allowed to import another can still close a
// cycle. The graph check below covers that half: it reads every runtime import
// under src/ and fails when the dependency graph has a back-edge.

import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, relative, resolve } from 'path';
import ts from 'typescript';

const ROOT = resolve(__dirname, '..', '..');
const ESLINT_BIN = resolve(ROOT, 'node_modules', '.bin', 'eslint');

interface ForbiddenLayer {
  file: string;
  /** Pattern group the resolved rule must contain for this path. */
  group: string;
  edge: string;
}

const FORBIDDEN_LAYERS: ForbiddenLayer[] = [
  { file: 'src/shared/LayerProbe.ts', group: '**/content/**', edge: 'shared -> content' },
  {
    file: 'src/shared/protocol/LayerProbe.ts',
    group: '**/persistence/**',
    edge: 'protocol -> persistence',
  },
  {
    file: 'src/shared/protocol/LayerProbe.ts',
    group: '**/ui/**',
    edge: 'protocol -> ui (the sub-layer must not narrow its parent)',
  },
  {
    file: 'src/shared/persistence/LayerProbe.ts',
    group: '**/detection/**',
    edge: 'persistence -> detection',
  },
  {
    file: 'src/shared/company-secrets/LayerProbe.ts',
    group: '**/detection/**',
    edge: 'company-secrets -> detection',
  },
  {
    file: 'src/shared/company-secrets/LayerProbe.ts',
    group: '**/ui/**',
    edge: 'company-secrets -> ui (the sub-layer must not narrow its parent)',
  },
  {
    file: 'src/shared/persistence/LayerProbe.ts',
    group: '**/ui/**',
    edge: 'persistence -> ui (the sub-layer must not narrow its parent)',
  },
  { file: 'src/background/LayerProbe.ts', group: '**/content/**', edge: 'background -> content' },
  {
    file: 'src/offscreen/LayerProbe.ts',
    group: '**/background/**',
    edge: 'offscreen -> background',
  },
  {
    file: 'src/system-check/LayerProbe.ts',
    group: '**/offscreen/**',
    edge: 'system-check -> offscreen',
  },
  {
    file: 'src/content/session/LayerProbe.ts',
    group: '**/background/**',
    edge: 'content script -> background',
  },
  {
    file: 'src/content/ui/LayerProbe.svelte',
    group: '**/background/**',
    edge: 'content widget -> background',
  },
  { file: 'src/ui/shared/LayerProbe.svelte', group: '**/popup/**', edge: 'ui -> popup' },
  { file: 'src/popup/LayerProbe.svelte', group: '**/options/**', edge: 'popup -> options' },
  { file: 'src/options/LayerProbe.ts', group: '**/popup/**', edge: 'options -> popup' },
  {
    file: 'src/content/interception/clipboard-interceptor-page.ts',
    group: '**/shared/persistence/**',
    edge: 'MAIN-world clipboard entry -> extension storage',
  },
  {
    file: 'src/content/interception/clipboard-interceptor-page.ts',
    group: '**/shared/protocol/runtime-transport',
    edge: 'MAIN-world clipboard entry -> chrome.runtime transport',
  },
  {
    file: 'src/content/conversation/LayerProbe.ts',
    group: '**/content/session/**',
    edge: 'conversation -> session',
  },
  {
    file: 'src/content/interception/LayerProbe.ts',
    group: '**/content/conversation/**',
    edge: 'interception -> conversation',
  },
  {
    file: 'src/content/site-adapters/LayerProbe.ts',
    group: '**/content/ui/**',
    edge: 'site-adapters -> content ui',
  },
  {
    file: 'src/content/ui/LayerProbe.svelte',
    group: '**/content/site-adapters/**',
    edge: 'content ui -> site-adapters',
  },
];

/** Pattern groups the resolved config forbids for `file`. */
function forbiddenGroups(file: string): string[] {
  const output = execFileSync(ESLINT_BIN, ['--print-config', file], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  const rule = JSON.parse(output).rules['no-restricted-imports'];
  if (!Array.isArray(rule)) return [];
  const patterns: Array<{ group?: string | string[] }> = rule[1]?.patterns ?? [];
  return patterns.flatMap((pattern) =>
    Array.isArray(pattern.group) ? pattern.group : pattern.group ? [pattern.group] : [],
  );
}

describe('import-direction layer table', () => {
  test.each(FORBIDDEN_LAYERS)('forbids $edge', ({ file, group }) => {
    expect(forbiddenGroups(file)).toContain(group);
  });
  test('keeps the content parent restrictions in every content widget', () => {
    expect(forbiddenGroups('src/content/ui/LayerProbe.svelte')).toEqual(
      expect.arrayContaining(forbiddenGroups('src/content/session/LayerProbe.ts')),
    );
  });
  test.each([
    'src/content/conversation/LayerProbe.ts',
    'src/content/interception/LayerProbe.ts',
    'src/content/site-adapters/LayerProbe.ts',
    'src/content/ui/LayerProbe.svelte',
  ])('keeps every content restriction in %s', (file) => {
    expect(forbiddenGroups(file)).toEqual(
      expect.arrayContaining(forbiddenGroups('src/content/session/LayerProbe.ts')),
    );
  });

  test('keeps the MAIN-world clipboard entry off extension globals', () => {
    const output = execFileSync(
      ESLINT_BIN,
      ['--print-config', 'src/content/interception/clipboard-interceptor-page.ts'],
      { cwd: ROOT, encoding: 'utf8' },
    );
    const rule = JSON.parse(output).rules['no-restricted-globals'];
    const names = (Array.isArray(rule) ? rule.slice(1) : []).map(
      (entry: string | { name?: string }) => (typeof entry === 'string' ? entry : entry.name),
    );

    expect(names).toEqual(expect.arrayContaining(['chrome', 'browser']));
  });

  // ESLint merges a narrower `files` block over the parent, so a sub-layer
  // block that lists only its extra edge silently lifts the whole leaf rule.
  test.each(['src/shared/protocol/LayerProbe.ts', 'src/shared/persistence/LayerProbe.ts'])(
    'keeps every src/shared restriction in %s',
    (file) => {
      expect(forbiddenGroups(file)).toEqual(
        expect.arrayContaining(forbiddenGroups('src/shared/LayerProbe.ts')),
      );
    },
  );
});

function listSourceFiles(dir: string, results: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      listSourceFiles(fullPath, results);
    } else if (
      (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) ||
      entry.name.endsWith('.svelte')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

/** A component's imports live in its script block; the template has none. */
function scriptText(file: string): string {
  const source = readFileSync(file, 'utf8');
  if (!file.endsWith('.svelte')) return source;
  return [...source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1])
    .join('\n');
}

function resolveImport(fromFile: string, specifier: string): string | null {
  if (!specifier.startsWith('.')) return null;
  const base = resolve(dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.svelte`, join(base, 'index.ts')];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

/**
 * `import type` is erased before runtime, so it cannot close a runtime cycle;
 * layer direction for those edges is enforced by the ESLint table above.
 */
function runtimeImports(file: string): string[] {
  const sourceFile = ts.createSourceFile(
    file,
    scriptText(file),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const specifiers: string[] = [];

  const moduleSpecifier = (node: ts.Expression | undefined): string | null =>
    node && ts.isStringLiteralLike(node) ? node.text : null;
  const collect = (specifier: string | null): void => {
    if (specifier) specifiers.push(specifier);
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      if (!node.importClause?.isTypeOnly) collect(moduleSpecifier(node.moduleSpecifier));
    } else if (ts.isExportDeclaration(node)) {
      if (!node.isTypeOnly) collect(moduleSpecifier(node.moduleSpecifier));
    } else if (ts.isImportEqualsDeclaration(node)) {
      if (
        !node.isTypeOnly &&
        ts.isExternalModuleReference(node.moduleReference) &&
        node.moduleReference.expression
      ) {
        collect(moduleSpecifier(node.moduleReference.expression));
      }
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      collect(moduleSpecifier(node.arguments[0]));
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return specifiers
    .map((specifier) => resolveImport(file, specifier))
    .filter((dependency): dependency is string => dependency !== null);
}

/** Every cycle in the runtime import graph under `rootDir`, as file paths. */
export function findImportCycles(rootDir: string): string[][] {
  const files = listSourceFiles(rootDir);
  const graph = new Map(files.map((file) => [file, runtimeImports(file)]));
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  const cycles = new Map<string, string[]>();

  const visit = (file: string): void => {
    state.set(file, 'visiting');
    stack.push(file);
    for (const dependency of graph.get(file) ?? []) {
      if (state.get(dependency) === 'visiting') {
        const cycle = stack.slice(stack.indexOf(dependency));
        // Rotations of one cycle are the same cycle.
        const key = [...cycle].sort().join('|');
        if (!cycles.has(key)) cycles.set(key, cycle);
      } else if (state.get(dependency) !== 'done') {
        visit(dependency);
      }
    }
    stack.pop();
    state.set(file, 'done');
  };

  for (const file of files) {
    if (!state.has(file)) visit(file);
  }
  return [...cycles.values()].map((cycle) => cycle.map((file) => relative(rootDir, file)));
}

describe('src import graph', () => {
  test('has no runtime import cycles', () => {
    expect(findImportCycles(resolve(ROOT, 'src'))).toEqual([]);
  });

  test('reports a back-edge in a fixture graph', () => {
    const fixture = mkdtempSync(join(tmpdir(), 'pg-import-graph-'));
    try {
      writeFileSync(
        join(fixture, 'one.ts'),
        "import { two } from './two';\nexport const one = two;\n",
      );
      writeFileSync(
        join(fixture, 'two.ts'),
        "import { one } from './one';\nexport const two = one;\n",
      );

      const cycles = findImportCycles(fixture);

      expect(cycles).toHaveLength(1);
      expect(cycles[0].map((file) => file.replace(/\\/g, '/')).sort()).toEqual([
        'one.ts',
        'two.ts',
      ]);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  test('ignores type-only and external imports', () => {
    const fixture = mkdtempSync(join(tmpdir(), 'pg-import-graph-'));
    try {
      writeFileSync(
        join(fixture, 'one.ts'),
        "import type { Two } from './two';\nimport 'svelte';\nexport type One = Two;\n",
      );
      writeFileSync(join(fixture, 'two.ts'), "import type { One } from './one';\n");

      expect(findImportCycles(fixture)).toEqual([]);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});
