const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

describe('browser and OS matrix', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const playwrightConfig = fs.readFileSync(
    path.join(ROOT, 'e2e/live/playwright.harness.config.ts'),
    'utf8',
  );

  test('runs the browser harness on Chromium across the OS matrix', () => {
    expect(workflow).toContain('browser: chromium');
    expect(workflow).toContain('os: windows-latest');
    expect(workflow).toContain('PG_BROWSER: ${{ matrix.browser }}');
    expect(workflow).toContain('branded Chrome/Edge remain a manual smoke');
  });

  test('runs Go tests on Windows and Linux; PRs run the Linux dast leg only', () => {
    expect(workflow).toContain('os: [ubuntu-latest, windows-latest]');
    expect(workflow).toContain("if: github.event_name != 'pull_request' || matrix.os == 'ubuntu-latest'");
    expect(workflow).not.toContain('macos-latest');
  });

  test('honours PG_BROWSER in the harness config', () => {
    expect(playwrightConfig).toContain("process.env.PG_BROWSER");
    expect(playwrightConfig).toContain("requested === 'chrome' || requested === 'msedge'");
  });
});
