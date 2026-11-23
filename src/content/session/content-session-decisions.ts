/**
 * Privacy Guardrail — Content Session Decisions
 *
 * The product rules behind a paste review, kept free of page and chrome
 * wiring so each one is testable without a live chat page: what an approved
 * selection does with the text, and what an explicit scan cancel means.
 */

import type { AnonymizeResult } from '../../shared/detection/placeholder/anonymizer';
import { templatedReplacement } from '../../shared/detection/placeholder/anonymizer';
import {
  type IdentityVaultData,
  allocateReplacement,
  commitAllocation,
  findRecord,
  activeReplacement,
  normalizeKey,
} from '../../shared/persistence/identity-vault';
import type { EntityMap } from '../../shared/detection/placeholder/entity-map';
import type { PreviewResolverFactory } from '../ui/overlay/overlay-render';
import type { CancelDecisionDialogResult } from '../ui/cancel-decision-dialog';
import { CHIP_FADE_MS, NO_PII_INDICATOR_MS } from '../constants';
import type { DetectionTimings, PiiSpan } from '../../shared/protocol/message-types';
import type {
  CancelDecision,
  CancelDetectionBehavior,
  ReplacementMode,
  Settings,
} from '../../shared/protocol/settings-types';

import { createDebugLogger } from '../../shared/logging';

// --- Review overlay integration ---

/**
 * Build a preview-only resolver that mirrors what the confirm path would
 * emit, without mutating the live vault or EntityMap. Existing vault
 * records keep their stored replacementMode; new identities are numbered
 * by the shared allocator against a scratch copy of the counters. The
 * factory returns a fresh resolver with per-pass dedup state, so each call
 * to `buildPreview` starts clean.
 */
export function makePreviewResolverFactory(
  vault: IdentityVaultData | null,
  entityMap: EntityMap,
  defaultMode: ReplacementMode,
): PreviewResolverFactory {
  return () => {
    const seen = new Map<string, string>();
    const pending = vault ? { ...vault.counters } : entityMap.countersSnapshot();
    return (span) => {
      const templated = templatedReplacement(span);
      if (templated !== null) return templated;
      if (vault) {
        const existing = findRecord(vault, span.text, span.entity_type);
        if (existing) return activeReplacement(existing);
      }
      // Vault records are keyed by type + normalised text; the legacy
      // EntityMap dedupes by exact text alone.
      const key = vault ? `${span.entity_type}|${normalizeKey(span.text)}` : span.text;
      const cached = seen.get(key);
      if (cached) return cached;
      const allocation = allocateReplacement(
        pending,
        span.entity_type,
        vault ? defaultMode : 'placeholder',
      );
      commitAllocation(pending, span.entity_type, allocation);
      seen.set(key, allocation.emitted);
      return allocation.emitted;
    };
  };
}

/**
 * Ports the confirm handler needs from the live session.
 *
 * The handler itself is extracted (rather than living inline in the overlay
 * callback) so the decision — vault vs. legacy anonymization, what gets
 * persisted, what reaches the composer — is testable without a page.
 */
export interface ConfirmPasteDeps {
  insertText(text: string): void;
  showIndicator(text: string, durationMs: number): void;
  /** Vault-backed pass; it adopts the entity map it produces. */
  anonymizePaste(
    text: string,
    spans: PiiSpan[],
    mode: ReplacementMode,
  ): Pick<AnonymizeResult, 'text' | 'replacements'>;
  /** Vault-off pass against this session's entity map; it adopts what it produces. */
  anonymizeWithEntityMap(
    text: string,
    spans: PiiSpan[],
  ): Pick<AnonymizeResult, 'text' | 'replacements'>;
  /** Record the tokens this pass applied, one per span. */
  noteEmittedReplacements(replacements: readonly string[]): void;
  /** Recompute the resolved scope, then update the banners that present it. */
  refreshScopeSurface(): void;
  persistEmittedReplacements(): Promise<void>;
  warn(message: string, error: unknown): void;
}

/**
 * Apply an approved review selection: anonymize through the vault or the
 * per-conversation EntityMap, hand the text to the composer, and record what
 * this session emitted before filing it.
 */
export function confirmReviewSelection(
  originalText: string,
  spans: PiiSpan[],
  settings: Pick<Settings, 'identityVaultEnabled' | 'defaultReplacementMode' | 'debug'>,
  timings: DetectionTimings | undefined,
  deps: ConfirmPasteDeps,
): void {
  // Approving a review that ends up with nothing selected is the same as
  // choosing "paste original" — never anonymize an empty set.
  if (spans.length === 0) {
    deps.insertText(originalText);
    return;
  }

  let result: Pick<AnonymizeResult, 'text' | 'replacements'>;
  if (settings.identityVaultEnabled) {
    // Vault path — looks up existing identities, creates new records for
    // first-time PII, and persists what this pass touched, so subsequent
    // pastes (in any provider, any session) see the same replacements.
    result = deps.anonymizePaste(originalText, spans, settings.defaultReplacementMode);
  } else {
    // Vault-off path: per-conversation EntityMap only. The manager owns that
    // map and adopts the one this pass produced.
    result = deps.anonymizeWithEntityMap(originalText, spans);
  }

  deps.insertText(result.text);

  // Record what this session put into the page. The map may also hold entries
  // restored from storage — on the shared "new chat" key those can belong to
  // another tab's draft — and those are not ours to persist or file. The
  // applied list says exactly which replacements this pass emitted; searching
  // the rendered text would also match a token that merely occurs inside
  // another replacement.
  deps.noteEmittedReplacements(result.replacements);

  // The emitted replacements just grew, so what may be resolved on this page
  // grew with it — before anything has been written anywhere.
  deps.refreshScopeSurface();
  deps.persistEmittedReplacements().catch((err) => {
    deps.warn('token filing failed', err);
  });

  deps.showIndicator(`\u{1F512} ${spans.length} item(s) replaced`, CHIP_FADE_MS);

  if (timings) {
    createDebugLogger('PG:content', () => settings.debug).debug(
      `Detection: ${timings.totalMs}ms, anonymized ${spans.length} spans`,
    );
  }
}

/** Ports the explicit-cancel policy needs from the live session. */
export interface ExplicitCancelDeps {
  showDecision(theme: Settings['theme']): Promise<CancelDecisionDialogResult>;
  saveBehavior(behavior: CancelDetectionBehavior): Promise<boolean>;
  rememberBehavior(behavior: CancelDetectionBehavior): void;
  showIndicator(text: string, durationMs: number): void;
}

function showCancelOutcome(
  decision: CancelDecision,
  deps: Pick<ExplicitCancelDeps, 'showIndicator'>,
): void {
  deps.showIndicator(
    decision === 'paste-original'
      ? '⚠ Pasted without checking'
      : 'Detection canceled — nothing pasted',
    NO_PII_INDICATOR_MS,
  );
}

/**
 * Decide what an explicit scan cancel does for this session: honor a
 * remembered behavior, otherwise ask and optionally persist the answer.
 */
export async function resolveExplicitScanCancel(
  behavior: CancelDetectionBehavior,
  theme: Settings['theme'],
  deps: ExplicitCancelDeps,
): Promise<CancelDecision> {
  if (behavior !== 'ask') {
    showCancelOutcome(behavior, deps);
    return behavior;
  }

  const result = await deps.showDecision(theme);
  if (result.remember && !result.dismissed) {
    // Every dialog choice is already a behavior the runtime list admits, so
    // remembering one is an assignment rather than a map a new choice could miss.
    const nextBehavior: CancelDetectionBehavior = result.decision;
    if (await deps.saveBehavior(nextBehavior)) deps.rememberBehavior(nextBehavior);
  }

  showCancelOutcome(result.decision, deps);
  return result.decision;
}
