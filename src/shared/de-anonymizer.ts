import { EntityMap } from './entity-map';
import { PLACEHOLDER_REGEX } from './constants';
import { applyVariantMatches } from './de-anonymizer-variants';

/**
 * De-anonymize text by replacing placeholders with their original values.
 *
 * Two passes: first the strict-canonical pass (cheap regex, exact match),
 * then a tolerant variant pass that catches the common LLM-mangling forms
 * (`PERSON 1`, `[person_1]`, dropped brackets, etc.) gated against the
 * entity map's known placeholders. See
 * `docs/prd-placeholder-restoration-robustness.md`.
 *
 * @param text - Text containing placeholders like [PERSON_1], [EMAIL_1]
 * @param entityMap - The entity map containing placeholder → original mappings
 * @returns The de-anonymized text with original values restored
 */
export function deAnonymize(text: string, entityMap: EntityMap): string {
  // Pass 1 — strict canonical. Self-delimiting; no boundary check needed.
  const working = text.replace(PLACEHOLDER_REGEX, (match) => {
    const original = entityMap.getOriginal(match);
    return original !== undefined ? original : match;
  });

  // Pass 2 — mangled placeholders, gated by the known canonical set so
  // arbitrary all-caps tokens are never touched.
  return applyVariantMatches(working, entityMap.entries(), (canonical) =>
    entityMap.getOriginal(canonical),
  );
}

/**
 * Find all placeholders present in a text.
 * Returns an array of placeholder strings found.
 *
 * Strict canonical-only: callers who want a fast canonical-form check
 * still have one. Use `findVariantMatches` from `placeholder-variants`
 * for tolerant matching.
 */
export function findPlaceholders(text: string): string[] {
  const matches: string[] = [];
  let match: RegExpExecArray | null;
  const regex = new RegExp(PLACEHOLDER_REGEX.source, 'g');
  while ((match = regex.exec(text)) !== null) {
    matches.push(match[0]);
  }
  return matches;
}

/**
 * Check if a text contains any placeholders.
 *
 * Strict canonical-only — see `findPlaceholders`.
 */
export function hasPlaceholders(text: string): boolean {
  const regex = new RegExp(PLACEHOLDER_REGEX.source);
  return regex.test(text);
}

/** Re-export for callers that want direct access to the variant matcher
 *  (used by the de-anon banner). */
export { findVariantMatches } from './placeholder-variants';
export type { VariantMatch } from './placeholder-variants';
export { deAnonymizeWithVault, hasReversibleContent } from './de-anonymizer-vault';
