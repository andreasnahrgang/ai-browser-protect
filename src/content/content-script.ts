/**
 * Privacy Guardrail — Content Script
 *
 * Injected into curated LLM chat pages. Orchestrates:
 * 1. Paste interception → WASM detection → review overlay → anonymized insert
 * 2. Response observation → de-anonymization banner → reveal/hide toggle
 * 3. Feedback logging → adaptive threshold computation
 */

import type { SiteAdapter } from './site-adapters/adapter-interface';
import { ChatGptAdapter } from './site-adapters/chatgpt-adapter';
import { ClaudeAdapter } from './site-adapters/claude-adapter';
import { GeminiAdapter } from './site-adapters/gemini-adapter';
import { GenericAdapter } from './site-adapters/generic-adapter';
import { PasteInterceptor } from './paste-interceptor';
import { sendRuntimeMessageBestEffort } from './runtime-messaging';
import { StatusCoordinator } from './status-activity';
import { ResponseObserver } from './response-observer';
import { ConversationScopeManager } from './conversation-scope-manager';
import { ClipboardInterceptor } from './clipboard-interceptor';
import { ReviewOverlay } from '../ui/overlay/overlay';
import { ScanningIndicator } from '../ui/scanning-indicator/scanning-indicator';
import { CancelDecisionDialog } from '../ui/cancel-decision-dialog/cancel-decision-dialog';
import { PageStatusChip } from '../ui/page-status-chip/page-status-chip';
import { SYSTEM_CHECK_STORAGE_KEY } from '../shared/system-check-storage';
import { anonymize, anonymizeWithVault } from '../shared/anonymizer';
import {
  loadSettings,
  saveSettings,
  logFeedback,
  SETTINGS_KEY,
  type ConversationRecord,
} from '../shared/storage';
import { findConflictingPattern } from '../shared/list-conflicts';
import {
  type IdentityVaultData,
  type ReplacementMode,
  loadIdentityVault,
  saveIdentityVault,
  findRecord,
  activeReplacement,
  normalizeKey,
  VAULT_STORAGE_KEY,
} from '../shared/identity-vault';
import { placeholder as makePlaceholder } from '../shared/constants';
import { generateSyntheticValue, supportsSynthetic } from '../shared/synthetic-pool';
import type { PreviewResolverFactory } from '../ui/overlay/overlay';
import { computeAdaptiveThresholds } from '../shared/feedback';
import { prepareReviewSpans } from './review-spans';
import { resolveThreshold } from '../shared/sensitivity-resolver';
import {
  CONVERSATION_URL_POLL_MS,
  NO_PII_INDICATOR_MS,
  RESPONSE_DEBOUNCE_MS,
  CHIP_FADE_MS,
} from '../shared/constants';
import type {
  PiiSpan,
  FeedbackEntry,
  Settings,
  AllowlistEntry,
  CancelDetectionBehavior,
  SystemCompatibilityStatus,
} from '../shared/message-types';

// --- Adapter selection ---

function selectAdapter(): SiteAdapter {
  const host = window.location.hostname;
  if (host.includes('chatgpt.com') || host.includes('chat.openai.com')) {
    return new ChatGptAdapter();
  }
  if (host.includes('claude.ai')) {
    return new ClaudeAdapter();
  }
  if (host.includes('gemini.google.com')) {
    return new GeminiAdapter();
  }
  return new GenericAdapter();
}

// --- State ---

const adapter = selectAdapter();
let settings: Settings;
let adaptiveThresholds: Record<string, number> = {};
let scanningIndicator: ScanningIndicator | null = null;
let pageStatusChip: PageStatusChip | null = null;
let releasePasteInterceptor: (() => void) | null = null;
const pasteInterceptorReady = new Promise<void>((resolve) => {
  releasePasteInterceptor = resolve;
});
// --- Status + activity orchestration ---
// Delegates to StatusCoordinator (see status-activity.ts). The coordinator
// is created here because its deps (chip, indicator) live in this module;
// all its own state (composer match, cached statuses, heartbeat timing)
// lives in the class.

const statusActivity = new StatusCoordinator({
  getSettings: () => settings,
  getChip: () => pageStatusChip,
  showIndicator,
});

function showIndicator(text: string, durationMs: number): void {
  const existing = document.getElementById('pg-indicator');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.id = 'pg-indicator';
  el.textContent = text;
  // Theme-aware palette: dark uses the deep navy pill, light uses a flat
  // white pill with a subtle border. Falls back to the dark style when
  // settings haven't been loaded yet (very first paste at init time).
  const isLight = settings?.theme === 'light';
  const background = isLight ? '#ffffff' : '#1a1a2e';
  const color = isLight ? '#1f2933' : '#e0e0e0';
  const border = isLight ? '1px solid #e4e6eb' : 'none';
  const shadow = isLight ? '0 1px 4px rgba(15, 23, 42, 0.08)' : '0 2px 12px rgba(0,0,0,0.3)';
  el.style.cssText = `
    position: fixed; bottom: 80px; left: 50%; transform: translateX(-50%);
    background: ${background}; color: ${color}; padding: 8px 16px;
    border: ${border};
    border-radius: 8px; font-size: 13px; z-index: 2147483646;
    box-shadow: ${shadow}; font-family: system-ui, sans-serif;
    transition: opacity 0.3s; pointer-events: none;
  `;
  document.body.appendChild(el);

  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, durationMs);
}

// --- Conversation scope + banners ---
// Delegates to ConversationScopeManager (see conversation-scope-manager.ts):
// entity map, identity vault copy, conversation ledger, scope, and the
// de-anonymization banners all live there.

const conversationScope = new ConversationScopeManager({
  adapter,
  getSettings: () => settings,
});

function waitForDocumentBody(): Promise<void> {
  if (document.body) return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });
}

// --- Review overlay integration ---

/**
 * Build a preview-only resolver that mirrors what `anonymizeWithVault`
 * would emit, without mutating the live vault. Records already in the
 * vault use their stored replacementMode; new identities follow the
 * current global default. The factory returns a fresh resolver with per-
 * pass dedup state, so each call to `buildPreview` starts clean.
 */
function makePreviewResolverFactory(
  vault: IdentityVaultData,
  defaultMode: ReplacementMode,
): PreviewResolverFactory {
  return () => {
    const seen = new Map<string, string>();
    const pendingByType = new Map<string, number>();
    return (span) => {
      const existing = findRecord(vault, span.text, span.entity_type);
      if (existing) return activeReplacement(existing, defaultMode);
      const key = `${span.entity_type}|${normalizeKey(span.text)}`;
      const cached = seen.get(key);
      if (cached) return cached;
      const baseCounter = vault.counters[span.entity_type] ?? 0;
      const offset = pendingByType.get(span.entity_type) ?? 0;
      pendingByType.set(span.entity_type, offset + 1);
      const idx = baseCounter + offset + 1;
      const ph = makePlaceholder(span.entity_type, idx);
      const synth = supportsSynthetic(span.entity_type)
        ? generateSyntheticValue(span.entity_type, baseCounter + offset)
        : null;
      const rendered = defaultMode === 'synthetic' && synth ? synth : ph;
      seen.set(key, rendered);
      return rendered;
    };
  };
}

function showReviewOverlay(
  originalText: string,
  rawSpans: PiiSpan[],
  timings?: { totalMs: number },
): void {
  const spans = prepareReviewSpans(originalText, rawSpans, settings, adaptiveThresholds);

  if (spans.length === 0) {
    // After filtering, nothing left — paste original
    showIndicator('\u2713 No actionable personal data found', NO_PII_INDICATOR_MS);
    interceptor.pasteOriginal(originalText);
    return;
  }

  const overlay = new ReviewOverlay(
    originalText,
    spans,
    {
      onConfirm: (approvedSpans: PiiSpan[]) => {
        if (approvedSpans.length === 0) {
          interceptor.pasteOriginal(originalText);
          return;
        }

        let anonymizedText: string;

        if (settings.identityVaultEnabled) {
          // Vault path — looks up existing identities, creates new
          // records for first-time PII, writes back to storage so
          // subsequent pastes (in any provider, any session) see the
          // same canonical replacements.
          const result = anonymizeWithVault(
            originalText,
            approvedSpans,
            conversationScope.getIdentityVault(),
            settings.defaultReplacementMode,
            conversationScope.getEntityMap(),
          );
          conversationScope.setEntityMap(result.entityMap);
          anonymizedText = result.text;
          conversationScope.setIdentityVault(result.vaultData);
          // Persist vault asynchronously — paste should not block on it.
          saveIdentityVault(conversationScope.getIdentityVault()).catch((err) =>
            console.error('[PG:content] vault save failed', err),
          );
        } else {
          // Legacy path: per-conversation EntityMap only.
          const result = anonymize(originalText, approvedSpans, conversationScope.getEntityMap());
          conversationScope.setEntityMap(result.entityMap);
          anonymizedText = result.text;
        }

        interceptor.pasteAnonymized(anonymizedText);

        // Record what this session put into the page. The map may also hold
        // entries restored from storage — on the shared "new chat" key those
        // can belong to another tab's draft — and those are not ours to
        // persist or file.
        conversationScope.noteEmittedPlaceholders(anonymizedText);

        // The ledger just grew, so what may be resolved on this page grew
        // with it — before anything has been written anywhere.
        conversationScope.rebuildScope();
        void conversationScope
          .recordEmittedTokens()
          .catch((err) => console.warn('[PG:content] token filing failed', err));

        showIndicator(`\u{1F512} ${approvedSpans.length} item(s) replaced`, CHIP_FADE_MS);

        if (settings.debug && timings) {
          console.log(
            `[PG:content] Detection: ${timings.totalMs}ms, anonymized ${approvedSpans.length} spans`,
          );
        }
      },

      onPasteOriginal: () => {
        interceptor.pasteOriginal(originalText);
      },

      onCancel: () => {
        void chooseAfterExplicitScanCancel().then((decision) => {
          if (decision === 'paste-original') {
            interceptor.pasteOriginal(originalText);
          }
          if (settings.debug) {
            console.log(
              `[PG:content] Overlay cancelled, ${decision === 'paste-original' ? 'original pasted' : 'nothing pasted'}`,
            );
          }
        });
      },

      onFeedback: (entry: FeedbackEntry) => {
        logFeedback(entry);
        // Recompute adaptive thresholds in background
        computeAdaptiveThresholds(settings.minConfidence).then((t) => {
          adaptiveThresholds = t;
        });

        if (settings.debug) {
          console.log('[PG:content] Feedback logged:', entry.correctedType, entry.text);
        }
      },

      onAddToAllowlist: (text: string) => {
        const conflict = findConflictingPattern(text, settings.blocklist);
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
        const updated = [...settings.allowlist, entry];
        settings = { ...settings, allowlist: updated };
        saveSettings({ allowlist: updated });
      },

      onEditDetails: (text: string) => {
        const url = chrome.runtime.getURL(
          `options/options.html?allowlist=${encodeURIComponent(text)}`,
        );
        sendRuntimeMessageBestEffort({ type: 'OPEN_OPTIONS_PAGE', payload: { url } });
      },
    },
    (span: PiiSpan) => resolveThreshold(settings, span.entity_type),
    timings,
    settings.theme,
    settings.identityVaultEnabled
      ? makePreviewResolverFactory(
          conversationScope.getIdentityVault(),
          settings.defaultReplacementMode,
        )
      : undefined,
  );

  overlay.show();
}

// --- Paste interceptor ---

async function chooseAfterExplicitScanCancel(): Promise<'paste-original' | 'drop'> {
  const behavior: CancelDetectionBehavior = settings?.cancelDetectionBehavior ?? 'ask';

  if (behavior === 'paste-original') {
    showIndicator('⚠ Pasted without checking', NO_PII_INDICATOR_MS);
    return 'paste-original';
  }

  if (behavior === 'drop') {
    showIndicator('Detection canceled — nothing pasted', NO_PII_INDICATOR_MS);
    return 'drop';
  }

  const result = await new CancelDecisionDialog(settings?.theme ?? 'dark').show();
  if (result.remember && !result.dismissed) {
    const nextBehavior: CancelDetectionBehavior =
      result.decision === 'paste-original' ? 'paste-original' : 'drop';
    await saveSettings({ cancelDetectionBehavior: nextBehavior });
    settings = { ...settings, cancelDetectionBehavior: nextBehavior };
  }

  if (result.decision === 'paste-original') {
    showIndicator('⚠ Pasted without checking', NO_PII_INDICATOR_MS);
  } else {
    showIndicator('Detection canceled — nothing pasted', NO_PII_INDICATOR_MS);
  }

  return result.decision;
}

const interceptor = new PasteInterceptor(
  adapter,
  {
    onAnalyzing: () => {
      scanningIndicator?.stop();
      scanningIndicator = new ScanningIndicator(settings.theme, () => {
        interceptor.cancelActiveDetection();
      });
      scanningIndicator.start();
    },

    onNoPii: (text) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      showIndicator('\u2713 No personal data found', NO_PII_INDICATOR_MS);
      interceptor.pasteOriginal(text);
    },

    onPiiDetected: (text, spans, timings) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      showReviewOverlay(text, spans, timings);
    },

    onError: (error) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      showIndicator(`\u26A0 Privacy Guardrail error: ${error}`, 3000);
    },

    onCanceled: (explicitUserCancel) => {
      scanningIndicator?.stop();
      scanningIndicator = null;
      if (!explicitUserCancel) {
        showIndicator('Detection canceled', NO_PII_INDICATOR_MS);
      }
    },

    onExplicitCancelDecision: async () => chooseAfterExplicitScanCancel(),

    onComposerLookup: (match) => statusActivity.reportComposerLookup(match),
  },
  {
    waitForReady: () => pasteInterceptorReady,
  },
);

// Register synchronously at document_start so page scripts cannot win the
// capture-phase race while this content script restores local state.
interceptor.start();

// --- Response observer with de-anonymization banners ---

const responseObserver = new ResponseObserver(adapter, {
  onResponseWithPlaceholders: (element) => {
    // Resolved against the scope in memory rather than a fresh storage read:
    // the banner holds the resolver and asks again, so there is nothing to
    // wait for here and nothing to go stale.
    if (conversationScope.attachBanner(element, true) && settings.debug) {
      console.log('[PG:content] De-anonymization banner attached to response');
    }
  },
  hasKnownSynthetic: (text) => {
    if (!settings.identityVaultEnabled) return false;
    for (const record of conversationScope.getIdentityVault().records) {
      if (record.syntheticValue && text.includes(record.syntheticValue)) {
        return true;
      }
    }
    return false;
  },
});

// --- Clipboard interceptor (toast-based de-anonymization) ---

const clipboardInterceptor = new ClipboardInterceptor({
  resolve: async (text: string) => conversationScope.resolveClipboard(text),
});

// --- Settings listener ---

/**
 * Apply a settings change from either the SETTINGS_UPDATED broadcast or the
 * pg_settings storage event.
 *
 * There used to be two near-identical copies of this block and they drifted:
 * only the storage path updated the page status chip's theme, so chips kept
 * the old theme after every popup/options change until a storage event
 * happened to re-run the same work.
 */
function applySettingsChange(next: Settings, source: 'message' | 'storage'): void {
  const vaultToggled = settings?.identityVaultEnabled !== next.identityVaultEnabled;
  settings = next;
  interceptor.setEnabled(settings.enabled);
  if (vaultToggled) {
    void conversationScope
      .reloadVaultAndScope()
      .catch((err) => console.warn('[PG:content] vault/scope reload failed', err));
  }
  clipboardInterceptor.setTheme(settings.theme);
  clipboardInterceptor.setEnabled(settings.enabled && settings.clipboardInterceptEnabled);
  pageStatusChip?.setTheme(settings.theme);
  if (!settings.enabled || settings.nerProvider === 'off') {
    statusActivity.reportSupportedPageActivity(false, true);
  } else {
    statusActivity.reportVisibility();
  }

  if (settings.debug) {
    const origin = source === 'storage' ? 'reloaded from storage event' : 'updated';
    console.log(`[PG:content] Settings ${origin}:`, settings);
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse): undefined => {
  if (message.type === 'GET_PAGE_PROTECTION_STATE') {
    // Answered synchronously: the popup asks the active tab when it opens,
    // and a page that has not been pasted into yet answers `null` rather than
    // claiming anything about a lookup that never happened.
    sendResponse({
      type: 'PAGE_PROTECTION_STATE',
      payload: { composerMatch: statusActivity.getComposerMatch() },
    });
    return undefined;
  }

  if (message.type === 'SETTINGS_UPDATED') {
    applySettingsChange(message.payload, 'message');
  }
  return undefined;
});

// --- Initialize ---

async function init(): Promise<void> {
  // Load settings and adaptive thresholds
  settings = await loadSettings();
  interceptor.setEnabled(settings.enabled);

  if (!settings.enabled) {
    releasePasteInterceptor?.();
    releasePasteInterceptor = null;
    if (settings.debug) {
      console.log('[PG:content] Extension disabled, not activating');
    }
    return;
  }

  await waitForDocumentBody();
  await statusActivity.maybeShowCriticalLocalAiModal();

  pageStatusChip = new PageStatusChip(settings.theme);
  await statusActivity.refreshSystemStatusFromBackground();

  adaptiveThresholds = await computeAdaptiveThresholds(settings.minConfidence);

  // Restore identity vault (cross-session, cross-provider) before the
  // conversation record: the record's tokens resolve through it.
  await conversationScope.initializeScope();

  releasePasteInterceptor?.();
  releasePasteInterceptor = null;

  // React to vault edits made elsewhere (options page, other tabs).
  // Without this, a user editing the synthetic value of "John Doe" in the
  // options page would still see the old value applied to subsequent
  // pastes in this tab until reload.
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes[VAULT_STORAGE_KEY]) {
        const next = changes[VAULT_STORAGE_KEY].newValue;
        if (next && Array.isArray(next.records)) {
          conversationScope.adoptVaultFromStorage(next);
          if (settings.debug) {
            console.log('[PG:content] Vault reloaded from storage event');
          }
        }
      }
      if (changes[SETTINGS_KEY]) {
        const next = changes[SETTINGS_KEY].newValue as Settings | undefined;
        if (next) {
          applySettingsChange(next, 'storage');
        }
      }
      if (changes[SYSTEM_CHECK_STORAGE_KEY]) {
        // System-check storage updates carry the freshest tier, localAiState,
        // and modal pending/dismissed flags. Re-derive the chip without
        // sending another message to the background.
        const next = changes[SYSTEM_CHECK_STORAGE_KEY].newValue as
          SystemCompatibilityStatus | undefined;
        statusActivity.handleSystemStatusRecord(next);
      }
    });
  }

  // Start observation and clipboard restoration after the DOM is available.
  statusActivity.startActivityHeartbeat();
  conversationScope.watchConversationUrl();
  conversationScope.watchTranscript();
  responseObserver.start();
  clipboardInterceptor.setTheme(settings.theme);
  clipboardInterceptor.setEnabled(settings.clipboardInterceptEnabled);
  clipboardInterceptor.start();

  if (settings.debug) {
    console.log(
      `[PG:content] Privacy Guardrail active on ${adapter.name} (${window.location.hostname})`,
    );
    console.log(`[PG:content] Adaptive thresholds:`, adaptiveThresholds);
    console.log(`[PG:content] Conversation scope size: ${conversationScope.getScopeSize()}`);
    console.log(`[PG:content] Vault size: ${conversationScope.getVaultRecordCount()}`);
  }
}

void init().catch((error) => {
  // Do not leave an initial paste held if local state restoration fails.
  // Disabling the interceptor restores the user's original paste through the
  // guarded handoff rather than silently dropping it.
  interceptor.setEnabled(false);
  releasePasteInterceptor?.();
  releasePasteInterceptor = null;

  // Report unconditionally — NOT behind `settings.debug`. Reaching here means
  // paste review is off for the rest of this page's lifetime: there is no
  // retry, and neither recovery listener can help (`chrome.storage.onChanged`
  // is registered further down `init` and so was never reached, and a
  // `SETTINGS_UPDATED` message cannot arrive if the runtime context is what
  // failed). A privacy tool that has stopped reviewing pastes must say so
  // rather than let the user keep pasting while believing they are covered.
  console.error(
    '[PG:content] Initialization failed — paste review is OFF for this page. ' +
      'Reload the page to retry.',
    error,
  );

  void waitForDocumentBody().then(() => {
    showIndicator(
      '\u26A0 Privacy Guardrail is off for this page \u2014 reload to retry',
      StatusCoordinator.INIT_FAILURE_INDICATOR_MS,
    );
  });
});
