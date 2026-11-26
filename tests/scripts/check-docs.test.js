const { spawnSync } = require('child_process');
const path = require('path');
const {
  REQUIRED_FILES,
  FORBIDDEN_CLAIMS,
  extractLinks,
  normalizeLinkTarget,
} = require('../../scripts/check-docs');

const ROOT = path.resolve(__dirname, '../..');

describe('check-docs', () => {
  test('extracts inline links and images', () => {
    const links = extractLinks(
      '[a](docs/a.md) and ![img](assets/x.png) and [web](https://example.com)',
    );
    expect(links).toEqual(['docs/a.md', 'assets/x.png', 'https://example.com']);
  });

  test('normalizes anchors, queries, angle brackets, and titles', () => {
    expect(normalizeLinkTarget('docs/a.md#section')).toBe('docs/a.md');
    expect(normalizeLinkTarget('docs/a.md?x=1')).toBe('docs/a.md');
    expect(normalizeLinkTarget('<docs/a.md>')).toBe('docs/a.md');
    expect(normalizeLinkTarget('docs/a.md "Title"')).toBe('docs/a.md');
  });

  test('requires the core documents', () => {
    expect(REQUIRED_FILES).toContain('README.md');
    expect(REQUIRED_FILES).toContain('TEST_REPORT.md');
    expect(REQUIRED_FILES).toContain('docs/status/claim-matrix.md');
    expect(REQUIRED_FILES).toContain('docs/security/audit-log.md');
  });

  test('has explicit rules for certification and stale toolchain claims', () => {
    const patterns = FORBIDDEN_CLAIMS.map((rule) => rule.pattern);
    expect(patterns.some((pattern) => pattern.test('KRITIS/BSI-compliant'))).toBe(true);
    expect(patterns.some((pattern) => pattern.test('100% green'))).toBe(true);
    expect(patterns.some((pattern) => pattern.test('pnpm install'))).toBe(true);
    expect(patterns.some((pattern) => pattern.test('non-bypassable oversight'))).toBe(true);
  });

  test('passes against the repository', () => {
    const result = spawnSync(process.execPath, ['scripts/check-docs.js'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/Documentation checks passed/);
  });
});
