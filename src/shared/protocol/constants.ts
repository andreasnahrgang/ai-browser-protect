import type { LocalAiUnloadTimeoutMs, Settings } from './settings-types';

import { defaultGroupsEnabled, type EntityType } from './entity-types';
import { COMPANY_SECRET_DEFAULTS } from './company-secrets';
import { DEFAULT_NER_MODEL, DEFAULT_NER_WEBGPU_DTYPE } from './ner-catalog';
import curatedSiteHosts from './curated-sites.json';

/**
 * Protocol values read by two or more contexts.
 *
 * A value that only one surface reads lives with that surface instead: content
 * timings in `src/content/constants.ts`, Local AI activity timing in
 * `src/shared/local-ai/activity-window.ts`, tenant bounds in
 * `protocol/company-secrets.ts`, and the detection tombstone TTL in
 * `shared/detection/detection-tombstones.ts`. Keeping this module for the
 * cross-context bounds, offscreen URLs and the settings default means a name
 * found here is one every layer may rely on.
 */

/**
 * Curated LLM chat hostnames. The one hand-maintained site list: the settings
 * default derives the URLs from it, and the permission audit derives the
 * manifest match patterns from the same JSON, so the two cannot drift.
 * `manifest-contract.test.ts` also proves the adapter registry covers it.
 */
export const CURATED_SITE_HOSTS: readonly string[] = curatedSiteHosts;

/** Curated LLM chat URLs where paste interception is active. */
export const DEFAULT_CURATED_URLS: readonly string[] = CURATED_SITE_HOSTS.map(
  (host) => `https://${host}`,
);

/** Maximum text length before chunking for NER. */
export const MAX_TEXT_LENGTH = 5000;

/** Longest URL the background accepts from a message before opening it. */
export const MAX_URL_LENGTH = 2048;

/** Offscreen document idle timeout before closing (ms). */
export const OFFSCREEN_IDLE_MS = 600_000 satisfies LocalAiUnloadTimeoutMs;

/** Extension-relative path of the detection offscreen document. */
export const DETECTION_OFFSCREEN_URL = 'offscreen/offscreen.html';

/** Extension-relative path of the ephemeral system-check offscreen document. */
export const SYSTEM_CHECK_OFFSCREEN_URL = 'system-check/system-check-offscreen.html';

/**
 * Local AI idle-unload choices are declared next to the settings type they
 * constrain; re-exported here for callers that already read this module as the
 * cross-context protocol surface.
 */
export { LOCAL_AI_UNLOAD_TIMEOUT_CHOICES } from './settings-types';

/** Default extension settings. */
export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  debug: false,
  globalSensitivityPosition: 0.5,
  sensitivityMode: 'global',
  groupSensitivityPositions: {},
  contextBoost: 0.15,
  contextWindow: 5,
  // Copied so a consumer mutating DEFAULT_SETTINGS.curatedUrls cannot change
  // the exported default for every other context.
  curatedUrls: [...DEFAULT_CURATED_URLS],
  allowlist: [],
  blocklist: [],
  nerProvider: 'transformers',
  nerModel: DEFAULT_NER_MODEL,
  // q4f16 external data keeps the offscreen document around 1 GB while loaded.
  nerWebGpuDtype: DEFAULT_NER_WEBGPU_DTYPE,
  groupsEnabled: defaultGroupsEnabled(),
  // The vault is enabled by default; consistency across sessions is the
  // primary value-add and the storage cost is negligible.
  identityVaultEnabled: true,
  // Conservative default — placeholder mode is what existing tests rely
  // on and is the easiest behaviour to explain to a new user. Users who
  // want better LLM response quality flip this to `synthetic`.
  defaultReplacementMode: 'placeholder',
  // Existing users see no change — `dark` matches what the popup and
  // options page have always rendered.
  theme: 'dark',
  // Preserve the behavior shipped by the clipboard-interception slices:
  // users can opt out from the popup if the copy toast feels intrusive.
  clipboardInterceptEnabled: true,
  skipCodeBlocks: false,
  // Privacy-safe default: an explicit cancel asks what to do with the pending paste.
  cancelDetectionBehavior: 'ask',
  localAiUnloadTimeoutMs: OFFSCREEN_IDLE_MS,
  keepLocalAiLoadedWhileActive: true,
  autoWarmLocalAiOnActiveSupportedPage: true,
  companySecrets: { ...COMPANY_SECRET_DEFAULTS },
};

/**
 * Placeholder format for anonymized entities. The parameter is the taxonomy
 * union (tenant `CompanySecretEntityType` values are members), so no caller
 * can mint a placeholder for a token the rest of the pipeline cannot resolve.
 */
export function formatPlaceholderToken(type: EntityType, index: number): string {
  return `[${type}_${index}]`;
}

/**
 * Canonical placeholder shape: `[TYPE_N]` — TYPE is a letter-led uppercase
 * underscore word, N a decimal index (e.g. `[PERSON_1]`, `[BANK_ACCOUNT_2]`).
 * Single source of truth for every consumer of the canonical shape.
 *
 * Kept as a pattern string rather than a shared `RegExp`: consumers build
 * their own instance with the flags and anchoring they need, so no `g`-flag
 * `lastIndex` state is shared across modules.
 */
export const PLACEHOLDER_PATTERN = '\\[([A-Z][A-Z_]*)_(\\d+)\\]';
