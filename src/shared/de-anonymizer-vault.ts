import { PLACEHOLDER_REGEX } from './constants';
import type { IdentityVaultData } from './identity-vault';
import { escapeRegExp, findVariantMatches, hasWordBoundary } from './placeholder-variants';
import { applyVariantMatches } from './de-anonymizer-variants';

/**
 * Vault-aware de-anonymisation. Reverses both placeholders ([PERSON_1])
 * and synthetic values ("Jordan Park") back to the original text the
 * user pasted. Synthetic substrings are matched on whole-word boundaries
 * (Unicode-aware) to minimise the chance of accidentally substituting
 * unrelated occurrences in the LLM's response.
 *
 * Records whose `replacementMode` differs from what actually appears in
 * the response are still resolved — both the placeholder and the
 * synthetic of every record are valid reverse-keys so the user can flip
 * modes mid-conversation without losing the round-trip.
 *
 * Pass order:
 *   1. Strict canonical placeholder substitution.
 *   2. Mangled-placeholder pass (variant matcher gated by the known set).
 *   3. Synthetic-value substitution (whole-word, Unicode-aware).
 */
export function deAnonymizeWithVault(
  text: string,
  vaultData: IdentityVaultData,
): string {
  // Pass 1 — strict canonical placeholder substitution.
  let working = text.replace(PLACEHOLDER_REGEX, (match) => {
    const record = vaultData.records.find((r) => r.placeholder === match);
    return record ? record.originalText : match;
  });

  // Pass 2 — mangled-placeholder substitution. Only canonical placeholder
  // keys are sourced; synthetic values are handled in pass 3.
  working = applyVariantMatches(
    working,
    vaultData.records.map((r) => [r.placeholder, r.originalText] as const),
    (canonical) =>
      vaultData.records.find((r) => r.placeholder === canonical)?.originalText,
  );

  // Pass 3 — synthetic substitution. Walk records sorted by descending
  // length so that "Jordan Park" is matched before "Jordan" (avoiding
  // partial substitutions when both happen to be in the vault).
  const syntheticRecords = vaultData.records
    .filter((r) => r.syntheticValue.length > 0)
    .sort((a, b) => b.syntheticValue.length - a.syntheticValue.length);

  for (const record of syntheticRecords) {
    const needle = record.syntheticValue;
    const escaped = escapeRegExp(needle);
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- the needle is escaped with escapeRegExp before RegExp is built
    const re = new RegExp(escaped, 'g');
    let result = '';
    let cursor = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(working)) !== null) {
      const start = m.index;
      const end = start + needle.length;
      if (!hasWordBoundary(working, start, end)) {
        // Skip — it's a substring of a longer word.
        continue;
      }
      result += working.slice(cursor, start);
      result += record.originalText;
      cursor = end;
      // Important: continue scanning past the inserted original (which
      // may itself contain characters of `needle`). We re-anchor.
      re.lastIndex = end;
    }
    result += working.slice(cursor);
    working = result;
  }

  return working;
}

/** Returns true when the text contains any reversible placeholder OR any
 *  known synthetic value from the vault. Used by the response observer
 *  to decide whether to attach the de-anon banner. Tolerant of mangled
 *  placeholder forms — see `placeholder-variants`. */
export function hasReversibleContent(
  text: string,
  vaultData: IdentityVaultData,
): boolean {
  const knownPlaceholders = vaultData.records.map((r) => r.placeholder);
  if (findVariantMatches(text, knownPlaceholders).length > 0) return true;
  for (const record of vaultData.records) {
    if (record.syntheticValue && text.includes(record.syntheticValue)) {
      // We accept a coarse check here; full whole-word evaluation
      // happens during actual reversal.
      return true;
    }
  }
  return false;
}
