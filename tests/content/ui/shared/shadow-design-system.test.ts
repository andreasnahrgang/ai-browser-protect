import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Guard for the Shadow-DOM design system's token source.
 *
 * Shadow roots mounted from content scripts do not see the document's
 * `:root` stylesheet, so the design system inlines the canonical token
 * file at build time through `shadow-tokens.css`. This test fails if the
 * palette is hand-copied back into the TS template or if the shim stops
 * pointing at the canonical file.
 */

const ROOT = join(__dirname, '..', '..', '..', '..');
const read = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

const SHADOW_TS = read('src/content/ui/shared/shadow-design-system.ts');
const SHADOW_TOKENS_CSS = read('src/content/ui/shared/shadow-tokens.css');
const CANONICAL_TOKENS = read('src/shared/styles/tokens.css');
const IN_PAGE_SURFACES = [
  'src/content/ui/page-status-chip/page-status-chip.ts',
  'src/content/ui/cancel-decision-dialog.ts',
  'src/content/ui/critical-local-ai-modal.ts',
];

describe('shadow design-system token source', () => {
  test('inlines the token shim instead of redeclaring the palette', () => {
    expect(SHADOW_TS).toContain("from './shadow-tokens.css'");
    expect(SHADOW_TS).not.toMatch(/--pg-(color|radius|shadow|font)/);
  });

  test('shim imports the canonical token stylesheet', () => {
    expect(SHADOW_TOKENS_CSS).toMatch(
      /@import\s+url\(['"]\.\.\/\.\.\/\.\.\/shared\/styles\/tokens\.css['"]\)/,
    );
  });

  test('canonical tokens are published inside shadow roots', () => {
    expect(CANONICAL_TOKENS).toMatch(/:root,\s*:host,/);
  });

  test.each(IN_PAGE_SURFACES)('%s consumes shared primitives, not a local palette', (path) => {
    const source = read(path);
    expect(source).toContain('SHADOW_DESIGN_SYSTEM_STYLES');
    expect(source).toContain('pg-design-surface');
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/\brgb\(/);
  });
});
