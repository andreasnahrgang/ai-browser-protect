const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  checkCoverageDenominator,
  findMissingCoverageEntries,
  walkTypeScriptFiles,
} = require('../../scripts/checks/check-coverage-denominator');

describe('coverage denominator check', () => {
  let tempRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-coverage-denominator-'));
  });

  afterEach(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  function write(file, content = 'export const value = 1;') {
    const fullPath = path.join(tempRoot, file);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
  }

  test('walks src TypeScript modules and skips declarations and non-code files', () => {
    write('src/a.ts');
    write('src/nested/b.ts');
    write('src/types.d.ts');
    write('src/notes.md');

    expect(
      walkTypeScriptFiles(path.join(tempRoot, 'src'))
        .map((file) => path.relative(tempRoot, file))
        .sort(),
    ).toEqual(['src/a.ts', 'src/nested/b.ts']);
  });

  test('reports src modules absent from the coverage report', () => {
    write('src/a.ts');
    write('src/b.ts');

    const report = { [path.join(tempRoot, 'src', 'a.ts')]: {} };

    expect(findMissingCoverageEntries(tempRoot, report)).toEqual(['src/b.ts']);
  });

  test('passes when every src module has a coverage entry', () => {
    write('src/a.ts');
    write(
      'coverage/coverage-final.json',
      JSON.stringify({ [path.join(tempRoot, 'src', 'a.ts')]: {} }),
    );

    expect(checkCoverageDenominator(tempRoot)).toEqual({
      missing: [],
      total: 1,
      covered: 1,
    });
  });

  test('excludes type-only modules from the runtime denominator', () => {
    write(
      'src/contract.ts',
      "export interface Shape { value: number; }\nexport type Kind = 'a' | 'b';",
    );
    write('src/value.ts');
    write(
      'coverage/coverage-final.json',
      JSON.stringify({ [path.join(tempRoot, 'src', 'value.ts')]: {} }),
    );

    expect(checkCoverageDenominator(tempRoot)).toEqual({
      missing: [],
      total: 1,
      covered: 1,
    });
  });

  test('fails when the coverage report has not been generated', () => {
    write('src/a.ts');

    expect(() => checkCoverageDenominator(tempRoot)).toThrow(/Coverage report not found/);
  });
});
