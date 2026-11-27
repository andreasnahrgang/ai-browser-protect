const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');

describe('browser and OS matrix', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/ci.yml'), 'utf8');
  const playwrightConfig = fs.readFileSync(
    path.join(ROOT, 'e2e/live/playwright.harness.config.ts'),
    'utf8',
  );

  test('runs the browser harness on Chrome, Edge, and Chromium', () => {
    for (const browser of ['chromium', 'chrome', 'msedge']) {
      expect(workflow).toContain(`browser: ${browser}`);
    }
    expect(workflow).toContain('PG_BROWSER: ${{ matrix.browser }}');
  });

  test('runs Go tests on Windows, macOS, and Linux', () => {
    expect(workflow).toContain('os: [ubuntu-latest, windows-latest, macos-latest]');
  });

  test('honours PG_BROWSER in the harness config', () => {
    expect(playwrightConfig).toContain("process.env.PG_BROWSER");
    expect(playwrightConfig).toContain("requested === 'chrome' || requested === 'msedge'");
  });
});
