import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

/**
 * Shadow roots cannot inherit the popup/options stylesheet, so the shared
 * token file is inlined into each root. That makes two paths to the same
 * palette possible; these assertions keep `src/shared/styles/tokens.css` the
 * only place a colour is defined.
 *
 * Every surface that renders extension UI is covered, not just `src/ui`: the
 * popup and options pages were once palette islands with their own literals.
 */
const SRC_ROOT = join(__dirname, '../../src');
const SURFACES = [join(SRC_ROOT, 'ui'), join(SRC_ROOT, 'popup'), join(SRC_ROOT, 'options')];
const TOKENS_FILE = join(SRC_ROOT, 'shared/styles/tokens.css');
const HEX_COLOR = /#[0-9a-fA-F]{3,8}\b/g;

/** Colour literals that legitimately live outside the token file, and why. */
const ALLOWED_LITERALS = new Map<string, string>([
  ['ui/shared/components/PGLogo.svelte', 'brand gradient stops'],
]);

function filesWithExtension(dir: string, extension: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesWithExtension(path, extension);
    return entry.isFile() && entry.name.endsWith(extension) ? [path] : [];
  });
}

function specifiers(dir: string, extension: string): Array<{ path: string; file: string }> {
  return filesWithExtension(dir, extension).map((path) => ({
    path,
    file: relative(SRC_ROOT, path).split('\\').join('/'),
  }));
}

function colourLiterals(extension: string): Array<{ file: string; match: string }> {
  return SURFACES.flatMap((root) => specifiers(root, extension)).flatMap(({ path, file }) => {
    if (ALLOWED_LITERALS.has(file)) return [];
    return [...readFileSync(path, 'utf8').matchAll(HEX_COLOR)].map((match) => ({
      file,
      match: match[0],
    }));
  });
}

describe('UI design tokens', () => {
  test('scripts and stylesheets define no colour literals of their own', () => {
    expect(colourLiterals('.ts')).toEqual([]);
    expect(colourLiterals('.css')).toEqual([]);
    expect(colourLiterals('.svelte')).toEqual([]);
  });

  test('shadow widgets inline the shared token file instead of a second palette', () => {
    const designSystem = readFileSync(
      join(SRC_ROOT, 'content/ui/shared/shadow-design-system.ts'),
      'utf8',
    );
    expect(designSystem).toContain("import tokensCss from './shadow-tokens.css'");
    expect(designSystem).toContain('${tokensCss}');

    const shadowTokens = readFileSync(
      join(SRC_ROOT, 'content/ui/shared/shadow-tokens.css'),
      'utf8',
    );
    expect(shadowTokens).toContain("@import url('../../../shared/styles/tokens.css')");
  });

  test('the shared token file is the palette the guard protects', () => {
    expect(readFileSync(TOKENS_FILE, 'utf8')).toMatch(HEX_COLOR);
  });
});
