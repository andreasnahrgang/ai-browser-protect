import {
  asMessage,
  type BackgroundAckResponse,
  type BackgroundOperationError,
  type CancelDetectionRequest,
  type DetectPiiRequest,
  type DetectionCanceledResponse,
  type DismissCriticalLocalAiModalResponse,
  type GetNerStatusRequest,
  type Message,
  type NerStatusResponse,
  type OpenOptionsPageRequest,
  type OperationAcknowledged,
  type PiiResultResponse,
  type SystemCompatibilityStatusResponse,
  type SystemSignalsResponse,
  type UpdateCompanyRulesRequest,
  type UpdateCompanyRulesResultResponse,
} from '../shared/message-types';
import { loadSettings, saveSettings, SETTINGS_KEY } from '../shared/storage';
import { detectionOptionsFromSettings, fallbackNerStatus } from '../shared/detection-config';
import { createCanceledDetectionTombstones } from '../shared/detection-tombstones';
import { DEFAULT_SETTINGS, LOCAL_AI_ACTIVITY_WINDOW_MS } from '../shared/constants';
import { shouldAutoWarmLocalAi } from '../shared/local-ai-warmup-gate';
import {
  buildSystemCheckResult,
  loadSystemCheckResult,
  markCriticalModalDismissed,
  recordLoadFailure,
  recordLocalAiEnabled,
  recordLowMemoryAutoDisable,
  recordLowMemoryOverride,
  recordRecommendationDeclined,
  recordRuntimeState,
  recordUserLocalAiOff,
  saveSystemCheckResult,
  type SystemCheckResult,
} from '../shared/system-check-storage';
import { CompanySecretsSync } from './company-secrets-sync';

let companySecretsSync: CompanySecretsSync | null = null;
/**
 * True while the offscreen document's WASM pipeline still needs the current
 * company-secret rules pushed: on service-worker start, after the offscreen
 * document is (re)created following an idle unload, or after a sync that ran
 * while the document was closed. `ensureOffscreen` drains the flag right
 * after the document's message listener is confirmed, so rules are always
 * current before the next detection runs.
 */
let companyRulesDirty = true;

const OFFSCREEN_URL = 'offscreen/offscreen.html';
const SYSTEM_CHECK_OFFSCREEN_URL = 'system-check/system-check-offscreen.html';
const ACTIVE_ICON_PATHS = {
  16: '/assets/icons/active-16.png',
  32: '/assets/icons/active-32.png',
  48: '/assets/icons/active-48.png',
  128: '/assets/icons/active-128.png',
};
const INACTIVE_ICON_PATHS = {
  16: '/assets/icons/inactive-16.png',
  32: '/assets/icons/inactive-32.png',
  48: '/assets/icons/inactive-48.png',
  128: '/assets/icons/inactive-128.png',
};
let offscreenCreating: Promise<void> | null = null;
/**
 * Cached handshake confirming the current offscreen document's onMessage
 * listener is attached. Cleared when the offscreen is closed so the next
 * ensureOffscreen re-handshakes the freshly created document.
 */
let offscreenReady: Promise<void> | null = null;
const canceledDetectionTombstones = createCanceledDetectionTombstones();
let offscreenBusyCount = 0;
let offscreenIdleTimer: ReturnType<typeof setTimeout> | null = null;
let lastOffscreenActivityAt = 0;
let lastSupportedPageActivityAt = 0;
let lastSupportedPageActivityTabId: number | null = null;
let activityWarmupInFlight: Promise<void> | null = null;

function invalidateOffscreenReady(): void {
  offscreenReady = null;
}

function clearOffscreenIdleTimer(): void {
  if (!offscreenIdleTimer) return;
  clearTimeout(offscreenIdleTimer);
  offscreenIdleTimer = null;
}

function canceledResponse(requestId: string): DetectionCanceledResponse {
  return {
    type: 'DETECTION_CANCELED',
    payload: { requestId },
  };
}

function rememberCanceledDetection(requestId: string): void {
  canceledDetectionTombstones.remember(requestId);
}

function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Timed out waiting for offscreen cancellation')), ms);
  });
}

async function closeOffscreenBestEffort(): Promise<void> {
  clearOffscreenIdleTimer();
  try {
    const existing = await (chrome.offscreen as any).hasDocument();
    if (existing) {
      await (chrome.offscreen as any).closeDocument();
    }
  } catch {
    // Best effort: Chrome may already have torn down the document.
  } finally {
    invalidateOffscreenReady();
    // A freshly created offscreen document starts with an empty WASM rule
    // set; mark the rules dirty so ensureOffscreen re-pushes them.
    companyRulesDirty = true;
  }
}

function isSupportedPageUrl(
  url: string | undefined,
  settings: Awaited<ReturnType<typeof loadSettings>>,
): boolean {
  return Boolean(url && settings.curatedUrls.some((curatedUrl) => url.startsWith(curatedUrl)));
}

async function hasRecentForegroundSupportedPageActivity(
  settings: Awaited<ReturnType<typeof loadSettings>>,
): Promise<boolean> {
  if (!settings.keepLocalAiLoadedWhileActive) return false;
  if (!lastSupportedPageActivityTabId) return false;
  if (Date.now() - lastSupportedPageActivityAt > LOCAL_AI_ACTIVITY_WINDOW_MS) return false;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return Boolean(
    activeTab?.id === lastSupportedPageActivityTabId && isSupportedPageUrl(activeTab.url, settings),
  );
}

async function scheduleOffscreenIdleUnload(): Promise<void> {
  clearOffscreenIdleTimer();
  if (offscreenBusyCount > 0) return;

  const settings = await loadSettings();
  if (settings.localAiUnloadTimeoutMs === null) return;

  const existing = await (chrome.offscreen as any).hasDocument();
  if (!existing) return;

  const activePageKeepsRuntime = await hasRecentForegroundSupportedPageActivity(settings);
  const lastRelevantActivityAt = Math.max(
    lastOffscreenActivityAt,
    activePageKeepsRuntime ? lastSupportedPageActivityAt : 0,
  );
  const elapsedMs = Date.now() - lastRelevantActivityAt;
  const remainingMs = Math.max(0, settings.localAiUnloadTimeoutMs - elapsedMs);

  if (remainingMs === 0) {
    await closeOffscreenBestEffort();
    return;
  }

  offscreenIdleTimer = setTimeout(() => {
    void scheduleOffscreenIdleUnload();
  }, remainingMs);
}

async function withOffscreenOperation<T>(operation: () => Promise<T>): Promise<T> {
  clearOffscreenIdleTimer();
  offscreenBusyCount += 1;
  try {
    await ensureOffscreen();
    return await operation();
  } finally {
    offscreenBusyCount = Math.max(0, offscreenBusyCount - 1);
    lastOffscreenActivityAt = Date.now();
    void scheduleOffscreenIdleUnload();
  }
}

async function persistWarmupOutcome(status: NerStatusResponse['payload']): Promise<void> {
  if (status.state === 'failed' || status.state === 'unavailable') {
    const reason = status.message ?? 'Local AI failed to load.';
    const settings = await loadSettings();
    if (settings.nerProvider === 'transformers') {
      await saveSettings({ nerProvider: 'off' });
    }
    await recordLoadFailure(reason);
    return;
  }
  await recordRuntimeState(status.state);
}

async function applyCriticalLocalAiRecommendation(
  result: SystemCheckResult,
): Promise<SystemCheckResult> {
  if (result.recommendation !== 'auto-disable-local-ai' || result.lowMemoryOverride) {
    return result;
  }

  const settings = await loadSettings();
  if (settings.nerProvider === 'transformers') {
    await saveSettings({ nerProvider: 'off' });
    await closeOffscreenBestEffort();
    return recordLowMemoryAutoDisable(result);
  }

  if (settings.nerProvider === 'off' && result.localAiState === 'enabled') {
    return recordUserLocalAiOff(result);
  }

  return result;
}

const SYSTEM_SIGNALS_BUSY_POLL_MS = 250;
const SYSTEM_SIGNALS_BUSY_LIMIT_MS = 15_000;

/**
 * Wait (bounded) until no detection/warm-up is using the offscreen document.
 * The system check must evict the detection document to run its own worker,
 * so tearing it down mid-detection would abort the user's paste pipeline.
 */
async function waitForOffscreenIdle(): Promise<void> {
  const deadline = Date.now() + SYSTEM_SIGNALS_BUSY_LIMIT_MS;
  while (offscreenBusyCount > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, SYSTEM_SIGNALS_BUSY_POLL_MS));
  }
}

/**
 * Restore the Local AI runtime after the system check evicted the detection
 * document. Only acts when Local AI is enabled and the user is actively on a
 * supported page (i.e. the moment where losing the loaded model hurts); the
 * warm-up itself re-checks the resource gate before loading the model.
 *
 * Callers must invoke this only AFTER the rebuilt result has been persisted,
 * because the warm-up path re-reads the stored system check result.
 */
async function restoreLocalAiAfterSystemCheck(): Promise<void> {
  try {
    const settings = await loadSettings();
    if (settings.nerProvider !== 'transformers') return;
    if (activityWarmupInFlight) return;
    if (!(await hasRecentForegroundSupportedPageActivity(settings))) return;
    const systemStatus = (await ensureSystemCheckResult()).payload;
    if (!shouldAutoWarmLocalAi(settings, systemStatus, null)) return;
    // Fire-and-forget: the model load takes seconds, and neither the RE_RUN
    // response nor the popup should wait for it. The in-flight guard keeps
    // this from racing a concurrent activity warm-up.
    activityWarmupInFlight = runLocalAiWarmup(settings).finally(() => {
      activityWarmupInFlight = null;
    });
  } catch (err) {
    console.warn('[PG:background] Local AI restore after system check failed:', err);
  }
}

async function collectPassiveSignals(): Promise<SystemSignalsResponse['payload']> {
  // Never evict the detection document while a detection is in flight; once
  // idle, the document must go because Chrome allows only one offscreen
  // document at a time and the system check needs its own.
  await waitForOffscreenIdle();
  await closeOffscreenBestEffort();
  try {
    await (chrome.offscreen as any).createDocument({
      url: SYSTEM_CHECK_OFFSCREEN_URL,
      reasons: ['WORKERS'],
      justification: 'Passive browser memory and WebGPU compatibility check',
    });
    const signalsResponse: SystemSignalsResponse = await chrome.runtime.sendMessage({
      type: 'COLLECT_SYSTEM_SIGNALS',
    });
    return signalsResponse.payload;
  } finally {
    await closeOffscreenBestEffort();
  }
}

async function runPassiveSystemCheck(): Promise<SystemCompatibilityStatusResponse> {
  const previous = await loadSystemCheckResult();
  if (previous) {
    return {
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: await reconcileSystemCheckWithSettings(previous),
    };
  }

  const signals = await collectPassiveSignals();
  const result = await applyCriticalLocalAiRecommendation(buildSystemCheckResult(signals));
  await saveSystemCheckResult(result);
  // The check evicted the detection document; bring the runtime back before
  // the user's next paste if they are actively working on a supported page.
  await restoreLocalAiAfterSystemCheck();
  return { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: result };
}

async function ensureSystemCheckResult(): Promise<SystemCompatibilityStatusResponse> {
  const existing = await loadSystemCheckResult();
  if (existing) {
    return {
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: await reconcileSystemCheckWithSettings(existing),
    };
  }
  return runPassiveSystemCheck();
}

async function reconcileSystemCheckWithSettings(
  result: SystemCheckResult,
): Promise<SystemCheckResult> {
  if (result.localAiState !== 'off-low-memory-auto' || result.tier === 'critical') {
    return result;
  }

  const settings = await loadSettings();
  if (settings.nerProvider !== 'off') return result;

  const next: SystemCheckResult = {
    ...result,
    localAiState: 'enabled',
    criticalModal: 'none',
    lowMemoryOverride: false,
    recommendationDeclinedAt: undefined,
    loadFailure: undefined,
  };
  await saveSettings({ nerProvider: 'transformers' });
  await saveSystemCheckResult(next);
  return next;
}

async function cancelOffscreenBestEffort(requestId: string): Promise<void> {
  try {
    await ensureOffscreen();
    const request: CancelDetectionRequest = {
      type: 'CANCEL_DETECTION',
      payload: { requestId },
    };
    await Promise.race([chrome.runtime.sendMessage(request), timeout(500)]);
  } catch {
    // If the offscreen document is busy in a long model/WASM call, it may not
    // process CANCEL_DETECTION promptly. Tear it down so extension UI (popup,
    // options) remains responsive; the next detection recreates it.
    await closeOffscreenBestEffort();
  }
}

async function persistResolvedNerModel(
  config: DetectPiiRequest['payload']['config'],
): Promise<void> {
  if (config?.ner_provider !== 'transformers' || !config.ner_model) return;

  try {
    const request: GetNerStatusRequest = {
      type: 'GET_NER_STATUS',
      payload: { config },
    };
    const response: NerStatusResponse = await chrome.runtime.sendMessage(request);
    const resolvedModel = response?.payload?.model;
    if (
      response?.payload?.state === 'ready' &&
      resolvedModel &&
      resolvedModel !== config.ner_model
    ) {
      await saveSettings({ nerModel: resolvedModel });
    }
  } catch {
    // Best effort only. Detection already succeeded; a future popup/status
    // refresh can still display the resolved offscreen status.
  }
}

/**
 * The actual warm-up sequence: ensure the offscreen document, run one dummy
 * detection through the pipeline (which loads the model), and persist the
 * resulting runtime state.
 */
async function runLocalAiWarmup(settings: Awaited<ReturnType<typeof loadSettings>>): Promise<void> {
  const config = detectionOptionsFromSettings(settings);
  try {
    await withOffscreenOperation(async () => {
      await chrome.runtime.sendMessage({
        type: 'DETECT_PII',
        payload: {
          requestId: `local-ai-active-page-warmup-${Date.now()}`,
          text: 'Alice from Acme visited Berlin.',
          config,
        },
      } satisfies DetectPiiRequest);
      const status: NerStatusResponse = await chrome.runtime.sendMessage({
        type: 'GET_NER_STATUS',
        payload: { config },
      });
      await persistWarmupOutcome(status.payload);
    });
  } catch (err) {
    const fallback = fallbackNerStatus(
      config.ner_provider ?? settings.nerProvider,
      err instanceof Error ? err.message : String(err),
    );
    await persistWarmupOutcome(fallback);
  }
}

async function warmUpLocalAiFromActivity(
  settings: Awaited<ReturnType<typeof loadSettings>>,
): Promise<void> {
  if (!settings.autoWarmLocalAiOnActiveSupportedPage || activityWarmupInFlight) return;

  const systemStatus = (await ensureSystemCheckResult()).payload;
  if (!shouldAutoWarmLocalAi(settings, systemStatus, null)) return;

  activityWarmupInFlight = runLocalAiWarmup(settings).finally(() => {
    activityWarmupInFlight = null;
  });

  await activityWarmupInFlight;
}

async function recordSupportedPageActivity(
  sender: chrome.runtime.MessageSender,
  visible: boolean,
): Promise<void> {
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') return;

  if (!visible) {
    if (lastSupportedPageActivityTabId === tabId) {
      lastSupportedPageActivityTabId = null;
    }
    void scheduleOffscreenIdleUnload();
    return;
  }

  const settings = await loadSettings();
  if (!settings.enabled || settings.nerProvider === 'off') return;
  if (!isSupportedPageUrl(sender.tab?.url, settings)) return;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id !== tabId) return;

  lastSupportedPageActivityAt = Date.now();
  lastSupportedPageActivityTabId = tabId;
  void scheduleOffscreenIdleUnload();
  void warmUpLocalAiFromActivity(settings);
}

/**
 * Wait until the offscreen document's `onMessage` listener is attached. After
 * `chrome.offscreen.createDocument` resolves the page exists, but its bundle
 * loads asynchronously, so forwarded messages can throw "Receiving end does
 * not exist" until the listener registers. Ping with a short backoff until we
 * get a pong (or give up after ~1s — at which point any forwarded call will
 * surface its own error).
 */
async function waitForOffscreenReady(attempts = 20, delayMs = 50): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    try {
      const pong = await chrome.runtime.sendMessage({ type: 'OFFSCREEN_PING' });
      if ((pong as { type?: string } | undefined)?.type === 'OFFSCREEN_PONG') return;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!/Receiving end does not exist|message channel closed/i.test(message)) {
        return;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

/**
 * Push the current company-secret rules to the offscreen document's WASM
 * pipeline. Best effort: when the offscreen document is not running the
 * send fails and the dirty flag stays set, so the next `ensureOffscreen`
 * (i.e. the next detection or warm-up) retries. This never creates the
 * offscreen document by itself.
 */
async function pushCompanyRules(): Promise<void> {
  const rules = companySecretsSync?.getActiveRules() ?? [];
  if (rules.length === 0) {
    companyRulesDirty = false;
    return;
  }
  try {
    const request: UpdateCompanyRulesRequest = {
      type: 'UPDATE_COMPANY_RULES',
      payload: { rules },
    };
    const response = (await chrome.runtime.sendMessage(request)) as
      UpdateCompanyRulesResultResponse | undefined;
    if (response?.type === 'UPDATE_COMPANY_RULES_RESULT') {
      if (response.payload.error) {
        console.warn('[PG:background] Company rules update failed:', response.payload.error);
        return; // keep dirty so the next ensureOffscreen retries
      }
      if (response.payload.rejected.length > 0) {
        console.warn(
          '[PG:background] Company rules partially applied:',
          response.payload.accepted,
          'accepted,',
          response.payload.rejected.length,
          'rejected:',
          response.payload.rejected.map((r) => `${r.reason} @#${r.index}`).join('; '),
        );
      }
      // Phase R3.2: the Rust pipeline is the regex authority. Its report is
      // what prunes JS-side activeRules (a JS RegExp failure is only a hint —
      // the dialects diverge in both directions). `rules` is still the exact
      // batch that was sent: getActiveRules() returns the live reference and
      // applyRuntimeReport replaces (never mutates) the array.
      if (companySecretsSync) {
        await companySecretsSync.applyRuntimeReport(rules, response.payload);
      }
    }
    companyRulesDirty = false;
  } catch (err) {
    console.warn('[PG:background] Failed to push company rules:', err);
  }
}

/**
 * Ensure the offscreen document exists AND its message listener is attached.
 * Concurrent callers serialise on a single creation promise and a single
 * handshake promise so a second caller can't slip through with hasDocument
 * returning true before the listener has registered.
 */
async function ensureOffscreen(): Promise<void> {
  const existing = await (chrome.offscreen as any).hasDocument();
  if (!existing) {
    invalidateOffscreenReady();
    if (offscreenCreating) {
      await offscreenCreating;
    } else {
      offscreenCreating = (chrome.offscreen as any).createDocument({
        url: OFFSCREEN_URL,
        reasons: ['WORKERS'],
        justification: 'WASM PII detection pipeline',
      });
      try {
        await offscreenCreating;
      } finally {
        offscreenCreating = null;
      }
    }
  }

  if (!offscreenReady) {
    offscreenReady = waitForOffscreenReady();
  }
  await offscreenReady;

  // Company-secret rules must be in the pipeline before the first detection
  // that could need them; this is the single choke point after (re)creation.
  if (companyRulesDirty) {
    await pushCompanyRules();
  }
}

/** Handle messages from content scripts and popup. */
chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  const message = asMessage(rawMessage, 'background');
  if (!message || !isBackgroundRequest(message)) {
    return false;
  }

  let responded = false;
  const safeSendResponse = (response: Message | BackgroundAckResponse): void => {
    responded = true;
    sendResponse(response);
  };

  handleMessage(message, sender, safeSendResponse).catch((err) => {
    console.error('[PG:background] Message handling failed:', err);
    if (!responded) {
      safeSendResponse({ error: err instanceof Error ? err.message : String(err) });
    }
  });
  return true; // keep channel open for async response
});

/**
 * OPEN_OPTIONS_PAGE allowlist (Phase R2.4): the message's URL must be this
 * extension's own options page. The exact extension origin is resolved at
 * call time from chrome.runtime so the check stays valid across extension
 * reloads (the runtime id changes on unpacked builds).
 */
export function isAllowlistedOpenOptionsPageUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048 || rawUrl.length === 0) {
    return false;
  }
  if (typeof chrome === 'undefined' || !chrome.runtime?.getURL) return false;
  try {
    const optionsPage = new URL(chrome.runtime.getURL('/options/options.html'));
    // Normalize away a possible double leading slash (getURL called with an
    // absolute path, or mocked URLs that concatenate the runtime origin by
    // simple string interpolation).
    const normalizedPath = (p: string): string => `/${p.replace(/^\/+/, '')}`;
    const requested = new URL(rawUrl);
    return (
      requested.protocol === optionsPage.protocol &&
      requested.host === optionsPage.host &&
      normalizedPath(requested.pathname) === normalizedPath(optionsPage.pathname)
    );
  } catch {
    return false;
  }
}

function isBackgroundRequest(message: Message): boolean {
  return (
    message.type === 'DETECT_PII' ||
    message.type === 'CANCEL_DETECTION' ||
    message.type === 'GET_NER_STATUS' ||
    message.type === 'OPEN_OPTIONS_PAGE' ||
    message.type === 'GET_SYSTEM_COMPATIBILITY_STATUS' ||
    message.type === 'SET_LOCAL_AI_DETECTION' ||
    message.type === 'WARM_UP_LOCAL_AI' ||
    message.type === 'SUPPORTED_PAGE_ACTIVITY' ||
    message.type === 'DISMISS_CRITICAL_LOCAL_AI_MODAL' ||
    message.type === 'RE_RUN_SYSTEM_CHECK' ||
    message.type === 'APPLY_CRITICAL_RECOMMENDATION'
  );
}

async function handleMessage(
  message: Message,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: Message | BackgroundAckResponse) => void,
): Promise<void> {
  switch (message.type) {
    case 'DETECT_PII': {
      const settings = await loadSettings();
      const config = detectionOptionsFromSettings(settings, message.payload.config);
      const request: DetectPiiRequest = {
        ...message,
        payload: { ...message.payload, config },
      };
      // Forward to offscreen document and relay response back. If explicit
      // cancellation force-closes the offscreen document, translate the broken
      // message channel back into a normal cancellation response.
      try {
        const response = await withOffscreenOperation(async () => {
          const forwardedResponse = await chrome.runtime.sendMessage(request);
          if ((forwardedResponse as PiiResultResponse | undefined)?.type === 'PII_RESULT') {
            await persistResolvedNerModel(config);
          }
          return forwardedResponse;
        });
        sendResponse(response);
      } catch (err) {
        if (canceledDetectionTombstones.consume(message.payload.requestId)) {
          sendResponse(canceledResponse(message.payload.requestId));
          break;
        }
        sendResponse({
          type: 'PII_RESULT',
          payload: { requestId: message.payload.requestId, spans: [], timings: { totalMs: 0 } },
          error: err instanceof Error ? err.message : String(err),
        });
      }
      break;
    }

    case 'CANCEL_DETECTION': {
      const { requestId } = message.payload;
      rememberCanceledDetection(requestId);
      sendResponse(canceledResponse(requestId));
      void cancelOffscreenBestEffort(requestId);
      break;
    }

    case 'GET_NER_STATUS': {
      const settings = await loadSettings();
      const config = detectionOptionsFromSettings(settings, message.payload?.config);
      if (config.ner_provider === 'off') {
        sendResponse({
          type: 'NER_STATUS',
          payload: fallbackNerStatus('off', 'Local AI detection is turned off.'),
        } satisfies NerStatusResponse);
        break;
      }

      const request: GetNerStatusRequest = {
        type: 'GET_NER_STATUS',
        payload: { config },
      };
      try {
        const response: NerStatusResponse = await withOffscreenOperation(() =>
          chrome.runtime.sendMessage(request),
        );
        sendResponse(response);
      } catch (err) {
        sendResponse({
          type: 'NER_STATUS',
          payload: fallbackNerStatus(
            config.ner_provider ?? settings.nerProvider,
            err instanceof Error ? err.message : String(err),
          ),
        } satisfies NerStatusResponse);
      }
      break;
    }

    case 'OPEN_OPTIONS_PAGE': {
      const req = message as OpenOptionsPageRequest;
      if (!isAllowlistedOpenOptionsPageUrl(req.payload.url)) {
        // Defense in depth: the request may come from any context sharing
        // chrome.runtime. Only our own options page may be opened — anything
        // else (arbitrary https page, javascript: URL, vendored page) is
        // logged and rejected instead of opened in a new tab.
        console.warn(
          '[PG:background] OPEN_OPTIONS_PAGE blocked non-allowlisted URL:',
          req.payload.url,
        );
        sendResponse({ error: 'OPEN_OPTIONS_PAGE URL is not the options page' });
        break;
      }
      await chrome.tabs.create({ url: req.payload.url });
      sendResponse({ ok: true } satisfies OperationAcknowledged);
      break;
    }

    case 'GET_SYSTEM_COMPATIBILITY_STATUS': {
      const response = await ensureSystemCheckResult();
      sendResponse(response);
      break;
    }

    case 'WARM_UP_LOCAL_AI': {
      const settings = await loadSettings();
      const config = detectionOptionsFromSettings(settings, message.payload?.config);
      if (config.ner_provider === 'off') {
        sendResponse({
          type: 'NER_STATUS',
          payload: fallbackNerStatus('off', 'Local AI detection is turned off.'),
        } satisfies NerStatusResponse);
        break;
      }

      try {
        const status: NerStatusResponse = await withOffscreenOperation(async () => {
          await chrome.runtime.sendMessage({
            type: 'DETECT_PII',
            payload: {
              requestId: `local-ai-warmup-${Date.now()}`,
              text: 'Alice from Acme visited Berlin.',
              config,
            },
          } satisfies DetectPiiRequest);
          return chrome.runtime.sendMessage({ type: 'GET_NER_STATUS', payload: { config } });
        });
        await persistWarmupOutcome(status.payload);
        sendResponse(status);
      } catch (err) {
        const fallback = fallbackNerStatus(
          config.ner_provider ?? settings.nerProvider,
          err instanceof Error ? err.message : String(err),
        );
        await persistWarmupOutcome(fallback);
        sendResponse({ type: 'NER_STATUS', payload: fallback } satisfies NerStatusResponse);
      }
      break;
    }

    case 'SUPPORTED_PAGE_ACTIVITY': {
      await recordSupportedPageActivity(sender, message.payload.visible);
      sendResponse({ ok: true } satisfies OperationAcknowledged);
      break;
    }

    case 'RE_RUN_SYSTEM_CHECK': {
      const signals = await collectPassiveSignals();
      const previous = await loadSystemCheckResult();
      const rebuilt = buildSystemCheckResult(signals, Date.now(), previous);
      await saveSystemCheckResult(rebuilt);

      const settings = await loadSettings();
      const pendingCriticalRecommendation =
        rebuilt.recommendation === 'auto-disable-local-ai' &&
        settings.nerProvider === 'transformers' &&
        !rebuilt.lowMemoryOverride;

      // Restore after persisting: the warm-up path re-reads the stored check.
      await restoreLocalAiAfterSystemCheck();

      sendResponse({
        type: 'RE_RUN_SYSTEM_CHECK',
        payload: rebuilt,
        pendingCriticalRecommendation,
      });
      break;
    }

    case 'APPLY_CRITICAL_RECOMMENDATION': {
      const current = await loadSystemCheckResult();
      if (!current) {
        sendResponse({ error: 'No stored system check result' } satisfies BackgroundOperationError);
        break;
      }
      if (message.payload.accepted) {
        const settings = await loadSettings();
        if (settings.nerProvider === 'transformers') {
          await saveSettings({ nerProvider: 'off' });
        }
        await closeOffscreenBestEffort();
        const updated = await recordLowMemoryAutoDisable(current);
        sendResponse({
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: updated,
        } satisfies SystemCompatibilityStatusResponse);
      } else {
        const updated = await recordRecommendationDeclined();
        sendResponse({
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: updated ?? current,
        } satisfies SystemCompatibilityStatusResponse);
      }
      break;
    }

    case 'DISMISS_CRITICAL_LOCAL_AI_MODAL': {
      const updated = await markCriticalModalDismissed();
      sendResponse({ ok: true, payload: updated } satisfies DismissCriticalLocalAiModalResponse);
      break;
    }

    case 'SET_LOCAL_AI_DETECTION': {
      const response = await ensureSystemCheckResult();
      if (message.payload.enabled) {
        await saveSettings({ nerProvider: 'transformers' });
        const updated =
          response.payload.tier === 'critical'
            ? await recordLowMemoryOverride()
            : await recordLocalAiEnabled();
        sendResponse({
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: updated ?? response.payload,
        } satisfies SystemCompatibilityStatusResponse);
      } else {
        await saveSettings({ nerProvider: 'off' });
        await closeOffscreenBestEffort();
        const current = await loadSystemCheckResult();
        const updated = current ? await recordUserLocalAiOff(current) : response.payload;
        sendResponse({
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: updated,
        } satisfies SystemCompatibilityStatusResponse);
      }
      break;
    }

    default:
      sendResponse({ error: 'Unknown message type' } satisfies BackgroundOperationError);
  }
}

/**
 * Let content scripts reach `chrome.storage.session`.
 *
 * Session storage is where conversation records go for a profile with
 * cross-session memory switched off: the pairs are the only copy of those
 * originals, and a setting named for not remembering across sessions must not
 * leave them in durable storage. Content scripts are untrusted contexts and
 * cannot read that area until this is set, and the access level does not
 * survive a service-worker restart, so it is set from module scope rather
 * than from an install hook.
 *
 * Nothing depends on this succeeding — a profile where it fails keeps
 * restoration for the life of the page and loses it on reload.
 */
function allowContentScriptSessionStorage(): void {
  const session = chrome.storage?.session as
    | (chrome.storage.StorageArea & {
        setAccessLevel?: (options: { accessLevel: string }) => Promise<void>;
      })
    | undefined;
  if (!session?.setAccessLevel) return;
  void session
    .setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' })
    .catch(() => undefined);
}

allowContentScriptSessionStorage();

/** Initialize default settings on install. */
chrome.runtime.onInstalled.addListener(async () => {
  const settings = await loadSettings();
  await saveSettings(settings);
  await ensureSystemCheckResult();
  await initializeCompanySecrets();

  await updateActiveTabIcon();
});

chrome.runtime.onStartup.addListener(async () => {
  await initializeCompanySecrets();
  void updateActiveTabIcon();
});

async function initializeCompanySecrets(): Promise<void> {
  try {
    const settings = await loadSettings();
    if (settings.companySecrets?.enabled) {
      // Deliberately no ensureOffscreen() here: creating the NER offscreen
      // eagerly would load the whole WASM/NER runtime at browser startup
      // even when nothing is pasted. Rules are pushed by ensureOffscreen
      // (via the dirty flag) before the next detection instead.
      companySecretsSync = new CompanySecretsSync();
      companyRulesDirty = true;
      await companySecretsSync.initialize();
    }
  } catch (e) {
    console.warn('[PG:background] Company secrets initialization failed:', e);
  }
}

// Alarm listener for periodic company secrets sync. The service worker may
// have been killed and re-awoken by this very alarm, in which case
// companySecretsSync is null and must be re-initialized before syncing.
chrome.alarms.onAlarm.addListener((alarm: chrome.alarms.Alarm) => {
  if (alarm.name === 'company-secrets-sync') {
    void (async () => {
      if (!companySecretsSync) {
        await initializeCompanySecrets();
      }
      await companySecretsSync?.sync();
      // Apply immediately when the offscreen document is running; otherwise
      // the dirty flag defers the push to the next ensureOffscreen.
      await pushCompanyRules();
    })();
  }
});

/** Update icon based on active tab URL. */
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    if (lastSupportedPageActivityTabId !== activeInfo.tabId) {
      lastSupportedPageActivityTabId = null;
      void scheduleOffscreenIdleUnload();
    }
    const tab = await chrome.tabs.get(activeInfo.tabId);
    await updateIcon(tab);
  } catch {
    // Tab may not exist.
  }
});

chrome.tabs.onUpdated.addListener(async (_tabId, _changeInfo, tab) => {
  if (typeof tab.id === 'number' && tab.id === lastSupportedPageActivityTabId) {
    const settings = await loadSettings();
    if (!isSupportedPageUrl(tab.url, settings)) {
      lastSupportedPageActivityTabId = null;
      void scheduleOffscreenIdleUnload();
    }
  }
  await updateIcon(tab);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[SETTINGS_KEY]) {
    const previousSettings = changes[SETTINGS_KEY].oldValue;
    const nextSettings = changes[SETTINGS_KEY].newValue;
    // Normalize against the default so the one-time migration that stamps the
    // dtype onto previously-stored settings does not tear down the runtime.
    const previousWebGpuDtype = previousSettings?.nerWebGpuDtype ?? DEFAULT_SETTINGS.nerWebGpuDtype;
    const nextWebGpuDtype = nextSettings?.nerWebGpuDtype ?? DEFAULT_SETTINGS.nerWebGpuDtype;
    if (nextSettings?.nerProvider === 'off') {
      void closeOffscreenBestEffort();
    } else if (previousSettings?.enabled !== false && nextSettings?.enabled === false) {
      // The global toggle stops all detection, so keeping the NER model in
      // memory only burns RAM. Tear it down on the off-transition; leaving it
      // alone on other writes while disabled avoids needless churn.
      void closeOffscreenBestEffort();
    } else if (previousWebGpuDtype !== nextWebGpuDtype) {
      // A loaded pipeline pins its ONNX artifact (and its GPU/wasm memory).
      // Closing the offscreen document frees it; the next detection recreates
      // the document and loads the newly selected artifact.
      void closeOffscreenBestEffort();
    } else {
      void scheduleOffscreenIdleUnload();
    }
    void updateActiveTabIcon();
  }
});

async function updateActiveTabIcon(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    await updateIcon(tab);
  }
}

async function updateIcon(tab: chrome.tabs.Tab): Promise<void> {
  if (typeof tab.id !== 'number') return;

  const settings = await loadSettings();
  const isMonitored = Boolean(
    tab.url && settings.curatedUrls.some((url) => tab.url!.startsWith(url)),
  );
  const iconPath = settings.enabled && isMonitored ? ACTIVE_ICON_PATHS : INACTIVE_ICON_PATHS;

  await chrome.action.setIcon({ path: iconPath, tabId: tab.id });
  await chrome.action.setBadgeText({ text: '', tabId: tab.id });
}
