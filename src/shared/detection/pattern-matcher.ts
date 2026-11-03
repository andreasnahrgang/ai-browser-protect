import { hasWordBoundary } from './placeholder/regex-utils';

export interface PatternMatch {
  start: number;
  end: number;
  text: string;
}

function buildRegex(pattern: string): RegExp {
  // Escape all regex special chars except *
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  // * expands to \w+ (word chars only — no cross-word matching)
  const source = escaped.replace(/\*/g, '\\w+');
  return new RegExp(source, 'gi');
}

/**
 * Find all whole-word, case-insensitive occurrences of `pattern` in `text`.
 * `*` in the pattern expands to one or more word characters (no spaces).
 * Boundary decisions come from the shared Unicode-aware rule so a match next
 * to a diacritic or non-Latin letter is rejected like a Latin one.
 */
export function matchPattern(text: string, pattern: string): PatternMatch[] {
  if (!pattern) return [];
  const regex = buildRegex(pattern);
  const results: PatternMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    if (m[0].length === 0) {
      // A zero-length match would otherwise report the same index forever.
      regex.lastIndex += 1;
      continue;
    }
    const start = m.index;
    const end = start + m[0].length;
    if (!hasWordBoundary(text, start, end)) continue;
    results.push({ start, end, text: m[0] });
  }
  return results;
}
