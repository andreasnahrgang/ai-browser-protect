// THIRD_PARTY_NOTICES.md ships inside the extension, so its version table is
// user-facing. The table is hand-maintained; this ties it to package-lock.json
// and to the code the bundle actually carries, so a dependency bump cannot
// leave the shipped notice claiming an older (possibly vulnerable) version or
// omitting a component.

import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(__dirname, '..', '..');

function read(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), 'utf8');
}

interface LockPackage {
  version?: string;
}

const lock = JSON.parse(read('package-lock.json')) as {
  packages: Record<string, LockPackage>;
};

const manifest = JSON.parse(read('package.json')) as {
  dependencies?: Record<string, string>;
};

function lockVersion(lockPath: string): string | undefined {
  return lock.packages[lockPath]?.version;
}

/** Every runtime dependency must be accounted for in the shipped table. */
const runtimeDependencies = Object.keys(manifest.dependencies ?? {});

// transformers ships a pre-bundled web build that inlines its own jinja copy,
// so the lockfile copy is not what the extension carries.
function inlinedJinjaVersion(): string {
  const source = read('node_modules/@huggingface/transformers/dist/transformers.web.js');
  const match = source.match(/huggingface\+jinja@(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  if (!match) {
    throw new Error(
      'The transformers web build no longer inlines @huggingface/jinja; update the notices table.',
    );
  }
  return match[1];
}

interface NoticeRow {
  component: string;
  versions: string[];
}

function noticeRows(): NoticeRow[] {
  return read('THIRD_PARTY_NOTICES.md')
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) => {
      const cells = line.split('|').map((cell) => cell.trim());
      return {
        component: cells[1].replace(/`/g, ''),
        versions: [...cells[2].matchAll(/`(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)`/g)].map(
          (match) => match[1],
        ),
      };
    });
}

const rows = noticeRows();

describe('third-party notice versions', () => {
  test('parses a version out of every table row', () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row.versions.length).toBeGreaterThan(0);
    }
  });

  test.each(runtimeDependencies)(
    'lists the locked version of the runtime dependency %s',
    (name) => {
      const row = rows.find((candidate) => candidate.component === name);
      expect(row).toBeDefined();
      expect(row?.versions[0]).toBe(lockVersion(`node_modules/${name}`));
    },
  );

  test('matches the jinja version inlined in the bundled transformers build', () => {
    const row = rows.find((candidate) => candidate.component === '@huggingface/jinja');
    expect(row?.versions).toEqual([
      inlinedJinjaVersion(),
      lockVersion('node_modules/@huggingface/jinja'),
    ]);
  });

  test('matches every single-version row to the resolved package', () => {
    const single = rows.filter((row) => row.versions.length === 1 && !row.component.includes(' '));
    expect(single.length).toBeGreaterThan(0);
    for (const row of single) {
      expect({
        component: row.component,
        version: lockVersion(`node_modules/${row.component}`),
      }).toEqual({ component: row.component, version: row.versions[0] });
    }
  });

  test('matches the bundled and benchmark onnxruntime-common copies', () => {
    const row = rows.find((candidate) => candidate.component === 'onnxruntime-common');
    expect(row?.versions).toEqual([
      lockVersion('node_modules/onnxruntime-web/node_modules/onnxruntime-common'),
      lockVersion('node_modules/onnxruntime-common'),
    ]);
  });

  test('matches the protobufjs row to the resolved package', () => {
    const row = rows.find((candidate) => candidate.component.startsWith('protobufjs'));
    expect(row).toBeDefined();
    expect(row?.versions[0]).toBe(lockVersion('node_modules/protobufjs'));
  });
});
