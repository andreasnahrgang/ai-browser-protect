import type { Settings, NerModelKey, NerProviderMode, NerWebGpuDtype, GroupName, AllowlistEntry, BlocklistEntry, CancelDetectionBehavior, LocalAiUnloadTimeoutMs, TypingReviewMode } from './message-types';
import { ENTITY_TYPES } from './message-types';
import { DEFAULT_CURATED_URLS, DEFAULT_SETTINGS, LOCAL_AI_UNLOAD_TIMEOUT_CHOICES, NER_WEBGPU_DTYPE_CHOICES, runtimeNerModelKey } from './constants';
import { GROUP_NAMES, GROUP_DEFAULT_ON } from './category-groups';
import { isEnforcementMode, isValidSiteKey, normalizeSiteEnforcement } from './enforcement';
import {
  applyKillSwitchLock,
  applyManagedPolicy,
  loadManagedPolicyState,
  stripLockedSettings,
  type ManagedPolicyState,
} from './managed-policy';
import {
  SIGNED_POLICY_STORAGE_KEY,
  selectPolicyState,
  signedPolicyState,
} from './signed-policy';

const SETTINGS_KEY = 'pg_settings';

/** Load extension settings, with managed policy applied on top of local values. */
export async function loadSettings(): Promise<Settings> {
  return (await loadSettingsWithManaged()).settings;
}

/**
 * Load settings and the managed-policy state in one read.
 *
 * Precedence is managed > local > defaults, per field. The returned `managed`
 * state tells callers which fields are locked and which policy values were
 * rejected, so the UI can disable exactly those controls.
 */
export async function loadSettingsWithManaged(): Promise<{ settings: Settings; managed: ManagedPolicyState }> {
  const [result, signedStored, chromeManaged] = await Promise.all([
    chrome.storage.local.get(SETTINGS_KEY),
    chrome.storage.local.get(SIGNED_POLICY_STORAGE_KEY),
    loadManagedPolicyState(),
  ]);
  const local = normalizeSettings(result[SETTINGS_KEY]);
  const signed = signedPolicyState(signedStored[SIGNED_POLICY_STORAGE_KEY], Date.now());
  const managed = applyKillSwitchLock(selectPolicyState(chromeManaged, signed));
  return { settings: applyManagedPolicy(local, managed), managed };
}

/** Effective policy state for lock enforcement: Chrome managed, then signed. */
export async function loadEffectiveManagedPolicyState(): Promise<ManagedPolicyState> {
  const [stored, chromeManaged] = await Promise.all([
    chrome.storage.local.get(SIGNED_POLICY_STORAGE_KEY),
    loadManagedPolicyState(),
  ]);
  return applyKillSwitchLock(
    selectPolicyState(
      chromeManaged,
      signedPolicyState(stored[SIGNED_POLICY_STORAGE_KEY], Date.now()),
    ),
  );
}

/**
 * Save extension settings to chrome.storage.local.
 *
 * Fields controlled by the managed policy are removed from the patch before
 * it is written. Local values for those fields stay untouched, so removing the
 * policy later restores what the user had rather than a half-managed mix.
 */
export async function saveSettings(settings: Partial<Settings>): Promise<void> {
  const [result, managed] = await Promise.all([
    chrome.storage.local.get(SETTINGS_KEY),
    loadEffectiveManagedPolicyState(),
  ]);
  const local = normalizeSettings(result[SETTINGS_KEY]);
  const patch = stripLockedSettings(settings, managed.locked);
  const merged = normalizeSettings({ ...local, ...patch });
  await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
}

function isNerProviderMode(value: unknown): value is NerProviderMode {
  return value === 'off' || value === 'fixture' || value === 'transformers';
}

function isNerModelKey(value: unknown): value is NerModelKey {
  return value === 'ai4privacy' || value === 'bardsai' || value === 'hikmaai';
}

function isNerWebGpuDtype(value: unknown): value is NerWebGpuDtype {
  return (NER_WEBGPU_DTYPE_CHOICES as readonly unknown[]).includes(value);
}

function normalizeGroupsEnabled(raw: unknown): Record<GroupName, boolean> {
  const base: Record<GroupName, boolean> = {} as Record<GroupName, boolean>;
  for (const group of GROUP_NAMES) {
    const stored = raw && typeof raw === 'object' ? (raw as Record<string, unknown>)[group] : undefined;
    base[group] = typeof stored === 'boolean' ? stored : GROUP_DEFAULT_ON[group];
  }
  return base;
}

function normalizeGroupThresholds(raw: unknown): Partial<Record<GroupName, number>> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Partial<Record<GroupName, number>> = {};
  for (const group of GROUP_NAMES) {
    const val = (raw as Record<string, unknown>)[group];
    if (typeof val === 'number' && val >= 0 && val <= 1) {
      result[group] = val;
    }
  }
  return result;
}

function isCancelDetectionBehavior(value: unknown): value is CancelDetectionBehavior {
  return value === 'ask' || value === 'paste-original' || value === 'drop';
}

function isTypingReviewMode(value: unknown): value is TypingReviewMode {
  return value === 'off' || value === 'assistive' || value === 'warn' || value === 'block';
}

function isLocalAiUnloadTimeoutMs(value: unknown): value is LocalAiUnloadTimeoutMs {
  return (LOCAL_AI_UNLOAD_TIMEOUT_CHOICES as readonly unknown[]).includes(value);
}

function normalizeAllowlist(raw: unknown): AllowlistEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is AllowlistEntry =>
    entry !== null &&
    typeof entry === 'object' &&
    typeof entry.pattern === 'string' &&
    entry.scope === 'any' &&
    typeof entry.addedAt === 'number' &&
    (entry.source === 'manual' || entry.source === 'detection')
  );
}

function normalizeBlocklist(raw: unknown): BlocklistEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is BlocklistEntry =>
    entry !== null &&
    typeof entry === 'object' &&
    typeof entry.pattern === 'string' &&
    (entry.scope === 'any' || (ENTITY_TYPES as readonly string[]).includes(entry.scope)) &&
    typeof entry.addedAt === 'number' &&
    (entry.source === 'manual' || entry.source === 'detection')
  );
}

function normalizeSettings(raw: unknown): Settings {
  const candidate = raw && typeof raw === 'object' ? raw as Partial<Settings> : {};
  const settings = { ...DEFAULT_SETTINGS, ...candidate };
  if (
    typeof settings.minConfidence !== 'number'
    || !Number.isFinite(settings.minConfidence)
    || settings.minConfidence <= 0
    || settings.minConfidence > 1
  ) {
    settings.minConfidence = DEFAULT_SETTINGS.minConfidence;
  }
  if (typeof settings.enabled !== 'boolean') {
    settings.enabled = DEFAULT_SETTINGS.enabled;
  }
  if (typeof settings.debug !== 'boolean') {
    settings.debug = DEFAULT_SETTINGS.debug;
  }
  // Finite check only, deliberately no range: the authoritative consumer clamps
  // the applied boost at 1.0 (crate/src/context.rs::apply_context_boost), so any
  // finite value is safe — negatives act as a legitimate confidence penalty.
  if (
    typeof settings.contextBoost !== 'number'
    || !Number.isFinite(settings.contextBoost)
  ) {
    settings.contextBoost = DEFAULT_SETTINGS.contextBoost;
  }
  if (
    typeof settings.contextWindow !== 'number'
    || !Number.isInteger(settings.contextWindow)
    || settings.contextWindow < 0
  ) {
    settings.contextWindow = DEFAULT_SETTINGS.contextWindow;
  }
  if (typeof settings.killSwitch !== 'boolean') {
    settings.killSwitch = false;
  }
  if (!isEnforcementMode(settings.enforcementMode)) {
    settings.enforcementMode = DEFAULT_SETTINGS.enforcementMode;
  }
  settings.siteEnforcement = normalizeSiteEnforcement(settings.siteEnforcement);
  settings.customSites = Array.isArray(settings.customSites)
    ? [...new Set(settings.customSites.filter((site): site is string => isValidSiteKey(site)))].slice(0, 20)
    : [];
  if (!isNerProviderMode(settings.nerProvider)) {
    settings.nerProvider = DEFAULT_SETTINGS.nerProvider;
  }
  if (!isNerModelKey(settings.nerModel)) {
    settings.nerModel = DEFAULT_SETTINGS.nerModel;
  } else {
    settings.nerModel = runtimeNerModelKey(settings.nerModel);
  }
  if (!isNerWebGpuDtype(settings.nerWebGpuDtype)) {
    settings.nerWebGpuDtype = DEFAULT_SETTINGS.nerWebGpuDtype;
  }
  if (settings.sensitivityMode !== 'global' && settings.sensitivityMode !== 'individual') {
    settings.sensitivityMode = 'global';
  }
  if (
    settings.defaultReplacementMode !== 'placeholder' &&
    settings.defaultReplacementMode !== 'synthetic'
  ) {
    settings.defaultReplacementMode = DEFAULT_SETTINGS.defaultReplacementMode;
  }
  if (typeof settings.identityVaultEnabled !== 'boolean') {
    settings.identityVaultEnabled = DEFAULT_SETTINGS.identityVaultEnabled;
  }
  if (settings.theme !== 'dark' && settings.theme !== 'light') {
    settings.theme = DEFAULT_SETTINGS.theme;
  }
  if (typeof settings.clipboardInterceptEnabled !== 'boolean') {
    settings.clipboardInterceptEnabled = DEFAULT_SETTINGS.clipboardInterceptEnabled;
  }
  settings.groupsEnabled = normalizeGroupsEnabled(candidate.groupsEnabled);
  settings.groupThresholds = normalizeGroupThresholds(candidate.groupThresholds);
  settings.allowlist = normalizeAllowlist(candidate.allowlist);
  settings.blocklist = normalizeBlocklist(candidate.blocklist);
  if (typeof settings.skipCodeBlocks !== 'boolean') {
    settings.skipCodeBlocks = false;
  }
  if (typeof settings.failClosed !== 'boolean') {
    settings.failClosed = DEFAULT_SETTINGS.failClosed;
  }
  if (typeof settings.auditEnabled !== 'boolean') {
    settings.auditEnabled = DEFAULT_SETTINGS.auditEnabled;
  }
  if (
    typeof settings.auditRetentionDays !== 'number'
    || !Number.isInteger(settings.auditRetentionDays)
    || settings.auditRetentionDays < 0
    || settings.auditRetentionDays > 3650
  ) {
    settings.auditRetentionDays = DEFAULT_SETTINGS.auditRetentionDays;
  }
  if (
    typeof settings.auditMaxEntries !== 'number'
    || !Number.isInteger(settings.auditMaxEntries)
    || settings.auditMaxEntries < 100
    || settings.auditMaxEntries > 100_000
  ) {
    settings.auditMaxEntries = DEFAULT_SETTINGS.auditMaxEntries;
  }
  if (
    typeof settings.vaultAutoLockMinutes !== 'number'
    || !Number.isInteger(settings.vaultAutoLockMinutes)
    || settings.vaultAutoLockMinutes < 0
    || settings.vaultAutoLockMinutes > 1440
  ) {
    settings.vaultAutoLockMinutes = DEFAULT_SETTINGS.vaultAutoLockMinutes;
  }
  if (
    typeof settings.policySyncIntervalMinutes !== 'number'
    || !Number.isInteger(settings.policySyncIntervalMinutes)
    || settings.policySyncIntervalMinutes < 5
    || settings.policySyncIntervalMinutes > 1440
  ) {
    settings.policySyncIntervalMinutes = DEFAULT_SETTINGS.policySyncIntervalMinutes;
  }
  if (!isCancelDetectionBehavior(settings.cancelDetectionBehavior)) {
    settings.cancelDetectionBehavior = DEFAULT_SETTINGS.cancelDetectionBehavior;
  }
  if (!isTypingReviewMode(settings.typingReview)) {
    settings.typingReview = DEFAULT_SETTINGS.typingReview;
  }
  if (!isLocalAiUnloadTimeoutMs(settings.localAiUnloadTimeoutMs)) {
    settings.localAiUnloadTimeoutMs = DEFAULT_SETTINGS.localAiUnloadTimeoutMs;
  }
  if (typeof settings.keepLocalAiLoadedWhileActive !== 'boolean') {
    settings.keepLocalAiLoadedWhileActive = DEFAULT_SETTINGS.keepLocalAiLoadedWhileActive;
  }
  if (typeof settings.autoWarmLocalAiOnActiveSupportedPage !== 'boolean') {
    settings.autoWarmLocalAiOnActiveSupportedPage = DEFAULT_SETTINGS.autoWarmLocalAiOnActiveSupportedPage;
  }
  // Union the stored list with the current defaults so a chat site added in a
  // later release reaches users who already have settings. A stored array
  // otherwise shadows the defaults for good: `isSupportedPageUrl` never
  // matches the new host, so the toolbar icon stays inactive and Local AI
  // warm-up is gated off there, while the content script — matched from the
  // manifest rather than from settings — still runs.
  //
  // This only ever adds. Entries the defaults do not know about survive, so
  // additions keep working if the list becomes user-editable (#19), but
  // nothing is ever dropped: a default a user removed would come back, and a
  // host retired from DEFAULT_CURATED_URLS stays curated for everyone who
  // already has settings. Both cases need a record of which defaults a user
  // has been offered, worth adding alongside the UI that edits the list.
  settings.curatedUrls = Array.isArray(settings.curatedUrls)
    ? [...new Set([...settings.curatedUrls, ...DEFAULT_CURATED_URLS])]
    : [...DEFAULT_CURATED_URLS];
  return settings;
}
