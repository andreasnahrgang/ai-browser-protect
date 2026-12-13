import {
  byteLength,
  byteOffsetToStringIndex,
  codePointIndexToUtf16,
  sliceTextByByteOffsets,
  stringIndexToByteOffset,
  utf16IndexToCodePoint,
} from '../../src/shared/text-offsets';

describe('text byte offset helpers', () => {
  test('round-trips UTF-8 byte offsets for non-ASCII entity spans', () => {
    const text = 'Anna Müller lives in München.';
    const startIndex = text.indexOf('Müller');
    const endIndex = startIndex + 'Müller'.length;
    const start = stringIndexToByteOffset(text, startIndex);
    const end = stringIndexToByteOffset(text, endIndex);

    expect(byteLength('Müller')).toBe(7);
    expect(start).toBe(new TextEncoder().encode(text.slice(0, startIndex)).length);
    expect(byteOffsetToStringIndex(text, start)).toBe(startIndex);
    expect(byteOffsetToStringIndex(text, end)).toBe(endIndex);
    expect(sliceTextByByteOffsets(text, start, end)).toBe('Müller');
  });

  test('clamps offsets that land outside or inside a multibyte character', () => {
    const text = 'A😀B';
    const emojiStart = stringIndexToByteOffset(text, 1);

    expect(byteOffsetToStringIndex(text, -1)).toBe(0);
    expect(byteOffsetToStringIndex(text, 999)).toBe(text.length);
    expect(byteOffsetToStringIndex(text, emojiStart + 1)).toBe(3);
  });

  test('sliceTextByByteOffsets matches the per-offset reference at every byte boundary', () => {
    const text = 'A😀B Müller\r\nZ';
    const total = byteLength(text);
    for (let start = 0; start <= total; start++) {
      for (let end = 0; end <= total; end++) {
        expect(sliceTextByByteOffsets(text, start, end)).toBe(
          text.slice(byteOffsetToStringIndex(text, start), byteOffsetToStringIndex(text, end)),
        );
      }
    }
  });

  test('sliceTextByByteOffsets handles reversed and out-of-range offsets', () => {
    const text = 'Anna Müller';
    expect(sliceTextByByteOffsets(text, 8, 3)).toBe('');
    expect(sliceTextByByteOffsets(text, -5, 999)).toBe(text);
    expect(sliceTextByByteOffsets('', 0, 0)).toBe('');
  });

  test('maps UTF-16 indices to code points and back', () => {
    const text = 'A😀B Müller';
    const codePointLength = Array.from(text).length;

    expect(utf16IndexToCodePoint(text, 0)).toBe(0);
    expect(utf16IndexToCodePoint(text, 1)).toBe(1);
    // Mid-surrogate rounds to the end of the pair.
    expect(utf16IndexToCodePoint(text, 2)).toBe(2);
    expect(utf16IndexToCodePoint(text, 3)).toBe(2);
    expect(utf16IndexToCodePoint(text, text.length)).toBe(codePointLength);

    expect(codePointIndexToUtf16(text, 0)).toBe(0);
    expect(codePointIndexToUtf16(text, 1)).toBe(1);
    expect(codePointIndexToUtf16(text, 2)).toBe(3);
    expect(codePointIndexToUtf16(text, codePointLength)).toBe(text.length);
    expect(codePointIndexToUtf16(text, 999)).toBe(text.length);
  });
});
