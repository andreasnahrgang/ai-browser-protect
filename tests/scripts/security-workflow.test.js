const fs = require('fs');
const path = require('path');

const workflow = fs.readFileSync(
  path.resolve(__dirname, '../../.github/workflows/ci.yml'),
  'utf8',
);

describe('security workflow', () => {
  test('runs a blocking Semgrep ERROR scan and a warning report', () => {
    expect(workflow).toContain('name: SAST (Semgrep)');
    expect(workflow).toContain('semgrep scan --config p/default --severity ERROR --error');
    expect(workflow).toContain('--severity WARNING');
    expect(workflow).toContain('semgrep.sarif');
  });

  test('runs the extension harness dynamically', () => {
    expect(workflow).toContain('name: DAST smoke (${{ matrix.os }} / ${{ matrix.browser }})');
    expect(workflow).toContain('npx playwright install --with-deps ${{ matrix.browser }}');
    expect(workflow).toContain('npm run test:e2e:harness');
  });

  test('makes the signed package depend on SAST and DAST', () => {
    expect(workflow).toMatch(/needs:\s*\[validate, go, scans, sast, dast\]/);
  });
});
