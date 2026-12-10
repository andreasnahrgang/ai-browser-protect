/**
 * Paste redaction: pasted text → the same text with typed placeholders.
 *
 * Pure (no `vscode`, no engine): the provider detects first and hands the
 * spans in. Original values are only used as placeholders map keys inside
 * placeholders.ts and never reach the returned edit content or metadata.
 */
import type { PiiSpan } from '../../src/shared/message-types';
import type { Utf16Span } from '../../mcp-server/src/findings';

import { placeholdersFor } from './placeholders';

export interface RedactedPaste {
  text: string;
  replaced: number;
}

/**
 * Replaces every span with its placeholder. Overlapping or out-of-range spans
 * are skipped (cursor guard), so the result is always valid text.
 */
export function redactedPasteText(
  text: string,
  spans: PiiSpan[],
  units: Utf16Span[]
): RedactedPaste {
  const placeholders = placeholdersFor(spans);
  const pieces: string[] = [];
  let cursor = 0;
  let replaced = 0;

  spans.forEach((_span, index) => {
    const at = units[index];
    const placeholder = placeholders[index];
    if (!at || placeholder === undefined) return;
    const start = Math.min(at.start, text.length);
    const end = Math.min(at.end, text.length);
    if (start < cursor || end <= start) return; // defensive: overlapping/empty span
    pieces.push(text.slice(cursor, start), placeholder);
    cursor = end;
    replaced += 1;
  });

  pieces.push(text.slice(cursor));
  return { text: pieces.join(''), replaced };
}
