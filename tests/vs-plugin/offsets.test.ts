import { offsetsToRange } from '../../vs-plugin/src/offsets';

const at = (text: string, start: number, end: number) => {
  const range = offsetsToRange(text, { start, end });
  return { start: `${range.start.line}:${range.start.character}`, end: `${range.end.line}:${range.end.character}` };
};

describe('offsetsToRange', () => {
  test('maps an ASCII span on the first line', () => {
    expect(at('Contact max@example.com for details.', 8, 23)).toEqual({
      start: '0:8',
      end: '0:23',
    });
  });

  test('counts lines and characters across multiple lines', () => {
    const text = 'Zeile eins\nZeile zwei\nZeile drei';
    expect(at(text, 11, 21)).toEqual({ start: '1:0', end: '1:10' });
    expect(at(text, 22, 32)).toEqual({ start: '2:0', end: '2:10' });
  });

  test('umlauts stay one UTF-16 unit each and do not shift positions', () => {
    const text = 'Müller wohnt in München.';
    // "München" starts at index 16 in UTF-16 units (also in code points here).
    expect(text.slice(16, 23)).toBe('München');
    expect(at(text, 16, 23)).toEqual({ start: '0:16', end: '0:23' });
  });

  test('surrogate pairs count as two UTF-16 units', () => {
    const text = '😊😊 max@example.com';
    expect(text.indexOf('max')).toBe(5);
    expect(at(text, 5, 20)).toEqual({ start: '0:5', end: '0:20' });
  });

  test('CRLF line endings keep the character on the correct line', () => {
    const text = 'a\r\nmax@example.com\r\nb';
    const start = text.indexOf('max');
    expect(at(text, start, start + 15)).toEqual({ start: '1:0', end: '1:15' });
  });

  test('clamps out-of-range offsets instead of throwing', () => {
    expect(at('abc', 10, 99)).toEqual({ start: '0:3', end: '0:3' });
    expect(at('abc', -5, 2)).toEqual({ start: '0:0', end: '0:2' });
  });

  test('never returns an end before the start', () => {
    expect(at('abcdef', 4, 2)).toEqual({ start: '0:4', end: '0:4' });
  });
});
