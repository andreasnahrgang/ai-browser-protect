/**
 * Privacy Guardrail — Regex / text-shape helpers (shared)
 *
 * Tiny pure utilities shared by the placeholder pipeline (variant matcher,
 * resolver) and NER span post-processing so the regex-escaping rules and the
 * word-boundary semantics exist exactly once. No I/O, no DOM.
 */

/** Escape regex special characters in user-supplied strings before
 *  weaving them into a regex literal. Without this, a synthetic value
 *  containing punctuation would compile into an invalid pattern. */
export function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Unicode-aware word-character predicate: letters of any script, digits,
 *  and `_`. Used for boundary decisions around variant matches and
 *  synthetic substitutions. */
export const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

export function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD_CHAR_RE.test(ch);
}

/** Token-character predicate for NER span post-processing: a word character
 *  or `-`. Word-piece tokenizers keep hyphens inside a token (`Jean-Pierre`),
 *  so expanding a partial span must cross them. Placeholder boundaries use
 *  {@link isWordChar} instead, where `-` delimits. */
export const TOKEN_CHAR_RE = /[\p{L}\p{N}_-]/u;

export function isTokenCharacter(ch: string | undefined): boolean {
  return ch !== undefined && TOKEN_CHAR_RE.test(ch);
}

/**
 * Whole-word boundary check for a `[start, end)` region on both sides.
 * `\b` is deliberately avoided: it is ASCII-only and mishandles diacritics
 * and CJK scripts. The needle itself may begin/end with a non-word
 * character (e.g. an IBAN with embedded spaces); in that case we accept any
 * surrounding char — the visible boundary is real already.
 */
export function hasWordBoundary(haystack: string, start: number, end: number): boolean {
  const before = start === 0 ? '' : haystack[start - 1];
  const after = end >= haystack.length ? '' : haystack[end];
  const startBoundary = !before || !isWordChar(before) || !isWordChar(haystack[start]);
  const endBoundary = !after || !isWordChar(after) || !isWordChar(haystack[end - 1]);
  return startBoundary && endBoundary;
}
