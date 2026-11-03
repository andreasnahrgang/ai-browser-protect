import { shouldAutoWarmLocalAi } from '../shared/local-ai/warmup-gate';
import type { Settings } from '../shared/protocol/settings-types';
import { loadSettings } from '../shared/persistence/storage';
import { createLogger, fireAndForget } from '../shared/logging';
import { scheduleOffscreenIdleUnload } from './offscreen-documents/offscreen-lifecycle';
import { isLocalAiWarmupInFlight, startLocalAiWarmup } from './local-ai-runtime';
import { ensureSystemCheckResult } from './system-check-runtime';
import { isSupportedPageUrl } from './supported-page';
import {
  clearSupportedPageVisibility,
  ensureSupportedPageVisibilityLoaded,
  noteSupportedPageVisibility,
} from './supported-page-activity';

const logger = createLogger('PG:background');

/**
 * Warm Local AI for an active supported page when the resource gate allows it.
 *
 * This is activation policy, not model residency: the check result decides
 * whether the machine may carry the model, and `local-ai-runtime.ts` performs
 * the one shared load. The in-flight guard keeps an activity report from
 * stacking a second load on a restore or a caller's retry.
 */
async function warmUpLocalAiFromActivity(settings: Settings): Promise<void> {
  if (!settings.autoWarmLocalAiOnActiveSupportedPage || isLocalAiWarmupInFlight()) return;

  const outcome = await ensureSystemCheckResult();
  if (!outcome.ok) return;
  if (!shouldAutoWarmLocalAi(settings, outcome.value, null)) return;

  await startLocalAiWarmup(settings);
}

/**
 * Stop tracking a supported page and let the idle policy re-evaluate.
 *
 * Clearing the record alone does not reschedule the unload, so every caller
 * that forgets a tab must pair the two; keeping the pair here means the policy
 * cannot drift between the tab listeners and the visibility report.
 */
export function forgetTrackedSupportedPage(tabId?: number): void {
  clearSupportedPageVisibility(tabId);
  void fireAndForget(scheduleOffscreenIdleUnload(), 'offscreen idle unload', logger);
}

/**
 * A supported page reports that it became/stayed the foreground tab.
 *
 * This is activation policy, not system-check collection: it decides whether
 * the page may keep the offscreen runtime alive and whether Local AI should be
 * warmed for it. It lives in its own module so the visibility record it mutates
 * stays importable from the offscreen lifecycle without a cycle back here.
 */
export async function recordSupportedPageVisibility(
  sender: chrome.runtime.MessageSender,
  visible: boolean,
): Promise<void> {
  const tabId = sender.tab?.id;
  if (typeof tabId !== 'number') return;

  // A hidden report for the tab recorded before the worker was suspended must
  // match the restored record; otherwise it would leave a stale tracked tab.
  await ensureSupportedPageVisibilityLoaded();
  if (!visible) {
    forgetTrackedSupportedPage(tabId);
    return;
  }

  const settings = await loadSettings();
  if (!settings.enabled || settings.nerProvider === 'off') return;
  if (!isSupportedPageUrl(sender.tab?.url, settings)) return;

  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (activeTab?.id !== tabId) return;

  noteSupportedPageVisibility(tabId);
  // The tab keeps the runtime loaded only while it stays the foreground one,
  // so the idle policy has to re-evaluate the deadline with this visibility.
  void fireAndForget(scheduleOffscreenIdleUnload(), 'offscreen idle unload', logger);
  void fireAndForget(warmUpLocalAiFromActivity(settings), 'auto local AI warm-up', logger);
}
