// The Rust crate compiles against wasm-bindgen, and the build glue is produced
// by a CLI whose version must match the crate exactly. That core version is
// stated in Cargo.toml, Cargo.lock, the CI install step and the build docs;
// this test makes the copy in any one place fail fast instead of surfacing as
// incompatible glue after a bump.

import { readFileSync } from 'fs';
import { resolve } from 'path';

const ROOT = resolve(__dirname, '..', '..');

function read(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), 'utf8');
}

describe('wasm-bindgen version pin', () => {
  const pinnedVersion = /^wasm-bindgen = "=(\d+\.\d+\.\d+)"$/m.exec(read('crate/Cargo.toml'))?.[1];

  test('crate/Cargo.toml pins an exact wasm-bindgen version', () => {
    expect(pinnedVersion).toBeDefined();
  });

  test('crate/Cargo.lock locks the same wasm-bindgen version', () => {
    const lockedVersion = /name = "wasm-bindgen"\nversion = "(\d+\.\d+\.\d+)"/.exec(
      read('crate/Cargo.lock'),
    )?.[1];

    expect(lockedVersion).toBe(pinnedVersion);
  });

  test('CI installs the matching wasm-bindgen CLI', () => {
    const ciVersion = /cargo install wasm-bindgen-cli --version (\d+\.\d+\.\d+) --locked/.exec(
      read('.github/workflows/ci.yml'),
    )?.[1];

    expect(ciVersion).toBe(pinnedVersion);
  });

  test('the build docs state only the pinned CLI version', () => {
    const documented = [
      ...read('docs/developer/building.md').matchAll(
        /wasm-bindgen(?:-cli)?[^\n]*?(\d+\.\d+\.\d+)/g,
      ),
    ].map((match) => match[1]);

    expect(documented.length).toBeGreaterThan(0);
    expect([...new Set(documented)]).toEqual([pinnedVersion]);
  });
});
