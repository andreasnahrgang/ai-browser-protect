import { errorMessage } from '../../shared/protocol/error-message';
import { createLogger, fireAndForget } from '../../shared/logging';
import {
  DETECTION_OFFSCREEN_URL,
  SYSTEM_CHECK_OFFSCREEN_URL,
} from '../../shared/protocol/constants';
import type { ForwardedCancelDetectionRequest } from '../../shared/protocol/message-types';
import {
  isBackgroundOperationError,
  sendMessageTyped,
} from '../../shared/protocol/runtime-transport';
import { loadSettings } from '../../shared/persistence/storage';
import { serializeAfter } from '../../shared/persistence/mutation-chain';
import { isTransientMessagingError } from '../../shared/protocol/transient-errors';
import {
  ensureSupportedPageVisibilityLoaded,
  hasRecentForegroundSupportedPageVisibility,
} from '../supported-page-activity';
import {
  markCompanyRulesDirty,
  pushCompanyRulesIfDirty,
} from '../company-secrets/company-secrets-rules';
import { clearNerStatus } from '../ner-status-cache';

const logger = createLogger('PG:background');

/**
 * Owns every offscreen document this extension creates: the detection document
 * (creation/handshake and the idle unload policy) and the ephemeral
 * system-check document. Chrome allows one document at a time, so creation and
 * teardown of both go through the transition lock below; callers ask for an
 * exclusive document instead of touching `chrome.offscreen`.
 */

const DETECTION_JUSTIFICATION = 'WASM PII detection pipeline';

/**
 * The offscreen API Chrome exposes but `chrome-types` does not declare:
 * `hasDocument()` is what keeps `createDocument` from racing an existing
 * document. One cast here keeps that gap out of every call site.
 */
type OffscreenApi = typeof chrome.offscreen & {
  hasDocument(): Promise<boolean>;
};

export function offscreenApi(): OffscreenApi {
  return chrome.offscreen as OffscreenApi;
}

/**
 * A document a caller needs exclusive use of. Ownership of the URL being open
 * lives here, not in the caller: the operation always sees the document it
 * asked for, and a document of another identity is replaced first.
 */
export interface ExclusiveOffscreenDocument {
  url: string;
  justification: string;
  /** Close the document when the operation settles. Detection documents stay. */
  closeOnFinish?: boolean;
  /**
   * Adopt an open document whose identity is unknown because this module did
   * not create it in the current service-worker lifetime. Only the detection
   * document survives a worker restart, so only its path may adopt.
   */
  adoptInherited?: boolean;
  /** Runs after the document is open and before the operation. */
  onOpen?: (opened: OpenOffscreenOutcome) => Promise<void>;
}

export interface OpenOffscreenOutcome {
  adopted: boolean;
}

/**
 * URL of the document this module has open, or null when none is open or the
 * identity is unknown. Unknown only happens in a fresh service-worker
 * lifetime that inherited a document; the detection document is the only one
 * that outlives the worker, so only its path adopts it.
 */
let openOffscreenUrl: string | null = null;
/**
 * Serialises create/close transitions. Chrome allows one offscreen document,
 * so `hasDocument` → `closeDocument` → `createDocument` is a read-modify-write
 * that the detection and system-check paths must never interleave.
 */
let documentTransition: Promise<unknown> = Promise.resolve();
/**
 * Cached handshake confirming the current offscreen document's onMessage
 * listener is attached. Cleared when the offscreen is closed so the next
 * operation re-handshakes the freshly created document.
 */
let offscreenReady: Promise<void> | null = null;
/**
 * Operations currently using the document. The module is the only writer: it
 * is incremented and decremented by the two entry points below, and when it
 * drains, every `waitForOffscreenIdle` caller is released. Work queued on the
 * transition lock is deliberately not counted: it holds no document yet, so
 * counting it would deadlock a caller waiting for idle.
 */
let offscreenBusyCount = 0;
let offscreenIdleWaiters: Array<() => void> = [];
let offscreenIdleTimer: ReturnType<typeof setTimeout> | null = null;
/**
 * Bumped whenever the idle timer is cancelled. A scheduling run re-reads
 * storage and the document state across awaits; if something invalidated its
 * answer meanwhile (an operation started, the document was reopened), it must
 * neither install a timer nor close the document.
 */
let offscreenIdleScheduleGeneration = 0;
/**
 * When the document was last touched. Zero means unknown: a fresh worker that
 * inherited a document has no timestamp from the previous worker's lifetime,
 * so the idle schedule must not read it as activity at the epoch.
 */
let lastOffscreenActivityAt = 0;

function invalidateOffscreenReady(): void {
  offscreenReady = null;
}

function clearOffscreenIdleTimer(): void {
  offscreenIdleScheduleGeneration += 1;
  if (!offscreenIdleTimer) return;
  clearTimeout(offscreenIdleTimer);
  offscreenIdleTimer = null;
}

function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Timed out waiting for offscreen cancellation')), ms);
  });
}

function withDocumentTransition<T>(task: () => Promise<T>): Promise<T> {
  const serialized = serializeAfter(documentTransition, task);
  documentTransition = serialized.tail;
  return serialized.run;
}

async function closeOffscreenDocument(): Promise<void> {
  clearOffscreenIdleTimer();
  try {
    const existing = await offscreenApi().hasDocument();
    if (existing) {
      await offscreenApi().closeDocument();
    }
  } catch {
    // Best effort: Chrome may already have torn down the document.
  } finally {
    openOffscreenUrl = null;
    invalidateOffscreenReady();
    // A freshly created offscreen document starts with an empty WASM rule
    // set; mark the rules dirty so the next operation re-pushes them.
    markCompanyRulesDirty();
    // The recorded NER status described the pipeline in the closed document;
    // with the document gone there is no loaded model left to describe.
    await clearNerStatus();
  }
}

export function closeOffscreenBestEffort(): Promise<void> {
  return withDocumentTransition(closeOffscreenDocument);
}

/**
 * True when the detection document is the open offscreen document, i.e. the
 * WASM engine may be loaded. An inherited document has an unknown identity
 * until an operation adopts it, so it reads as not open here.
 */
export function isDetectionDocumentOpen(): boolean {
  return openOffscreenUrl === DETECTION_OFFSCREEN_URL;
}

/**
 * Close an idle document unless an operation claimed it by the time the
 * transition runs. The idle computation happens outside the lock, and a
 * detection can queue its open behind a transition that was already running,
 * so the busy check has to be repeated here; checking only before queueing
 * would close the document the detection just opened.
 */
function closeOffscreenIfIdle(): Promise<void> {
  return withDocumentTransition(async () => {
    if (offscreenBusyCount > 0) return;
    await closeOffscreenDocument();
  });
}

/**
 * Close the document unless another detection is still using it. A cancelled
 * request keeps its own operation counted until the forwarded call settles, so
 * a count above one means another tab is mid-detection: tearing the document
 * down there would fail that caller's paste for a cancellation it never asked
 * for. When the cancelled request is the last one, closing is the only way to
 * recover a document that stopped answering.
 */
function closeOffscreenIfLastOperation(): Promise<void> {
  return withDocumentTransition(async () => {
    if (offscreenBusyCount > 1) return;
    await closeOffscreenDocument();
  });
}

/**
 * Make `document.url` the one open offscreen document. A document of another
 * identity is closed first; creation always happens here, never at a call
 * site, so this module can vouch for what is open.
 */
async function openOffscreenDocument(
  document: ExclusiveOffscreenDocument,
): Promise<OpenOffscreenOutcome> {
  const existing = await offscreenApi().hasDocument();
  let adopted = false;

  if (!existing) {
    openOffscreenUrl = null;
  } else if (
    openOffscreenUrl === null &&
    document.adoptInherited &&
    (await waitForOffscreenReady(document.url))
  ) {
    // An inherited document is only ours when it identifies itself: both
    // offscreen documents answer the same ping, so liveness alone would adopt
    // the system-check document as the detection pipeline. A mismatch falls
    // through to the replacement below.
    openOffscreenUrl = document.url;
    adopted = true;
    // Adopting a document is the first activity we can vouch for: the worker
    // may have just woken, so the idle clock starts here rather than staying
    // unseeded and being reaped immediately.
    lastOffscreenActivityAt = Date.now();
  }

  if (openOffscreenUrl !== document.url) {
    if (existing) await closeOffscreenDocument();
    openOffscreenUrl = document.url;
    invalidateOffscreenReady();
    await offscreenApi().createDocument({
      url: document.url,
      reasons: ['WORKERS'],
      justification: document.justification,
    });
  }

  return { adopted };
}

async function openOffscreenDocumentAndPrepare(
  document: ExclusiveOffscreenDocument,
): Promise<void> {
  const { adopted } = await openOffscreenDocument(document);
  await document.onOpen?.({ adopted });
}

/**
 * Arm the idle close of the detection document — and close it right away when
 * the idle window has already elapsed.
 *
 * Four exits leave the document alone without a trace: work is still in
 * flight, `localAiUnloadTimeoutMs` is null (never unload), no document exists
 * to close, or another schedule started while one of the awaits below was
 * open. Every read is followed by that generation check because
 * {@link clearOffscreenIdleTimer} bumps the generation, so a stale schedule
 * must not arm a timer the newer one has already replaced.
 *
 * The immediate arm matters to callers that treat this as the gentle choice:
 * `applySettingsChange` picks it over {@link closeOffscreenBestEffort} when no
 * setting forces a teardown, yet a model already past its idle window still
 * closes in that call.
 */
export async function scheduleOffscreenIdleUnload(): Promise<void> {
  clearOffscreenIdleTimer();
  const generation = offscreenIdleScheduleGeneration;
  if (offscreenBusyCount > 0) return;

  const settings = await loadSettings();
  if (generation !== offscreenIdleScheduleGeneration) return;
  if (settings.localAiUnloadTimeoutMs === null) return;

  const existing = await offscreenApi().hasDocument();
  if (generation !== offscreenIdleScheduleGeneration) return;
  if (!existing) return;

  const visibility = await ensureSupportedPageVisibilityLoaded();
  const activePageKeepsRuntime = await hasRecentForegroundSupportedPageVisibility(
    settings,
    visibility,
  );
  if (generation !== offscreenIdleScheduleGeneration) return;
  if (lastOffscreenActivityAt === 0) {
    // The document's timestamp did not survive a worker restart. Anchor the
    // full timeout here instead of treating the epoch as the last touch, so
    // the inherited document gets a normal idle window before it is closed.
    lastOffscreenActivityAt = Date.now();
  }
  const lastRelevantActivityAt = Math.max(
    lastOffscreenActivityAt,
    activePageKeepsRuntime ? visibility.at : 0,
  );
  const remainingMs = Math.max(
    0,
    settings.localAiUnloadTimeoutMs - (Date.now() - lastRelevantActivityAt),
  );

  if (remainingMs === 0) {
    await closeOffscreenIfIdle();
    return;
  }

  offscreenIdleTimer = setTimeout(() => {
    void fireAndForget(scheduleOffscreenIdleUnload(), 'offscreen idle unload', logger);
  }, remainingMs);
}

function finishOperation(): void {
  offscreenBusyCount = Math.max(0, offscreenBusyCount - 1);
  lastOffscreenActivityAt = Date.now();
  void fireAndForget(scheduleOffscreenIdleUnload(), 'offscreen idle unload', logger);
  if (offscreenBusyCount === 0) releaseIdleWaiters();
}

const DETECTION_DOCUMENT: ExclusiveOffscreenDocument = {
  url: DETECTION_OFFSCREEN_URL,
  justification: DETECTION_JUSTIFICATION,
  adoptInherited: true,
  onOpen: ({ adopted }) => prepareDetectionDocument(adopted),
};

/**
 * The ephemeral document that collects passive system signals. It always gets
 * created for one collection, so its handshake is never cached: the caller may
 * only message it once this listener answers a ping.
 */
export const SYSTEM_CHECK_DOCUMENT: ExclusiveOffscreenDocument = {
  url: SYSTEM_CHECK_OFFSCREEN_URL,
  justification: 'Passive browser memory and WebGPU compatibility check',
  closeOnFinish: true,
  onOpen: async () => {
    // createDocument resolves once the page exists, but its bundle attaches the
    // onMessage listener asynchronously; a signal request in that gap fails
    // with "Receiving end does not exist". Hold the collection until the
    // document answers, the same barrier the detection document uses.
    if (!(await waitForOffscreenReady())) {
      throw new Error('System-check offscreen document did not answer the readiness handshake');
    }
  },
};

/**
 * Run a detection/warm-up operation against the shared detection document.
 * Only the open phase takes the transition lock: detections may run in
 * parallel, but none can open a document while an exclusive document (the
 * system check) is open.
 */
export async function withDetectionOperation<T>(operation: () => Promise<T>): Promise<T> {
  await withDocumentTransition(async () => {
    clearOffscreenIdleTimer();
    await openOffscreenDocumentAndPrepare(DETECTION_DOCUMENT);
    offscreenBusyCount += 1;
  });

  try {
    // Tenant rules can be resolved or changed while this document stays open:
    // a warm-up may open it before the first DETECT_PII resolves them, and an
    // alarm sync later replaces the set. Draining on every operation entry —
    // not only when the pipeline is first created — is what keeps those rules
    // from trailing the document by a whole worker lifetime. The busy count is
    // already claimed above, so the idle reaper cannot evict the document
    // while the rules are in flight.
    await pushCompanyRulesIfDirty();
    return await operation();
  } finally {
    finishOperation();
  }
}

/**
 * Open `document` with no other offscreen document able to take the slot until
 * the operation settles, then close it again when `closeOnFinish` is set. The
 * idle wait runs inside the lock so a detection that is still using the
 * detection document finishes before it is reaped, while a detection queued
 * behind this transition (and therefore not counted as busy) cannot starve it.
 */
export function withExclusiveOffscreen<T>(
  document: ExclusiveOffscreenDocument,
  operation: () => Promise<T>,
): Promise<T> {
  return withDocumentTransition(async () => {
    await waitForOffscreenIdle();
    clearOffscreenIdleTimer();
    offscreenBusyCount += 1;
    try {
      await openOffscreenDocumentAndPrepare(document);
      return await operation();
    } finally {
      try {
        if (document.closeOnFinish) await closeOffscreenDocument();
      } finally {
        finishOperation();
      }
    }
  });
}

const SYSTEM_SIGNALS_BUSY_LIMIT_MS = 15_000;

function releaseIdleWaiters(): void {
  const waiters = offscreenIdleWaiters;
  offscreenIdleWaiters = [];
  for (const release of waiters) release();
}

/**
 * Resolve once no detection/warm-up is using the offscreen document.
 *
 * The system check must evict the detection document to run its own worker,
 * so tearing it down mid-detection would abort the user's paste pipeline.
 * Callers get an idle signal from `withDetectionOperation` rather than polling
 * the busy count. The bounded wait is a last resort: an operation wedged on a
 * dead document still lets the system check make progress.
 */
export function waitForOffscreenIdle(timeoutMs = SYSTEM_SIGNALS_BUSY_LIMIT_MS): Promise<void> {
  if (offscreenBusyCount === 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const settle = (): void => {
      clearTimeout(timer);
      const index = offscreenIdleWaiters.indexOf(settle);
      if (index !== -1) offscreenIdleWaiters.splice(index, 1);
      resolve();
    };
    timer = setTimeout(settle, timeoutMs);
    offscreenIdleWaiters.push(settle);
  });
}

export async function cancelDetectionBestEffort(
  requestId: string,
  ownerScope: string,
): Promise<void> {
  try {
    await ensureDetectionDocument();
    const request: ForwardedCancelDetectionRequest = {
      type: 'CANCEL_DETECTION',
      payload: { requestId, ownerScope },
    };
    await Promise.race([sendMessageTyped(request), timeout(500)]);
  } catch {
    // If the offscreen document is busy in a long model/WASM call, it may not
    // process CANCEL_DETECTION promptly. Tear it down so extension UI (popup,
    // options) remains responsive; the next detection recreates it. Skip the
    // teardown while another tab's detection is still running.
    await closeOffscreenIfLastOperation();
  }
}

/** Ensure the detection document exists and its message listener is attached. */
export function ensureDetectionDocument(): Promise<void> {
  return withDocumentTransition(async () => {
    await openOffscreenDocumentAndPrepare(DETECTION_DOCUMENT);
    // This path touches the document without running an operation, so no
    // finishOperation() seeds the idle clock. Without this, a cancel that
    // adopts an inherited document would still look idle since the epoch.
    lastOffscreenActivityAt = Date.now();
  });
}

/**
 * Wait for the detection document's handshake and, when it had to be created
 * rather than adopted, confirm the inherited document really was the detection
 * one. The handshake result is cached because every operation reuses it.
 */
async function prepareDetectionDocument(adopted: boolean): Promise<void> {
  if (!offscreenReady) {
    offscreenReady = openDetectionPipeline(adopted);
  }
  try {
    await offscreenReady;
  } catch (error) {
    offscreenReady = null;
    throw error;
  }
}

async function openDetectionPipeline(adopted: boolean): Promise<void> {
  if (!(await waitForOffscreenReady()) && adopted) {
    // An adopted document that stopped answering cannot serve detection
    // traffic; replace it instead of forwarding into a dead listener.
    await closeOffscreenDocument();
    await openOffscreenDocument(DETECTION_DOCUMENT);
    await waitForOffscreenReady();
  }
}

/**
 * Wait until the offscreen document's `onMessage` listener is attached. After
 * `chrome.offscreen.createDocument` resolves the page exists, but its bundle
 * loads asynchronously, so forwarded messages can throw "Receiving end does
 * not exist" until the listener registers. Ping with a short backoff until we
 * get a pong (or give up after ~1s — at which point any forwarded call will
 * surface its own error).
 *
 * When `expectedUrl` is set, the pong must come from that document. A pong
 * from another document is a definitive no: retrying cannot change which
 * document is open, so the wait ends immediately.
 */
async function waitForOffscreenReady(
  expectedUrl?: string,
  attempts = 20,
  delayMs = 50,
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      const pong = await sendMessageTyped({ type: 'OFFSCREEN_PING' });
      if (!isBackgroundOperationError(pong) && pong.type === 'OFFSCREEN_PONG') {
        if (expectedUrl === undefined) return true;
        if (pong.payload.url === expectedUrl) return true;
        return false;
      }
    } catch (err) {
      if (!isTransientMessagingError(errorMessage(err))) {
        return false;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}
