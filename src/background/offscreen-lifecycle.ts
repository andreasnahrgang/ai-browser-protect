import type {
  CancelDetectionRequest,
  DetectionCanceledResponse,
  Settings,
} from "../shared/message-types";
import { LOCAL_AI_ACTIVITY_WINDOW_MS } from "../shared/constants";
import { loadSettings } from "../shared/storage";

const OFFSCREEN_URL = "offscreen/offscreen.html";

let offscreenCreating: Promise<void> | null = null;
/**
 * Cached handshake confirming the current offscreen document's onMessage
 * listener is attached. Cleared when the offscreen is closed so the next
 * ensureOffscreen re-handshakes the freshly created document.
 */
let offscreenReady: Promise<void> | null = null;
let offscreenBusyCount = 0;
let offscreenIdleTimer: ReturnType<typeof setTimeout> | null = null;
let lastOffscreenActivityAt = 0;
let lastSupportedPageActivityAt = 0;
let lastSupportedPageActivityTabId: number | null = null;

function invalidateOffscreenReady(): void {
  offscreenReady = null;
}

function clearOffscreenIdleTimer(): void {
  if (!offscreenIdleTimer) return;
  clearTimeout(offscreenIdleTimer);
  offscreenIdleTimer = null;
}

export function isSupportedPageUrl(url: string | undefined, settings: Settings): boolean {
  return Boolean(url && settings.curatedUrls.some((curatedUrl) => url.startsWith(curatedUrl)));
}

/** Record the tab that most recently showed a supported page in the foreground. */
export function noteSupportedPageActivity(tabId: number): void {
  lastSupportedPageActivityAt = Date.now();
  lastSupportedPageActivityTabId = tabId;
}

export function clearSupportedPageActivity(tabId: number): void {
  if (lastSupportedPageActivityTabId === tabId) {
    lastSupportedPageActivityTabId = null;
  }
}

/** Untracked tab switched to the foreground: forget the previous supported tab. */
export function resetSupportedPageActivity(): void {
  lastSupportedPageActivityTabId = null;
}

export function isLastSupportedPageTab(tabId: number): boolean {
  return lastSupportedPageActivityTabId === tabId;
}

async function hasRecentForegroundSupportedPageActivity(settings: Settings): Promise<boolean> {
  if (!settings.keepLocalAiLoadedWhileActive) return false;
  if (!lastSupportedPageActivityTabId) return false;
  if (Date.now() - lastSupportedPageActivityAt > LOCAL_AI_ACTIVITY_WINDOW_MS) return false;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return Boolean(
    activeTab?.id === lastSupportedPageActivityTabId
    && isSupportedPageUrl(activeTab.url, settings),
  );
}

export async function scheduleOffscreenIdleUnload(): Promise<void> {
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

export async function withOffscreenOperation<T>(operation: () => Promise<T>): Promise<T> {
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

export async function closeOffscreenBestEffort(): Promise<void> {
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
  }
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
      const pong = await chrome.runtime.sendMessage({ type: "OFFSCREEN_PING" });
      if ((pong as { type?: string } | undefined)?.type === "OFFSCREEN_PONG") return;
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
 * Ensure the offscreen document exists AND its message listener is attached.
 * Concurrent callers serialise on a single creation promise and a single
 * handshake promise so a second caller can't slip through with hasDocument
 * returning true before the listener has registered.
 */
export async function ensureOffscreen(): Promise<void> {
  const existing = await (chrome.offscreen as any).hasDocument();
  if (!existing) {
    invalidateOffscreenReady();
    if (offscreenCreating) {
      await offscreenCreating;
    } else {
      offscreenCreating = (chrome.offscreen as any).createDocument({
        url: OFFSCREEN_URL,
        reasons: ["WORKERS"],
        justification: "WASM PII detection pipeline",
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
}

function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error("Timed out waiting for offscreen cancellation")), ms);
  });
}

export async function cancelOffscreenBestEffort(requestId: string): Promise<void> {
  try {
    await ensureOffscreen();
    const request: CancelDetectionRequest = {
      type: "CANCEL_DETECTION",
      payload: { requestId },
    };
    await Promise.race([
      chrome.runtime.sendMessage(request),
      timeout(500),
    ]);
  } catch {
    // If the offscreen document is busy in a long model/WASM call, it may not
    // process CANCEL_DETECTION promptly. Tear it down so extension UI (popup,
    // options) remains responsive; the next detection recreates it.
    await closeOffscreenBestEffort();
  }
}

export function canceledResponse(requestId: string): DetectionCanceledResponse {
  return {
    type: "DETECTION_CANCELED",
    payload: { requestId },
  };
}
