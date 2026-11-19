import { SETTINGS_KEY } from '../shared/persistence/storage';
import { parseSettings } from '../shared/persistence/settings-schema';
import {
  adoptStorageChange,
  readGuarded,
  StorageReadGuard,
} from '../shared/persistence/storage-read-guard';

let debugEnabled = false;
let debugReady: Promise<void> | null = null;
let debugSubscriptionInstalled = false;
const settingsReadGuard = new StorageReadGuard();

/**
 * Read the flag through the shared parser, the same normalization every other
 * settings read applies: an explicit `false` turns breadcrumbs off and an
 * off-contract stored value falls back to the default instead of reading as
 * whatever truthiness the raw blob happens to have.
 */
function readDebugFromSettings(value: unknown): boolean {
  return parseSettings(value).debug;
}

function applyDebugChange(
  changes: Record<string, chrome.storage.StorageChange>,
  areaName: string,
): void {
  if (areaName !== 'local') return;
  adoptStorageChange(changes[SETTINGS_KEY], settingsReadGuard, readDebugFromSettings, (enabled) => {
    debugEnabled = enabled;
  });
}

function applyDebugSettings(result: Record<string, unknown>): void {
  debugEnabled = readDebugFromSettings(result[SETTINGS_KEY]);
}

/**
 * Do not cache the failed read: storage can be briefly unavailable at document
 * boot, and a cached rejection would pin every later call to the default for
 * the rest of the document's life.
 */
function clearFailedDebugRead(): void {
  debugReady = null;
}

/**
 * Start the settings read and storage subscription on first use. Guarded by
 * `debugReady` so callers share one in-flight read; the subscription is
 * installed once even if that read has to be retried.
 */
function ensureDebugFlag(): void {
  if (debugReady) return;
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    debugReady = Promise.resolve();
    return;
  }

  if (!debugSubscriptionInstalled) {
    debugSubscriptionInstalled = true;
    chrome.storage.onChanged.addListener(applyDebugChange);
  }

  debugReady = readGuarded(
    settingsReadGuard,
    () => chrome.storage.local.get(SETTINGS_KEY),
    applyDebugSettings,
  ).catch(clearFailedDebugRead);
}

/**
 * Resolves once the initial settings read has landed, so an entry point can
 * avoid dropping its first breadcrumbs. Later reads arrive through the
 * storage listener and logging stays synchronous.
 */
export function waitForDebugFlag(): Promise<void> {
  ensureDebugFlag();
  return debugReady ?? Promise.resolve();
}

export function isDebugEnabled(): boolean {
  ensureDebugFlag();
  return debugEnabled;
}
