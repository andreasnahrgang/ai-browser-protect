import {
  TOKEN_CHAR_RE,
  WORD_CHAR_RE,
  escapeRegExp,
  hasWordBoundary,
  isTokenCharacter,
  isWordChar,
} from '../../../../src/shared/detection/placeholder/regex-utils';

describe('escapeRegExp', () => {
  test('leaves ordinary text unchanged', () => {
    expect(escapeRegExp('Jane Doe 42')).toBe('Jane Doe 42');
  });

  test('escapes every regex metacharacter', () => {
    expect(escapeRegExp('a.b*c+d?e^f$g{h}i(j)k|l[m]n\\o')).toBe(
      'a\\.b\\*c\\+d\\?e\\^f\\$g\\{h\\}i\\(j\\)k\\|l\\[m\\]n\\\\o',
    );
  });

  test('returns an empty string for empty input', () => {
    expect(escapeRegExp('')).toBe('');
  });

  test('produces a pattern that matches the original literal', () => {
    const literal = 'ACME [internal] (v2.1)+$';
    expect(new RegExp(`^${escapeRegExp(literal)}$`).test(literal)).toBe(true);
  });
});

describe('isWordChar', () => {
  test.each(['a', 'Z', 'é', '吃', '7', '_'])('treats %s as a word character', (char) => {
    expect(isWordChar(char)).toBe(true);
  });

  test.each([' ', '-', '.', '!', ''])('treats %s as a non-word character', (char) => {
    expect(isWordChar(char)).toBe(false);
  });

  test('treats undefined as a non-word character', () => {
    expect(isWordChar(undefined)).toBe(false);
  });

  test('exposes the same predicate as a reusable pattern', () => {
    expect(WORD_CHAR_RE.test('é')).toBe(true);
    expect(WORD_CHAR_RE.test('-')).toBe(false);
  });
});

describe('isTokenCharacter', () => {
  test.each(['a', 'é', '吃', '7', '_', '-'])('treats %s as a token character', (char) => {
    expect(isTokenCharacter(char)).toBe(true);
  });

  test.each([' ', '.', '/', ''])('treats %s as a non-token character', (char) => {
    expect(isTokenCharacter(char)).toBe(false);
  });

  test('treats undefined as a non-token character', () => {
    expect(isTokenCharacter(undefined)).toBe(false);
  });

  test('only adds the hyphen to the word-character class', () => {
    expect(TOKEN_CHAR_RE.test('-')).toBe(true);
    expect(TOKEN_CHAR_RE.test(' ')).toBe(false);
  });
});

describe('hasWordBoundary', () => {
  test('rejects a needle inside a larger word', () => {
    expect(hasWordBoundary('concatenate', 3, 6)).toBe(false);
  });

  test('rejects a needle followed by a word character', () => {
    expect(hasWordBoundary('catx', 0, 3)).toBe(false);
  });

  test('rejects a needle preceded by a word character', () => {
    expect(hasWordBoundary('xcat', 1, 4)).toBe(false);
  });

  test('accepts a needle surrounded by whitespace and punctuation', () => {
    expect(hasWordBoundary('a cat!', 2, 5)).toBe(true);
  });

  test('accepts a needle that spans the whole input', () => {
    expect(hasWordBoundary('cat', 0, 3)).toBe(true);
  });

  test('accepts an empty region of an empty string', () => {
    expect(hasWordBoundary('', 0, 0)).toBe(true);
  });

  test('handles accented letters as word characters', () => {
    expect(hasWordBoundary('café!', 0, 4)).toBe(true);
    expect(hasWordBoundary('caféx', 0, 4)).toBe(false);
  });

  test('handles CJK text without relying on ASCII \\b', () => {
    expect(hasWordBoundary('吃了吗', 1, 2)).toBe(false);
    expect(hasWordBoundary('吃 了', 2, 3)).toBe(true);
  });

  test('accepts a needle whose own edge is punctuation', () => {
    // `-foo` next to a letter: the visible boundary already exists because the
    // needle starts with a non-word character.
    expect(hasWordBoundary('x-foo', 1, 5)).toBe(true);
  });

  test('counts underscores as word characters', () => {
    expect(hasWordBoundary('a_b', 0, 3)).toBe(true);
    expect(hasWordBoundary('x_b_y', 1, 2)).toBe(false);
  });
});
