import { type BackgroundAckResponse, type Message } from '../shared/protocol/message-types';
import { asMessage } from '../shared/protocol/message-validation';
import { loadSettings, saveSettings, SETTINGS_KEY } from '../shared/persistence/storage';
import { parseSettings } from '../shared/persistence/settings-schema';
import { backgroundOperationError } from '../shared/protocol/runtime-transport';
import { SYNC_ALARM } from './company-secrets/company-secrets-sync';
import { restoreCompanySecretsStatus } from './company-secrets/company-secrets-status';
import {
  initializeCompanySecrets,
  syncCompanySecretsOnAlarm,
} from './company-secrets/company-secrets-runtime';
import { denyHandlerCaller } from '../shared/protocol/message-authorization';
import { applySettingsChange } from './settings-transitions';
import { ensureSystemCheckResult } from './system-check-runtime';
import { recordNerStatus } from './ner-status-cache';
import { ensureSupportedPageVisibilityLoaded } from './supported-page-activity';
import { forgetTrackedSupportedPage } from './supported-page-activity-handler';
import { isSupportedPageUrl } from './supported-page';
import { updateActiveTabIcon, updateIcon } from './tab-icon';
import { createLogger, fireAndForget } from '../shared/logging';
import { handleMessage, isBackgroundRequest } from './background-routes';
import { ensureContentScriptSessionAccess } from './session-storage-access';

const logger = createLogger('PG:background');

/** Handle messages from content scripts and extension pages. */
chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  const message = asMessage(rawMessage, logger);
  if (!message) return false;

  if (message.type === 'NER_STATUS_CHANGED') {
    // The detection document reports every runtime transition; keeping the
    // latest lets the boot-free status route answer without opening it. The
    // caller policy owns the rule like every other inbound message, so a
    // popup, options page, or content script cannot seed the cache.
    if (
      denyHandlerCaller(
        'background',
        message.type,
        sender,
        logger.warn,
        'Rejected NER status broadcast from untrusted sender',
      )
    ) {
      return false;
    }
    void fireAndForget(recordNerStatus(message.payload), 'NER status record', logger);
    return false;
  }

  if (!isBackgroundRequest(message)) {
    return false;
  }

  const denial = denyHandlerCaller('background', message.type, sender, logger.warn);
  if (denial) {
    sendResponse(denial);
    return false;
  }

  let responded = false;
  const safeSendResponse = (response: Message | BackgroundAckResponse): void => {
    responded = true;
    sendResponse(response);
  };

  handleMessage(message, sender, safeSendResponse).catch((err) => {
    logger.error('Message handling failed:', err);
    if (!responded) {
      safeSendResponse(backgroundOperationError(err));
    }
  });
  return true; // keep channel open for async response
});

/**
 * Start the content-script session-storage grant before the first message can
 * be handled. The status route awaits the same memoized promise, so a content
 * script's session read cannot race this call. Nothing depends on the grant
 * succeeding — see `session-storage-access.ts`.
 */
void ensureContentScriptSessionAccess();

// Start the activity restore off the critical path; its readers await the same
// memoized promise in `supported-page-activity.ts`.
void ensureSupportedPageVisibilityLoaded();

// Restore the last local status so the popup and options page can render
// before (or without) a fresh sync. A missing or malformed record is ignored.
void restoreCompanySecretsStatus();

/** Initialize default settings on install. */
async function initializeOnInstall(): Promise<void> {
  const settings = await loadSettings();
  await saveSettings(settings);
  // A failed probe must not block the rest of install: the next status request
  // retries the collection, and tenant rules and the icon still need setting up.
  const systemCheck = await ensureSystemCheckResult();
  if (!systemCheck.ok) {
    logger.warn('Initial system check failed:', systemCheck.error);
  }
  await initializeCompanySecrets();
  await updateActiveTabIcon();
}

async function initializeOnStartup(): Promise<void> {
  await initializeCompanySecrets();
  await updateActiveTabIcon();
}

chrome.runtime.onInstalled.addListener(() =>
  fireAndForget(initializeOnInstall(), 'onInstalled', logger),
);

chrome.runtime.onStartup.addListener(() =>
  fireAndForget(initializeOnStartup(), 'onStartup', logger),
);

chrome.alarms.onAlarm.addListener((alarm: chrome.alarms.Alarm) => {
  if (alarm.name === SYNC_ALARM) {
    void fireAndForget(syncCompanySecretsOnAlarm(), 'company secrets sync alarm', logger);
  }
});

/** Update icon based on active tab URL. */
chrome.tabs.onActivated.addListener((activeInfo) =>
  fireAndForget(refreshIconForActiveTab(activeInfo.tabId), 'tabs.onActivated', logger),
);

async function refreshIconForActiveTab(tabId: number): Promise<void> {
  // The tracked tab may have been recorded by the previous worker lifetime;
  // decide against the restored record instead of the fresh module state.
  const tracked = await ensureSupportedPageVisibilityLoaded();
  if (tracked.tabId !== tabId) {
    forgetTrackedSupportedPage();
  }
  let tab: chrome.tabs.Tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    // The tab may have closed since it was activated; there is nothing to paint.
    return;
  }
  // A failed paint or settings read is a real error, so it reaches the
  // listener's fireAndForget handler instead of being read as a closed tab.
  await updateIcon(tab);
}

chrome.tabs.onUpdated.addListener((_tabId, _changeInfo, tab) =>
  fireAndForget(refreshIconForTabChange(tab), 'tabs.onUpdated', logger),
);

async function refreshIconForTabChange(tab: chrome.tabs.Tab): Promise<void> {
  const tracked = await ensureSupportedPageVisibilityLoaded();
  if (typeof tab.id === 'number' && tracked.tabId === tab.id) {
    const settings = await loadSettings();
    if (!isSupportedPageUrl(tab.url, settings)) {
      forgetTrackedSupportedPage();
    }
  }
  await updateIcon(tab);
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local' || !changes[SETTINGS_KEY]) return;
  const { oldValue, newValue } = changes[SETTINGS_KEY];
  // Both sides are untrusted stored records. Normalize them here, at the
  // boundary, so the transition compares values rather than the shape of the
  // record that carried them.
  void fireAndForget(
    applySettingsChange(parseSettings(oldValue), parseSettings(newValue)),
    'settings change handling',
    logger,
  );
});
