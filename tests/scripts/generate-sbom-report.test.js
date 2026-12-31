const {
  generateReport,
  parseArgs,
  parseCargoLock,
  parseGoMod,
  parsePackageLock,
} = require('../../scripts/generate-sbom-report');

describe('generate-sbom-report', () => {
  test('parseArgs defaults to docs/release/sbom.md and supports --check / --output', () => {
    expect(parseArgs([])).toEqual({ output: 'docs/release/sbom.md', check: false });
    expect(parseArgs(['--check'])).toEqual({ output: 'docs/release/sbom.md', check: true });
    expect(parseArgs(['--output', 'release/sbom.md'])).toEqual({
      output: 'release/sbom.md',
      check: false,
    });
    expect(() => parseArgs(['--bogus'])).toThrow(/Unknown option/);
  });

  test('parsePackageLock excludes dev entries and marks direct root dependencies', () => {
    const rows = parsePackageLock(
      {
        packages: {
          '': { name: 'root', version: '1.0.0' },
          'node_modules/direct-dep': { version: '1.0.0', license: 'MIT' },
          'node_modules/direct-dep/node_modules/nested-dep': { version: '2.0.0', license: 'ISC' },
          'node_modules/dev-dep': { version: '3.0.0', dev: true, license: 'MIT' },
        },
      },
      { 'direct-dep': '^1.0.0' }
    );
    expect(rows).toEqual([
      { name: 'direct-dep', version: '1.0.0', license: 'MIT', direct: true, key: 'node_modules/direct-dep' },
      { name: 'nested-dep', version: '2.0.0', license: 'ISC', direct: false, key: 'node_modules/direct-dep/node_modules/nested-dep' },
    ]);
  });

  test('parseCargoLock extracts package names and versions', () => {
    const rows = parseCargoLock(
      'version = 4\n\n[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n\n[[package]]\nname = "wasm-bindgen"\nversion = "0.2.129"\n'
    );
    expect(rows).toEqual([
      { name: 'serde', version: '1.0.0', source: 'registry+https://github.com/rust-lang/crates.io-index' },
      { name: 'wasm-bindgen', version: '0.2.129', source: 'local' },
    ]);
  });

  test('parseGoMod parses require blocks and single require lines', () => {
    const rows = parseGoMod([
      'module example.com/app',
      'go 1.22',
      'require github.com/pkg/errors v0.9.1',
      'require (',
      '\tgithub.com/foo/bar v1.2.3',
      '\tgithub.com/foo/baz v4.5.6 // indirect',
      ')',
    ].join('\n'));
    expect(rows).toEqual([
      { path: 'github.com/foo/bar', version: 'v1.2.3', indirect: false },
      { path: 'github.com/foo/baz', version: 'v4.5.6', indirect: true },
      { path: 'github.com/pkg/errors', version: 'v0.9.1', indirect: false },
    ]);
  });

  test('generated report is deterministic and contains required sections', () => {
    const first = generateReport();
    const second = generateReport();
    expect(first).toBe(second);
    expect(first).toContain('## Product and runtime components');
    expect(first).toContain('## Root production npm packages');
    expect(first).toContain('## Workspace npm lockfiles');
    expect(first).toContain('## Rust crates');
    expect(first).toContain('## Go modules');
    expect(first).toContain('bardsai/eu-pii-anonimization-multilang');
    expect(first).not.toContain('undefined');
  });
});
