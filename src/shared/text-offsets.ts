// Constructed on first use, not at module load: the offset helpers are pure
// string math until they need UTF-8 bytes, and importing them must not depend
// on TextEncoder already existing in the realm (jsdom needs it polyfilled).
let encoder: TextEncoder | null = null;

export function byteLength(text: string): number {
  encoder ??= new TextEncoder();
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
  return text.slice(byteOffsetToStringIndex(text, start), byteOffsetToStringIndex(text, end));
}
