/**
 * Offset math for VS Code ranges.
 *
 * Both sides count UTF-16 code units (JS strings on one side, the editor's
 * positions on the other), so no conversion is needed — only line/character
 * bookkeeping and clamping. Kept pure so it can be tested without the editor.
 */

export interface OffsetSpan {
  start: number;
  end: number;
}

export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

function clampOffset(offset: number, length: number): number {
  if (!Number.isFinite(offset) || offset < 0) return 0;
  return offset > length ? length : Math.floor(offset);
}

function positionAt(text: string, offset: number): Position {
  let line = 0;
  let lineStart = 0;
  for (let nl = text.indexOf('\n'); nl !== -1 && nl < offset; nl = text.indexOf('\n', nl + 1)) {
    line += 1;
    lineStart = nl + 1;
  }
  return { line, character: offset - lineStart };
}

/** UTF-16 span → range. Out-of-bounds offsets are clamped, end never precedes start. */
export function offsetsToRange(text: string, span: OffsetSpan): Range {
  const start = clampOffset(span.start, text.length);
  const end = clampOffset(Math.max(span.end, start), text.length);
  return { start: positionAt(text, start), end: positionAt(text, end) };
}
