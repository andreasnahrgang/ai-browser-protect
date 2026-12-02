import { ReviewOverlay } from '../ui/overlay/overlay';
import { anonymize, anonymizeWithVault } from '../shared/anonymizer';
import type { EntityMap } from '../shared/entity-map';
import type { IdentityVaultData } from '../shared/identity-vault';
import { saveIdentityVault, VaultLockedError } from '../shared/identity-vault';
import { logFeedback, saveSettings } from '../shared/storage';
import { computeAdaptiveThresholds } from '../shared/feedback';
import { findConflictingPattern } from '../shared/list-conflicts';
import { resolveThreshold } from '../shared/sensitivity-resolver';
import type {
  AllowlistEntry,
  FeedbackEntry,
  PiiSpan,
  Settings,
} from '../shared/message-types';
import { NO_PII_INDICATOR_MS, CHIP_FADE_MS } from '../shared/constants';
import { touchVaultActivity } from '../shared/crypto/vault-activity';
import { prepareReviewSpans } from './review-spans';
import { makePreviewResolverFactory } from './preview-resolver';
import { showIndicator } from './page-indicator';
import { sendRuntimeMessageBestEffort } from './runtime-messaging';
import type { CanceledPasteDecision } from './paste-interceptor';

export type ReviewOverlayControllerDeps = {
  getSettings: () => Settings;
  setSettings: (settings: Settings) => void;
  getAdaptiveThresholds: () => Record<string, number>;
  setAdaptiveThresholds: (thresholds: Record<string, number>) => void;
  getEntityMap: () => EntityMap;
  setEntityMap: (map: EntityMap) => void;
  getIdentityVault: () => IdentityVaultData;
  setIdentityVault: (vault: IdentityVaultData) => void;
  getIdentityVaultLocked: () => boolean;
  setIdentityVaultLocked: (locked: boolean) => void;
  getSessionPlaceholders: () => Set<string>;
  /** Paste the original text, subject to the current enforcement mode. */
  pasteOriginal: (text: string, reasonCode: string) => Promise<boolean>;
  /** Paste the original after the cancel path already enforced policy. */
  pasteOriginalDirect: (text: string) => void;
  pasteAnonymized: (text: string) => void;
  /** Rebuild the resolvable scope and file the tokens this session just emitted. */
  onTokensEmitted: () => void;
  onCancel: () => Promise<CanceledPasteDecision>;
};

export type ReviewOverlayController = {
  show: (originalText: string, rawSpans: PiiSpan[], timings?: { totalMs: number }) => void;
};

export function createReviewOverlayController(
  deps: ReviewOverlayControllerDeps,
): ReviewOverlayController {
  function show(
    originalText: string,
    rawSpans: PiiSpan[],
    timings?: { totalMs: number },
  ): void {
    const settings = deps.getSettings();
    const spans = prepareReviewSpans(
      originalText,
      rawSpans,
      settings,
      deps.getAdaptiveThresholds(),
    );

    if (spans.length === 0) {
      // After filtering, nothing left — paste original.
      showIndicator('\u2713 No actionable personal data found', NO_PII_INDICATOR_MS);
      void deps.pasteOriginal(originalText, 'review-empty-confirm');
      return;
    }

    // Company-policy review enforcement: high-severity company matches stay
    // selected and cannot be deselected; managed policy can extend the lock
    // to medium. The global "paste original" escape is unchanged.
    const enforceSeverity = settings.companySecrets?.enforceSeverity ?? 'high';
    const lockedSpan = (span: PiiSpan) =>
      span.severity === 'high' || (enforceSeverity === 'medium' && span.severity === 'medium');

    const overlay = new ReviewOverlay(
      originalText,
      spans,
      {
        onConfirm: (approvedSpans: PiiSpan[]) => {
          if (approvedSpans.length === 0) {
            void deps.pasteOriginal(originalText, 'review-empty-confirm');
            return;
          }

          const current = deps.getSettings();
          let anonymizedText: string;

          if (current.identityVaultEnabled && !deps.getIdentityVaultLocked()) {
            // Vault path — looks up existing identities, creates new records
            // for first-time PII, writes back to storage so subsequent pastes
            // (in any provider, any session) see the same canonical replacements.
            const result = anonymizeWithVault(
              originalText,
              approvedSpans,
              deps.getIdentityVault(),
              current.defaultReplacementMode,
              deps.getEntityMap(),
            );
            deps.setEntityMap(result.entityMap);
            anonymizedText = result.text;
            deps.setIdentityVault(result.vaultData);
            // Persist vault asynchronously — paste should not block on it.
            saveIdentityVault(result.vaultData)
              .then(() => {
                void touchVaultActivity();
              })
              .catch((err) => {
                if (
                  err instanceof VaultLockedError
                  || (err as Error | undefined)?.name === 'VaultLockedError'
                ) {
                  deps.setIdentityVaultLocked(true);
                  showIndicator(
                    '🔒 Identity vault locked — this replacement was not saved',
                    NO_PII_INDICATOR_MS,
                  );
                  return;
                }
                console.error('[PG:content] vault save failed', err);
              });
          } else {
            // Legacy path: per-conversation EntityMap only.
            const result = anonymize(originalText, approvedSpans, deps.getEntityMap());
            deps.setEntityMap(result.entityMap);
            anonymizedText = result.text;
          }

          deps.pasteAnonymized(anonymizedText);

          // Record what this session put into the page. The map may also hold
          // entries restored from storage — on the shared "new chat" key those
          // can belong to another tab's draft — and those are not ours to
          // persist or file.
          for (const [replacement] of deps.getEntityMap().entries()) {
            if (anonymizedText.includes(replacement)) {
              deps.getSessionPlaceholders().add(replacement);
            }
          }

          // The ledger just grew, so what may be resolved on this page grew
          // with it — before anything has been written anywhere.
          deps.onTokensEmitted();

          showIndicator(
            `\u{1F512} ${approvedSpans.length} item(s) replaced`,
            CHIP_FADE_MS,
          );

          if (current.debug && timings) {
            console.log(
              `[PG:content] Detection: ${timings.totalMs}ms, anonymized ${approvedSpans.length} spans`,
            );
          }
        },

        onPasteOriginal: () => deps.pasteOriginal(originalText, 'review-paste-original'),

        onCancel: () => {
          void deps.onCancel().then((decision) => {
            if (decision === 'paste-original') {
              deps.pasteOriginalDirect(originalText);
            }
            if (deps.getSettings().debug) {
              console.log(
                `[PG:content] Overlay cancelled, ${decision === 'paste-original' ? 'original pasted' : 'nothing pasted'}`,
              );
            }
          });
        },

        onFeedback: (entry: FeedbackEntry) => {
          const current = deps.getSettings();
          logFeedback(entry);
          // Recompute adaptive thresholds in background.
          computeAdaptiveThresholds(current.minConfidence).then((t) => {
            deps.setAdaptiveThresholds(t);
          });

          if (current.debug) {
            console.log('[PG:content] Feedback logged:', entry.correctedType, entry.text);
          }
        },

        onAddToAllowlist: (text: string) => {
          const current = deps.getSettings();
          const conflict = findConflictingPattern(text, current.blocklist);
          if (conflict) {
            showIndicator(
              `\u26A0 "${conflict}" is on the blocklist. Remove it there before allowlisting.`,
              3000,
            );
            return;
          }

          const entry: AllowlistEntry = {
            pattern: text,
            scope: 'any',
            addedAt: Date.now(),
            source: 'detection',
          };
          const updated = [...current.allowlist, entry];
          deps.setSettings({ ...current, allowlist: updated });
          saveSettings({ allowlist: updated });
        },

        onEditDetails: (text: string) => {
          const url = chrome.runtime.getURL(`options/options.html?allowlist=${encodeURIComponent(text)}`);
          sendRuntimeMessageBestEffort({ type: 'OPEN_OPTIONS_PAGE', payload: { url } });
        },
      },
      (span: PiiSpan) => resolveThreshold(settings, span.entity_type),
      timings,
      settings.theme,
      settings.identityVaultEnabled
        ? makePreviewResolverFactory(deps.getIdentityVault(), settings.defaultReplacementMode)
        : undefined,
      lockedSpan,
    );

    overlay.show();
  }

  return { show };
}
