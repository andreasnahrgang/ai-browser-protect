import { findVariantMatches, parsePlaceholder } from './placeholder-variants';

/** Internal: apply a set of variant matches as substitutions in
 *  apply-safe (left-to-right, non-overlapping) order. */
export function applyVariantMatches(
  text: string,
  knownEntries: Iterable<readonly [string, string] | [string, string]>,
  resolveOriginal: (canonical: string) => string | undefined,
): string {
  const knownPlaceholders: string[] = [];
  for (const entry of knownEntries) {
    const key = entry[0];
    if (parsePlaceholder(key)) knownPlaceholders.push(key);
  }
  if (knownPlaceholders.length === 0) return text;

  const matches = findVariantMatches(text, knownPlaceholders);
  if (matches.length === 0) return text;

  let result = '';
  let cursor = 0;
  for (const match of matches) {
    const original = resolveOriginal(match.canonical);
    if (original === undefined) continue;
    result += text.slice(cursor, match.start);
    result += original;
    cursor = match.end;
  }
  result += text.slice(cursor);
  return result;
}
