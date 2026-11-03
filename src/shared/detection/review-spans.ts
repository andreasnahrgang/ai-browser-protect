import { filterByGroup } from './category-groups';
import { findCodeRegions } from './code-region-finder';
import { applyAdaptiveAdjustment, type AdaptiveThresholdAdjustments } from './feedback';
import { matchPattern } from './pattern-matcher';
import { resolveThreshold } from './sensitivity-resolver';
import { byteOffsetToStringIndex, stringIndexToByteOffset } from '../text-offsets';
import type { PiiSpan } from '../protocol/message-types';
import type { AllowlistEntry, BlocklistEntry, Settings } from '../protocol/settings-types';

/**
 * Filter spans whose full text is matched by any allowlist entry.
 * Matching is whole-word, case-insensitive, with * wildcard support.
 *
 * Internal first pass for {@link applyAllowlistToText}: callers must use the
 * text-aware version, which also catches entries split across spans.
 */
function applyAllowlist(spans: PiiSpan[], allowlist: AllowlistEntry[]): PiiSpan[] {
  if (allowlist.length === 0) return spans;
  return spans.filter((span) => {
    return !allowlist.some((entry) => {
      const matches = matchPattern(span.text, entry.pattern);
      return matches.some((m) => m.start === 0 && m.end === span.text.length);
    });
  });
}

/**
 * Filter spans covered by any allowlist entry matched against the original text.
 * This catches detector output that splits an allowlisted phrase into smaller
 * spans, e.g. "John" and "Doe" when "John Doe" is allowlisted.
 */
export function applyAllowlistToText(
  text: string,
  spans: PiiSpan[],
  allowlist: AllowlistEntry[],
): PiiSpan[] {
  if (allowlist.length === 0 || spans.length === 0) return spans;

  const allowlistedRanges = allowlist.flatMap((entry) =>
    matchPattern(text, entry.pattern).map((match) => ({
      start: stringIndexToByteOffset(text, match.start),
      end: stringIndexToByteOffset(text, match.end),
    })),
  );

  const allowlistFiltered = applyAllowlist(spans, allowlist);
  if (allowlistedRanges.length === 0) return allowlistFiltered;

  return allowlistFiltered.filter((span) => {
    return !allowlistedRanges.some((range) => range.start <= span.start && range.end >= span.end);
  });
}

/**
 * Inject synthetic spans for each blocklist match that no detector already produced.
 * Injected spans get score 1.0 and source 'manual'. Blocklist wins on conflict with
 * the allowlist because this function is called after applyAllowlist — allowlist-suppressed
 * spans are not in `spans`, so blocklist re-injects them.
 */
export function injectBlocklistSpans(
  text: string,
  spans: PiiSpan[],
  blocklist: BlocklistEntry[],
): PiiSpan[] {
  if (blocklist.length === 0) return spans;
  const result = [...spans];
  for (const entry of blocklist) {
    const matches = matchPattern(text, entry.pattern);
    for (const match of matches) {
      // matchPattern reports UTF-16 string indices; PiiSpan.start/end are
      // UTF-8 byte offsets like every other span in the pipeline.
      const start = stringIndexToByteOffset(text, match.start);
      const end = stringIndexToByteOffset(text, match.end);
      const alreadyCovered = result.some((s) => s.start === start && s.end === end);
      if (alreadyCovered) continue;
      result.push({
        start,
        end,
        entity_type: entry.scope === 'any' ? 'MISC' : entry.scope,
        score: 1.0,
        text: match.text,
        source: 'manual',
      });
    }
  }
  return result;
}

function tagCodeBlockSpans(spans: PiiSpan[], text: string): PiiSpan[] {
  const regions = findCodeRegions(text);
  if (regions.length === 0) return spans;
  return spans.map((span) => {
    const charIdx = byteOffsetToStringIndex(text, span.start);
    const inCode = regions.some((r) => charIdx >= r.start && charIdx < r.end);
    return inCode ? { ...span, inCodeBlock: true } : span;
  });
}

export function prepareReviewSpans(
  originalText: string,
  rawSpans: PiiSpan[],
  settings: Settings,
  adaptiveAdjustments: AdaptiveThresholdAdjustments,
): PiiSpan[] {
  // A span must cover text: zero-width or inverted offsets would replace an
  // empty region and still create a mapping. Detection results are validated
  // at the message boundary, but this is also reachable with caller-supplied
  // spans, so the invariant is enforced here too.
  const wellFormed = rawSpans.filter((span) => span.end > span.start);
  const groupFiltered = filterByGroup(wellFormed, settings.groupsEnabled);
  let spans = applyAllowlistToText(originalText, groupFiltered, settings.allowlist);
  spans = spans.filter((span) => {
    const threshold = applyAdaptiveAdjustment(
      resolveThreshold(settings, span.entity_type),
      adaptiveAdjustments[span.entity_type],
    );
    return span.score >= threshold;
  });
  spans = injectBlocklistSpans(originalText, spans, settings.blocklist);

  return settings.skipCodeBlocks ? tagCodeBlockSpans(spans, originalText) : spans;
}
