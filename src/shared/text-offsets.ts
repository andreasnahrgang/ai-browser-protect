const encoder = new TextEncoder();

export function byteLength(text: string): number {
  return encoder.encode(text).length;
}

export function stringIndexToByteOffset(text: string, stringIndex: number): number {
  return byteLength(text.slice(0, Math.max(0, stringIndex)));
}

export function byteOffsetToStringIndex(text: string, byteOffset: number): number {
  if (byteOffset <= 0) return 0;

  let bytesSeen = 0;
  let stringIndex = 0;

  for (const char of text) {
    if (bytesSeen === byteOffset) return stringIndex;

    const codePoint = char.codePointAt(0)!;
    const charByteLength =
      codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;

    bytesSeen += charByteLength;
    stringIndex += char.length;

    if (bytesSeen >= byteOffset) return stringIndex;
  }

  return text.length;
}

export function sliceTextByByteOffsets(text: string, start: number, end: number): string {
  // One forward pass resolves both offsets; the naive version walks the text
  // twice per span. Semantics match byteOffsetToStringIndex exactly, including
  // rounding a mid-character offset up to the end of that character.
  const startOffset = Math.max(0, start);
  const endOffset = Math.max(0, end);

  let bytesSeen = 0;
  let stringIndex = 0;
  let startIndex = startOffset === 0 ? 0 : -1;
  let endIndex = endOffset === 0 ? 0 : -1;

  for (const char of text) {
    if (startIndex === -1 && bytesSeen === startOffset) startIndex = stringIndex;
    if (endIndex === -1 && bytesSeen === endOffset) endIndex = stringIndex;
    if (startIndex !== -1 && endIndex !== -1) break;

    const codePoint = char.codePointAt(0)!;
    const charByteLength =
      codePoint <= 0x7f ? 1 : codePoint <= 0x7ff ? 2 : codePoint <= 0xffff ? 3 : 4;
    bytesSeen += charByteLength;
    stringIndex += char.length;

    if (startIndex === -1 && bytesSeen >= startOffset) startIndex = stringIndex;
    if (endIndex === -1 && bytesSeen >= endOffset) endIndex = stringIndex;
  }

  if (startIndex === -1) startIndex = text.length;
  if (endIndex === -1) endIndex = text.length;
  return text.slice(startIndex, endIndex);
}

/**
 * UTF-16 code-unit index → Unicode code-point index (Presidio/Python character
 * semantics). An index inside a surrogate pair counts the whole pair. Clamped
 * to the text length.
 */
export function utf16IndexToCodePoint(text: string, index: number): number {
  const clamped = Math.max(0, Math.min(index, text.length));
  let codePoints = 0;
  for (let i = 0; i < clamped; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) i += 1;
    codePoints += 1;
  }
  return codePoints;
}

/**
 * Unicode code-point index → UTF-16 code-unit index (JS string slicing).
 * Clamped to the text length.
 */
export function codePointIndexToUtf16(text: string, index: number): number {
  const target = Math.max(0, index);
  let codePoints = 0;
  let i = 0;
  while (i < text.length && codePoints < target) {
    i += text.codePointAt(i)! > 0xffff ? 2 : 1;
    codePoints += 1;
  }
  return i;
}
