/**
 * Privacy Guardrail — Content Script
 *
 * Injected into curated LLM chat pages. Orchestrates:
 * 1. Paste interception → WASM detection → review overlay → anonymized insert
 * 2. Response observation → de-anonymization banner → reveal/hide toggle
 * 3. Feedback logging → adaptive threshold computation
 */

import { normalizeConversationUrl, selectAdapter } from './page-location';
import { createSettingsSync } from './settings-sync';
import { createPasteFlow } from './paste-flow';
import { createActivityReporter } from './activity-reporter';
import { createStatusChipController } from './status-chip-controller';
import { showIndicator as showPageIndicator, INIT_FAILURE_INDICATOR_MS } from './page-indicator';
import { createReviewOverlayController } from './review-overlay-controller';
import { ComposerObserver } from './composer-observer';
import { TypingReview, type TypingReviewMessage } from './typing-review';
import {
  SendGate,
  findSendButton,
  type SendGateDetection,
} from './send-gate';
import { sendRuntimeMessageBestEffort } from './runtime-messaging';
import { ResponseObserver } from './response-observer';
import { ConversationFiler } from './conversation-filing';
import { findLooseTokenAnchors } from './banner-anchor';
import {
  observedTokens,
  readTranscriptText,
  visibleTokens,
} from './transcript-scan';
import { isInEditableRegion } from '../ui/shared/editable-region';
import { ClipboardInterceptor } from './clipboard-interceptor';
import { CancelDecisionDialog } from '../ui/cancel-decision-dialog/cancel-decision-dialog';
import {
  blocksOriginalPaste,
  requiresPasteConfirmation,
  resolveEnforcementMode,
} from '../shared/enforcement';
import { attachDeAnonBanner, type AttachedBanner } from '../ui/banner/de-anon-banner';
import { EntityMap } from '../shared/entity-map';
import {
  buildConversationScope,
  emptyScope,
  type ConversationScope,
} from '../shared/conversation-scope';
import {
  loadSettings,
  saveSettings,
  loadConversationRecord,
  saveConversationTokens,
  saveSessionConversationPairs,
  moveConversationTokens,
  conversationRecordExists,
  ownedEntries,
  type ConversationRecord,
} from '../shared/storage';
import { checkAdapterHealth } from '../shared/adapter-health';
import {
  type IdentityVaultData,
  emptyVaultData,
  loadIdentityVaultState,
} from '../shared/identity-vault';
import {
} from '../shared/synthetic-pool';
import {
  computeAdaptiveThresholds,
} from '../shared/feedback';
import { emitAuditEvent } from '../shared/audit/client';
import { touchVaultActivity } from '../shared/crypto/vault-activity';
import { CONVERSATION_URL_POLL_MS, NO_PII_INDICATOR_MS, RESPONSE_DEBOUNCE_MS } from '../shared/constants';
import { detectionOptionsFromSettings } from '../shared/detection-config';
import { PRODUCT_NAME } from '../shared/build-flags';
import type { Settings, CancelDetectionBehavior, PiiResultResponse } from '../shared/message-types';

// --- State ---

const adapter = selectAdapter(window.location.hostname);
let entityMap = new EntityMap();
let settings: Settings;
const activityReporter = createActivityReporter(() => Boolean(settings?.enabled));
const statusChip = createStatusChipController({
  getSettings: () => settings,
  hasAdapterInput: () => Boolean(adapter.getInputElement()),
});
let adaptiveThresholds: Record<string, number> = {};
/**
 * Storage key for the conversation on screen.
 *
 * Not a constant: chat sites create the conversation on the first send and
 * rewrite the URL in place, and users switch conversations without a page
 * load. `watchConversationUrl` keeps it current. Nothing reads meaning into
 * how a URL is shaped — what a change meant is never asked.
 */
let conversationUrl = normalizeConversationUrl(window.location.href);

/**
 * The tab ledger: replacement tokens this page session emitted into a
 * composer.
 *
 * The in-memory map can hold entries restored from storage, and on the "new
 * chat" screen that key is shared with every other tab composing its own
 * first message. Only what this session used is ever filed or persisted —
 * see `ownedEntries`.
 */
const sessionPlaceholders = new Set<string>();

/** What storage knows about the conversation on screen. */
let conversationRecord: ConversationRecord = { tokens: [], originals: {} };

/** Unaltered, vault-known tokens last seen on the page. */
let observedOnPage: string[] = [];

/**
 * What may be resolved on this page, rebuilt whenever any of its three
 * sources moves. Never captured by the surfaces that use it: they hold the
 * resolver and ask again, so a banner attached early is not wrong for the
 * life of the page.
 */
let scope: ConversationScope = emptyScope();

/**
 * Banners currently on the page, so their counts can follow the scope.
 * `loose` marks banners placed by the fallback, not on a matched turn.
 */
const attachedBanners: Array<{ banner: AttachedBanner; loose: boolean }> = [];

/** Tokens already reported as present but unresolvable; reported once each. */
const unresolvableReported = new Set<string>();

/**
 * How this page's message box was last found, or null before any paste has
 * asked. Set from the paste interceptor, which is the only place that finds
 * out — and only at the moment it matters. See `reportComposerLookup`.
 */
let releasePasteInterceptor: (() => void) | null = null;
const pasteInterceptorReady = new Promise<void>((resolve) => {
  releasePasteInterceptor = resolve;
});
/**
 * In-memory copy of the identity vault. Loaded once at init, kept up to
 * date by listening for chrome.storage changes (so an edit made in the
 * options page or another tab is visible here without a reload).
 */
let identityVault: IdentityVaultData = emptyVaultData();
/** True when the stored vault is encrypted and no session key is available. */
let identityVaultLocked = false;

/** Theme-aware wrapper around the shared page indicator. */
function showIndicator(text: string, durationMs: number): void {
  showPageIndicator(text, durationMs, settings?.theme);
}

/**
 * Keep `conversationUrl` in step with same-document navigation.
 *
 * Content scripts run in an isolated world, so patching `history.pushState`
 * here would never observe the page's own calls. Polling the URL is the
 * dependable option; `popstate` is added so back/forward registers at once.
 */
function watchConversationUrl(): void {
  const check = (): void => {
    const next = normalizeConversationUrl(window.location.href);
    if (next === conversationUrl) return;
    conversationUrl = next;
    void adoptConversation(next);
  };

  window.addEventListener('popstate', check);
  window.setInterval(check, CONVERSATION_URL_POLL_MS);
}

/**
 * Pick up whatever is known about the conversation now on screen.
 *
 * Nothing here decides what the URL change meant. The one question asked is
 * whether a record already exists under the incoming URL, and it is asked for
 * a single purpose: a key that has been on screen as its own conversation
 * before is positive proof that this is a switch, and that is the only thing
 * that clears the tab ledger. Every other URL change leaves the ledger
 * standing, so a conversation the site has just named keeps the tokens
 * composed into it.
 */
async function adoptConversation(next: string): Promise<void> {
  if (await conversationRecordExists(next)) {
    sessionPlaceholders.clear();
    filer.reset();
    if (settings?.debug) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log(`[PG:content] ${next} is a conversation on record; tab ledger cleared`);
    }
  }
  await loadConversationScope();
  scanPage();
}

/**
 * Read the record for the conversation on screen and rebuild the scope.
 *
 * A read that finishes after the page has moved on is discarded. It could
 * only misdirect what resolves — records hold tokens, not originals — but
 * nothing would come along to correct it.
 */
async function loadConversationScope(): Promise<void> {
  const url = conversationUrl;
  const loaded = await loadConversationRecord(url);
  if (url !== conversationUrl) return;

  conversationRecord = loaded;
  if (!settings?.identityVaultEnabled) {
    // With cross-session memory off the record is the only copy of these
    // originals, and it also carries the numbering the anonymizer continues
    // from. With it on, the vault owns both.
    entityMap = new EntityMap({
      ...loaded.originals,
      ...ownedEntries(entityMap.toStored(), sessionPlaceholders),
    });
  }
  rebuildScope();
}

/** This page session's ledger as `token -> original` pairs. */
function ledgerEntries(): Record<string, string> {
  return ownedEntries(entityMap.toStored(), sessionPlaceholders);
}

/**
 * Recompose what may be resolved, and let every surface that shows it catch
 * up. Cheap and pure, so it runs on every change rather than being kept in
 * step by hand.
 */
function rebuildScope(): void {
  scope = buildConversationScope({
    recordTokens: conversationRecord.tokens,
    recordOriginals: conversationRecord.originals,
    ledger: ledgerEntries(),
    observed: observedOnPage,
    vault: identityVault,
    vaultEnabled: settings?.identityVaultEnabled ?? false,
  });
  refreshBanners();
}

/**
 * Files this tab's tokens under whichever conversation they turn up in.
 *
 * The transcript is re-read here rather than reused from the last scan: the
 * filer runs after a paste and after a URL change as well as from the scan,
 * and a move is worth being sure about.
 */
const filer = new ConversationFiler({
  ledger: () => sessionPlaceholders,
  observe: (tokens) =>
    visibleTokens(tokens, readTranscriptText(document.body, adapter.getInputElement())),
  currentUrl: () => conversationUrl,
  move: (from, to, tokens) => moveConversationTokens(from, to, tokens),
  onMoved: (from, to, tokens) => {
    if (settings?.debug) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log(
        `[PG:content] ${tokens.length} token(s) seen at ${to}; moved there from ${from}`,
      );
    }
  },
});

/**
 * Read the page and act on what is there: admit unaltered tokens the vault
 * knows, file this tab's tokens under the conversation they are rendered in,
 * and offer a banner wherever something resolves.
 *
 * Runs on debounced transcript mutation, on URL change and after a paste.
 * Every part of it is idempotent, so no single run has to be the right one.
 */
function scanPage(): void {
  if (!document.body) return;
  // A profile that has never replaced anything has nothing to observe, file
  // or reveal, and this runs on every page mutation. Leave before the walk.
  if (
    sessionPlaceholders.size === 0
    && identityVault.records.length === 0
    && scope.size === 0
  ) {
    return;
  }

  const composer = adapter.getInputElement();
  const transcript = readTranscriptText(document.body, composer);

  const seen = observedTokens(transcript);
  const admitted = seen.filter((token) => vaultKnows(token));
  if (!sameTokens(admitted, observedOnPage)) {
    observedOnPage = admitted;
    rebuildScope();
  }
  reportUnresolvableTokens(seen);

  void filer.run();

  attachLooseBanners(composer, transcript);
}

/** Whether the identity vault can supply an original for `token`. */
function vaultKnows(token: string): boolean {
  if (!settings?.identityVaultEnabled) return false;
  return identityVault.records.some(
    (record) => record.placeholder === token || record.syntheticValue === token,
  );
}

function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const known = new Set(b);
  return a.every((token) => known.has(token));
}

/**
 * Note a token the user can see that this extension will not resolve.
 *
 * Deliberately a `console.debug` and nothing else. It is the one signal that
 * a conversation has drifted out of scope, and it belongs to whoever is
 * debugging that — telling the user about a token nothing can be done with
 * would be noise where the extension is already doing its best.
 */
function reportUnresolvableTokens(seen: readonly string[]): void {
  for (const token of seen) {
    if (scope.has(token) || unresolvableReported.has(token)) continue;
    unresolvableReported.add(token);
    // eslint-disable-next-line no-console -- deliberate devtools signal for out-of-scope tokens
    console.debug(
      `[PG:content] ${token} is on this page but no original is known for it.`,
    );
  }
}

/**
 * Offer a banner on any region holding a resolvable token, but only when the
 * adapter's reply selectors match nothing on the page.
 *
 * This is what a rotted selector costs: precision. The banner lands on a
 * block the token sits in rather than on the reply the site knows it to be
 * part of, and it reads inert text only — but it appears, which is the whole
 * difference between a redesign costing polish and costing the feature.
 *
 * If the adapter finds any replies, we trust it to find all of them. A token
 * outside them is then in the user's message, a sidebar title or similar, not
 * in a reply. So the fallback stays off, and its banners from before the first
 * reply matched are removed.
 */
function attachLooseBanners(composer: HTMLElement | null, transcript: string): void {
  const turns = adapter.getResponseElements();
  if (turns.length > 0) {
    detachLooseBanners();
    return;
  }

  // One check over the text already in hand, rather than a walk that asks the
  // same question of every node on the page and finds nothing.
  if (scope.size === 0 || !scope.mightResolve(transcript)) return;

  const anchors = findLooseTokenAnchors(
    document.body,
    turns,
    composer,
    (text) => scope.mightResolve(text) && scope.resolve(text).matches.length > 0,
    adapter.getUserMessageElements?.() ?? [],
  );
  for (const anchor of anchors) {
    attachBanner(anchor, false);
  }
}

function detachLooseBanners(): void {
  for (let i = attachedBanners.length - 1; i >= 0; i--) {
    const { banner, loose } = attachedBanners[i];
    if (!loose) continue;
    banner.detach();
    attachedBanners.splice(i, 1);
  }
}

/**
 * Attach a banner, remembering it so its count can follow the scope.
 *
 * The composer is refused here as well as inside the banner. The banner knows
 * what an editable element looks like; only the adapter knows which element
 * this site's message box is, and a turn selector that has rotted onto it
 * must not end up with a reveal control over text the user is about to send.
 *
 * Only banners on a matched turn read form controls. The others are loose,
 * and `detachLooseBanners` may remove them later.
 */
function attachBanner(element: HTMLElement, onMatchedTurn: boolean): boolean {
  if (isInEditableRegion(element, adapter.getInputElement())) return false;

  const banner = attachDeAnonBanner(element, (text) => scope.resolve(text), {
    theme: settings?.theme,
    readFormControls: onMatchedTurn,
    onReveal: (count) => {
      void touchVaultActivity();
      void emitAuditEvent({ type: 'reveal', spanCount: count });
    },
  });
  if (!banner) return false;
  attachedBanners.push({ banner, loose: !onMatchedTurn });
  return true;
}

/**
 * Bring every banner up to date with the current scope, and offer one to
 * replies that had nothing resolvable when they arrived.
 *
 * The second half matters as much as the first: a reply that streamed in
 * before its conversation's record finished loading was passed over, and
 * without this it would stay passed over until the next mutation.
 */
function refreshBanners(): void {
  for (let i = attachedBanners.length - 1; i >= 0; i--) {
    const { banner } = attachedBanners[i];
    if (!banner.element.isConnected) {
      attachedBanners.splice(i, 1);
      continue;
    }
    banner.refresh();
  }

  if (scope.size === 0) return;
  for (const element of adapter.getResponseElements()) {
    attachBanner(element, true);
  }
}

/**
 * Write this session's tokens under the conversation they were emitted in,
 * then let filing move them if the site renames it.
 *
 * With cross-session memory on, only the tokens are written: the identity
 * vault holds the originals, and a record filed against the wrong
 * conversation then costs precision rather than disclosure. With it off the
 * vault is holding nothing, so the pairs go to session storage — enough to
 * survive a reload and a conversation switch, and gone when the browser
 * closes, which is what the setting's name promises.
 */
async function recordEmittedTokens(): Promise<void> {
  const url = conversationUrl;
  const entries = ledgerEntries();
  const tokens = Object.keys(entries);
  if (tokens.length === 0) return;

  if (settings?.identityVaultEnabled) {
    await saveConversationTokens(url, tokens);
  } else {
    await saveSessionConversationPairs(url, entries);
  }
  filer.noteFiled(url, tokens);

  // The send that follows a paste is what renames the conversation, so this
  // is the moment filing most often has work to do.
  await filer.run();
}

/**
 * Follow a change to the cross-session memory setting.
 *
 * Turning it on brings originals back into reach for every token already
 * filed; turning it off takes them out of reach again. Either way what may be
 * resolved on this page changes, and the surfaces showing it have to be told.
 */
async function reloadVaultAndScope(): Promise<void> {
  if (settings?.identityVaultEnabled) {
    const state = await loadIdentityVaultState();
    identityVault = state.data;
    identityVaultLocked = state.locked;
  } else {
    identityVault = emptyVaultData();
    identityVaultLocked = false;
  }
  await loadConversationScope();
  scanPage();
}

/** Reload the encrypted vault after a storage/session-key change. */
async function reloadVaultFromStorage(): Promise<void> {
  const state = await loadIdentityVaultState();
  identityVault = state.data;
  identityVaultLocked = state.locked;
  rebuildScope();
  if (settings?.debug) {
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
    console.log('[PG:content] Vault reloaded from storage event');
  }
}

/**
 * Watch the whole page rather than the adapter's reply elements.
 *
 * Filing and observation must keep working when the reply selectors rot, so
 * neither may be driven by them. `document.body` is coarse; the debounce and
 * the early exits in `scanPage` are what make it affordable.
 */
function watchTranscript(): void {
  let timer: number | null = null;
  const schedule = (): void => {
    if (timer !== null) clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      scanPage();
    }, RESPONSE_DEBOUNCE_MS);
  };

  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  schedule();
}

function waitForDocumentBody(): Promise<void> {
  if (document.body) return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), { once: true });
  });
}

// --- Review overlay integration ---

async function confirmWarnPaste(): Promise<boolean> {
  const mode = resolveEnforcementMode(window.location.href, settings);
  if (!requiresPasteConfirmation(mode)) return true;
  const result = await new CancelDecisionDialog(settings?.theme ?? 'dark', {
    title: 'Personal data detected',
    body: 'Paste the original without replacing the detected items?',
    confirmLabel: 'Paste original',
    cancelLabel: 'Go back',
    remember: false,
  }).show();
  return result.decision === 'paste-original';
}

async function pasteOriginalWithEnforcement(
  originalText: string,
  reasonCode: string,
): Promise<boolean> {
  const mode = resolveEnforcementMode(window.location.href, settings);

  if (blocksOriginalPaste(mode)) {
    void emitAuditEvent({
      type: 'override',
      severity: 'critical',
      reasonCode: 'enforcement-block',
      blockedCount: 1,
    });
    showIndicator('⛔ Original paste blocked by policy', NO_PII_INDICATOR_MS);
    return false;
  }

  if (!(await confirmWarnPaste())) return false;

  void emitAuditEvent({
    type: 'override',
    severity: 'warning',
    reasonCode,
    spanCount: 1,
    overrideCount: 1,
  });
  interceptor.pasteOriginal(originalText);
  return true;
}

// --- Paste interceptor ---

async function chooseAfterExplicitScanCancel(): Promise<'paste-original' | 'drop'> {
  const behavior: CancelDetectionBehavior = settings?.cancelDetectionBehavior ?? 'ask';
  const mode = resolveEnforcementMode(window.location.href, settings);

  if (blocksOriginalPaste(mode)) {
    showIndicator('⛔ Detection canceled — original paste is blocked by policy', NO_PII_INDICATOR_MS);
    return 'drop';
  }

  if (behavior === 'paste-original') {
    if (!(await confirmWarnPaste())) {
      showIndicator('Detection canceled — nothing pasted', NO_PII_INDICATOR_MS);
      return 'drop';
    }
    void emitAuditEvent({
      type: 'override',
      severity: 'warning',
      reasonCode: 'explicit-cancel-paste-original',
      overrideCount: 1,
    });
    showIndicator('⚠ Pasted without checking', NO_PII_INDICATOR_MS);
    return 'paste-original';
  }

  if (behavior === 'drop') {
    showIndicator('Detection canceled — nothing pasted', NO_PII_INDICATOR_MS);
    return 'drop';
  }

  const result = await new CancelDecisionDialog(settings?.theme ?? 'dark').show();
  if (result.remember && !result.dismissed) {
    const nextBehavior: CancelDetectionBehavior = result.decision === 'paste-original'
      ? 'paste-original'
      : 'drop';
    await saveSettings({ cancelDetectionBehavior: nextBehavior });
    settings = { ...settings, cancelDetectionBehavior: nextBehavior };
  }

  if (result.decision === 'paste-original') {
    if (!(await confirmWarnPaste())) {
      showIndicator('Detection canceled — nothing pasted', NO_PII_INDICATOR_MS);
      return 'drop';
    }
    void emitAuditEvent({
      type: 'override',
      severity: 'warning',
      reasonCode: 'explicit-cancel-paste-original',
      overrideCount: 1,
    });
    showIndicator('⚠ Pasted without checking', NO_PII_INDICATOR_MS);
  } else {
    showIndicator('Detection canceled — nothing pasted', NO_PII_INDICATOR_MS);
  }

  return result.decision;
}

const { interceptor } = createPasteFlow({
  adapter,
  getSettings: () => settings,
  onPiiDetected: (text, spans, timings) => reviewOverlay.show(text, spans, timings),
  onTableDetected: (table, cells, complete, timings) =>
    reviewOverlay.showTable(table, cells, complete, timings),
  onTableFallback: (message) => showIndicator(message, NO_PII_INDICATOR_MS),
  onFileDropWarning: (fileCount) =>
    showIndicator(
      `⚠ File drop not checked (${fileCount} file${fileCount === 1 ? '' : 's'}) — dropped files stay outside ${PRODUCT_NAME}`,
      NO_PII_INDICATOR_MS,
    ),
  onComposerLookup: statusChip.reportComposerLookup,
  waitForReady: () => pasteInterceptorReady,
  onBypassBlocked: (kind) => {
    void emitAuditEvent({
      type: 'override',
      severity: 'critical',
      reasonCode: `bypass-blocked-${kind}`,
      blockedCount: 1,
    });
    showIndicator(
      kind === 'ime'
        ? '⛔ IME input blocked by policy — paste and review instead'
        : '⛔ Drop blocked by policy',
      NO_PII_INDICATOR_MS,
    );
  },
  onBypassWarned: (kind) => {
    void emitAuditEvent({
      type: 'override',
      severity: 'warning',
      reasonCode: `bypass-warning-${kind}`,
      overrideCount: 1,
    });
    if (kind === 'ime') {
      showIndicator(`⚠ IME input is not reviewed by ${PRODUCT_NAME}`, NO_PII_INDICATOR_MS);
    }
  },
  onFailClosedBlocked: () => {
    statusChip.markPasteBlocked();
  },
  onExplicitCancelDecision: async () => chooseAfterExplicitScanCancel(),
});

// Register synchronously at document_start so page scripts cannot win the
// capture-phase race while this content script restores local state.
interceptor.start();

// --- Review overlay ---

const reviewOverlay = createReviewOverlayController({
  getSettings: () => settings,
  setSettings: (next) => { settings = next; },
  getAdaptiveThresholds: () => adaptiveThresholds,
  setAdaptiveThresholds: (thresholds) => { adaptiveThresholds = thresholds; },
  getEntityMap: () => entityMap,
  setEntityMap: (map) => { entityMap = map; },
  getIdentityVault: () => identityVault,
  setIdentityVault: (vault) => { identityVault = vault; },
  getIdentityVaultLocked: () => identityVaultLocked,
  setIdentityVaultLocked: (locked) => { identityVaultLocked = locked; },
  getSessionPlaceholders: () => sessionPlaceholders,
  pasteOriginal: (text, reasonCode) => pasteOriginalWithEnforcement(text, reasonCode),
  pasteOriginalDirect: (text) => interceptor.pasteOriginal(text),
  // The paste review already scanned this text. Handing it to the gate keeps
  // the send from being held and reviewed a second time (ADR 0020); only an
  // exact match counts, so a paste spliced into unreviewed typing still gets
  // its own gate check.
  pasteAnonymized: (text) => {
    interceptor.pasteAnonymized(text);
    sendGate.noteReviewedText(text);
  },
  onTokensEmitted: () => {
    rebuildScope();
    void recordEmittedTokens();
  },
  onCancel: () => chooseAfterExplicitScanCancel(),
});

// --- Typing review and pre-send gate (ADR 0020) ---

const composerObserver = new ComposerObserver({
  resolveComposer: (event) => {
    const input = adapter.getInputElement();
    if (!input) return null;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    const target = path[0] ?? event.target;
    return target === input || (target instanceof Node && input.contains(target)) ? input : null;
  },
});

const typingReview = new TypingReview(composerObserver, {
  send: (message: TypingReviewMessage) =>
    chrome.runtime.sendMessage(message) as Promise<PiiResultResponse | undefined>,
});

// Every observed change restarts the debounce; the gate's own replacement is
// suppressed in the observer and therefore owes no detection.
composerObserver.subscribe(() => typingReview.notify());

/** Gate detection. `origin: 'typing'` keeps it out of the per-detection audit
 *  (ADR 0020: only gate decisions are audited). */
let sendScanCounter = 0;
async function scanComposerForSend(text: string): Promise<SendGateDetection | undefined> {
  const requestId = `pre-send-${Date.now()}-${(sendScanCounter += 1)}`;
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'DETECT_PII',
      payload: {
        text,
        requestId,
        origin: 'typing',
        config: detectionOptionsFromSettings(settings),
      },
    }) as PiiResultResponse | undefined;
    if (!response || response.type !== 'PII_RESULT' || response.error) return undefined;
    return {
      spans: response.payload.spans,
      timings: response.payload.timings
        ? { totalMs: response.payload.timings.totalMs }
        : undefined,
    };
  } catch {
    return undefined;
  }
}

/** Re-trigger the held send through the composer's own form or send button. */
function replayHeldSend(): boolean {
  const composer = adapter.getInputElement();
  if (!composer) return false;
  const form = composer.closest('form');
  if (form && typeof form.requestSubmit === 'function') {
    form.requestSubmit();
    return true;
  }
  const button = findSendButton(composer);
  if (button) {
    button.click();
    return true;
  }
  return false;
}

const typingReviewOverlay = createReviewOverlayController({
  getSettings: () => settings,
  setSettings: (next) => { settings = next; },
  getAdaptiveThresholds: () => adaptiveThresholds,
  setAdaptiveThresholds: (thresholds) => { adaptiveThresholds = thresholds; },
  getEntityMap: () => entityMap,
  setEntityMap: (map) => { entityMap = map; },
  getIdentityVault: () => identityVault,
  setIdentityVault: (vault) => { identityVault = vault; },
  getIdentityVaultLocked: () => identityVaultLocked,
  setIdentityVaultLocked: (locked) => { identityVaultLocked = locked; },
  getSessionPlaceholders: () => sessionPlaceholders,
  // The held text already sits in the composer, so "original" means release
  // the send rather than insert text again.
  pasteOriginal: async () => sendGate.releaseOriginal(),
  pasteOriginalDirect: () => { sendGate.releaseOriginal(); },
  pasteAnonymized: (text) => { sendGate.applyReplacement(text); },
  onTokensEmitted: () => {
    rebuildScope();
    void recordEmittedTokens();
  },
  onCancel: async () => {
    sendGate.cancel();
    return 'drop';
  },
});

const sendGate = new SendGate({
  observer: composerObserver,
  getComposer: () => adapter.getInputElement(),
  scan: scanComposerForSend,
  presentReview: (input) => typingReviewOverlay.show(input.text, input.spans, input.timings),
  confirmSend: async () => {
    const result = await new CancelDecisionDialog(settings?.theme ?? 'dark', {
      title: 'Personal data detected',
      body: 'Send this message with the detected personal data?',
      confirmLabel: 'Send anyway',
      cancelLabel: 'Go back',
      remember: false,
    }).show();
    return result.decision === 'paste-original';
  },
  audit: (event) => {
    void emitAuditEvent({
      type: 'override',
      severity: event.severity,
      reasonCode: event.reasonCode,
      ...(event.blocked ? { blockedCount: 1 } : { overrideCount: 1 }),
    });
  },
  hint: (message) => showIndicator(message, NO_PII_INDICATOR_MS),
  replay: () => replayHeldSend(),
});

// --- Response observer with de-anonymization banners ---

const responseObserver = new ResponseObserver(adapter, {
  onResponseWithPlaceholders: (element) => {
    // Resolved against the scope in memory rather than a fresh storage read:
    // the banner holds the resolver and asks again, so there is nothing to
    // wait for here and nothing to go stale.
    if (attachBanner(element, true) && settings.debug) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log('[PG:content] De-anonymization banner attached to response');
    }
  },
  hasKnownSynthetic: (text) => {
    if (!settings.identityVaultEnabled) return false;
    for (const record of identityVault.records) {
      if (record.syntheticValue && text.includes(record.syntheticValue)) {
        return true;
      }
    }
    return false;
  },
});

// --- Clipboard interceptor (toast-based de-anonymization) ---

const clipboardInterceptor = new ClipboardInterceptor({
  resolve: async (text: string) => scope.resolve(text),
  onReveal: (count) => {
    void touchVaultActivity();
    void emitAuditEvent({ type: 'reveal', spanCount: count });
  },
});

// --- Settings listener ---

// --- Settings sync ---

const settingsSync = createSettingsSync({
  getSettings: () => settings,
  setSettings: (next) => { settings = next; },
  interceptor,
  clipboardInterceptor,
  getPageStatusChip: () => statusChip.chip,
  refreshPageStatusChip: statusChip.refresh,
  reportSupportedPageActivity: activityReporter.report,
  reportVisibility: activityReporter.reportVisibility,
  reloadVaultAndScope,
  reloadVaultFromStorage,
  setSystemStatus: statusChip.setSystemStatus,
  loadManagedSettings: () => loadSettings(),
  getComposerMatch: statusChip.composerMatch,
  sendGate,
});

settingsSync.registerMessageListener();

// --- Initialize ---

function reportAdapterHealth(): void {
  try {
    sendRuntimeMessageBestEffort({
      type: 'ADAPTER_HEALTH',
      payload: checkAdapterHealth(adapter, window.location.hostname),
    });
  } catch {
    // Health reporting must never break the page.
  }
}

async function init(): Promise<void> {
  // Load settings and adaptive thresholds
  settings = await loadSettings();
  interceptor.setEnabled(settings.enabled);
  interceptor.setFailClosed(settings.failClosed);
  interceptor.setEnforcementMode(resolveEnforcementMode(window.location.href, settings));
  sendGate.setMode(settings.enabled ? settings.typingReview : 'off');

  await waitForDocumentBody();
  // The status chip is always mounted, including when the extension is
  // disabled: a user pasting into an unprotected page must see that.
  statusChip.createChip(settings.theme);
  window.setTimeout(reportAdapterHealth, 2_000);
  window.setInterval(reportAdapterHealth, 60_000);

  if (!settings.enabled) {
    releasePasteInterceptor?.();
    releasePasteInterceptor = null;
    statusChip.refresh();
    if (settings.debug) {
      // eslint-disable-next-line no-console -- reviewed metadata-only debug log
      console.log('[PG:content] Extension disabled, not activating');
    }
    return;
  }

  await statusChip.maybeShowCriticalLocalAiModal();
  await statusChip.refreshSystemStatusFromBackground();
  statusChip.probeComposer();

  adaptiveThresholds = await computeAdaptiveThresholds(settings.minConfidence);

  // Restore identity vault (cross-session, cross-provider) before the
  // conversation record: the record's tokens resolve through it.
  if (settings.identityVaultEnabled) {
    const state = await loadIdentityVaultState();
    identityVault = state.data;
    identityVaultLocked = state.locked;
  }

  await loadConversationScope();

  releasePasteInterceptor?.();
  releasePasteInterceptor = null;

  settingsSync.startStorageListener();

  // Start observation and clipboard restoration after the DOM is available.
  activityReporter.startHeartbeat();
  watchConversationUrl();
  watchTranscript();
  responseObserver.start();
  clipboardInterceptor.setTheme(settings.theme);
  clipboardInterceptor.setEnabled(settings.clipboardInterceptEnabled);
  clipboardInterceptor.start();

  if (settings.debug) {
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
    console.log(`[PG:content] ${PRODUCT_NAME} active on ${adapter.name} (${window.location.hostname})`);
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
    console.log(`[PG:content] Adaptive thresholds:`, adaptiveThresholds);
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
    console.log(`[PG:content] Conversation scope size: ${scope.size}`);
    // eslint-disable-next-line no-console -- reviewed metadata-only debug log
    console.log(`[PG:content] Vault size: ${identityVault.records.length}`);
  }
}

void init().catch((error) => {
  // Do not leave an initial paste held if local state restoration fails.
  // Disabling the interceptor restores the user's original paste through the
  // guarded handoff rather than silently dropping it.
  interceptor.setEnabled(false);
  sendGate.setMode('off');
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
    '[PG:content] Initialization failed — paste review is OFF for this page. '
      + 'Reload the page to retry.',
    error,
  );

  void waitForDocumentBody().then(() => {
    showIndicator(
      `\u26A0 ${PRODUCT_NAME} is off for this page \u2014 reload to retry`,
      INIT_FAILURE_INDICATOR_MS,
    );
  });
});
