const { spawnSync } = require('child_process');
const path = require('path');
const {
  REQUIRED_FILES,
  FORBIDDEN_CLAIMS,
  ROOT_EXTERNAL_FILES,
  resolveFace,
  checkFaceReferences,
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

  test('resolves doc faces by marker, root set, release dir, and docs scope', () => {
    expect(resolveFace('docs/plans/p.md', '<!-- doc-face: internal -->')).toBe('internal');
    expect(resolveFace('docs/status/x.md', '<!-- doc-face: external -->')).toBe('external');
    expect(resolveFace('docs/security/tm.md', '<!-- doc-face: evidence -->')).toBe('evidence');
    expect(resolveFace('README.md', '# Privacy Guardrail')).toBe('external');
    expect(resolveFace('CHANGELOG.md', '# Changelog')).toBe('external');
    expect(resolveFace('docs/release/x.md', '# Release')).toBe('external');
    expect(resolveFace('docs/status/x.md', '# Status')).toBe('undeclared');
    expect(resolveFace('native-messaging-host/README.md', '# Host')).toBe('out-of-scope');
    expect(ROOT_EXTERNAL_FILES.has('TERMS.md')).toBe(true);
  });

  test('flags an external doc that links an internal doc', () => {
    const errors = [];
    checkFaceReferences(
      ['README.md'],
      new Map([['README.md', 'see [the plan](docs/plans/p.md)']]),
      new Map([
        ['README.md', 'external'],
        ['docs/plans/p.md', 'internal'],
      ]),
      errors,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('external doc links internal doc');
  });

  test('evidence docs are linkable but must not link internal docs', () => {
    const faces = new Map([
      ['docs/security/tm.md', 'evidence'],
      ['docs/plans/p.md', 'internal'],
      ['docs/user/README.md', 'external'],
    ]);
    const ok = [];
    checkFaceReferences(
      ['docs/security/tm.md'],
      new Map([['docs/security/tm.md', 'see [user guide](../user/README.md)']]),
      faces,
      ok,
    );
    expect(ok).toHaveLength(0);
    const bad = [];
    checkFaceReferences(
      ['docs/security/tm.md'],
      new Map([['docs/security/tm.md', 'see [plan](../plans/p.md)']]),
      faces,
      bad,
    );
    expect(bad).toHaveLength(1);
  });

  test('allows an external doc to link another external doc', () => {
    const errors = [];
    checkFaceReferences(
      ['README.md'],
      new Map([['README.md', 'see [privacy](PRIVACY.md)']]),
      new Map([['README.md', 'external']]),
      errors,
    );
    expect(errors).toHaveLength(0);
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
