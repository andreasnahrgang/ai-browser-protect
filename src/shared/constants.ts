import type { LocalAiUnloadTimeoutMs, NerModelKey, NerWebGpuDtype, Settings } from './message-types';
import { defaultGroupsEnabled } from './category-groups';
import {
  ACTIVE_NER_MODELS,
  DEFAULT_NER_MODEL,
  NER_WEBGPU_DTYPE_CHOICES,
  nerModelChoices,
  type NerModelDefinition,
} from './ner-models';

/** Curated LLM chat URLs where paste interception is active. */
export const DEFAULT_CURATED_URLS = [
  'https://chat.openai.com',
  'https://chatgpt.com',
  'https://claude.ai',
  'https://gemini.google.com',
];

/** Minimum text length to trigger PII analysis on paste. */
export const MIN_PASTE_LENGTH = 10;

/** Debounce after the last composer input before typing review runs (ADR 0020: 400–600 ms). */
export const TYPING_REVIEW_DEBOUNCE_MS = 500;

/** Minimum composer text length before typing review runs. */
export const TYPING_REVIEW_MIN_LENGTH = 10;

/** Maximum text length before chunking for NER. */
export const MAX_TEXT_LENGTH = 5000;

/**
 * Hard cap for paste detection. Longer text is rejected before the WASM
 * pipeline so a large paste cannot multiply the per-rule regex cost.
 */
export const MAX_DETECTION_TEXT_LENGTH = 200_000;

/** How often (ms) to re-read the URL for same-document navigation. */
export const CONVERSATION_URL_POLL_MS = 500;

/** Delay (ms) before de-anonymizing a streaming response. */
export const RESPONSE_DEBOUNCE_MS = 500;

/** How long (ms) the "no PII found" indicator stays visible. */
export const NO_PII_INDICATOR_MS = 1500;

/** How long (ms) the post-anonymization chip stays visible. */
export const CHIP_FADE_MS = 5000;

/** Offscreen document idle timeout before closing (ms). */
export const OFFSCREEN_IDLE_MS = 600_000 satisfies LocalAiUnloadTimeoutMs;
export const LOCAL_AI_ACTIVITY_WINDOW_MS = 30_000;
export const LOCAL_AI_ACTIVITY_HEARTBEAT_MS = 15_000;
export const LOCAL_AI_UNLOAD_TIMEOUT_CHOICES: readonly LocalAiUnloadTimeoutMs[] = [
  60_000,
  300_000,
  600_000,
  1_800_000,
  null,
];

/** Select value matching the persisted model + dtype settings. */
export function nerModelChoiceValue(
  key: NerModelKey,
  dtype: NerWebGpuDtype | undefined,
  models: readonly NerModelDefinition[] = ACTIVE_NER_MODELS,
): string {
  const choices = nerModelChoices(models);
  const wanted = dtype ?? DEFAULT_SETTINGS.nerWebGpuDtype;
  const match = choices.find(
    (choice) => choice.key === key && (choice.dtype === null || choice.dtype === wanted),
  );
  return (match ?? choices.find((choice) => choice.key === key) ?? choices[0]).value;
}

/** Inverse of {@link nerModelChoiceValue}: settings patch for a select value. */
export function parseNerModelChoice(
  value: string,
): { nerModel: NerModelKey; nerWebGpuDtype?: NerWebGpuDtype } {
  const [key, dtype] = value.split('@');
  const nerModel = key as NerModelKey;
  return dtype && (NER_WEBGPU_DTYPE_CHOICES as readonly string[]).includes(dtype)
    ? { nerModel, nerWebGpuDtype: dtype as NerWebGpuDtype }
    : { nerModel };
}

/** Default extension settings. */
export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  // Default-on while stabilizing the local transformer NER bundle — gives
  // the offscreen `[PG:ner]` log breadcrumbs needed to diagnose label-mapping
  // or threshold-filter issues without asking the tester to flip a toggle.
  // Flip back to false once the model is proven stable across supported browsers.
  debug: true,
  minConfidence: 0.5,
  sensitivityMode: 'global',
  groupThresholds: {},
  contextBoost: 0.15,
  contextWindow: 5,
  curatedUrls: DEFAULT_CURATED_URLS,
  allowlist: [],
  blocklist: [],
  nerProvider: 'transformers',
  nerModel: DEFAULT_NER_MODEL,
  // q4f16 external data keeps the offscreen document around 1 GB while loaded.
  nerWebGpuDtype: 'q4f16',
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
  // Public default is permissive. Managed policy can lock this to block
  // pastes when the message box cannot be verified.
  failClosed: false,
  enforcementMode: 'assistive',
  // First step of S2: the gate exists but stays quiet until a user opts in.
  typingReview: 'off',
  siteEnforcement: {},
  customSites: [],
  killSwitch: false,
  // 60 minutes bounds kill-switch propagation via the signed-bundle path to
  // an hour; managed policy can shorten the window by locking a lower value.
  policySyncIntervalMinutes: 60,
  auditEnabled: true,
  auditRetentionDays: 90,
  auditMaxEntries: 10_000,
  vaultAutoLockMinutes: 15,
  // Privacy-safe default: an explicit cancel asks what to do with the pending paste.
  cancelDetectionBehavior: 'ask',
  localAiUnloadTimeoutMs: OFFSCREEN_IDLE_MS,
  keepLocalAiLoadedWhileActive: true,
  autoWarmLocalAiOnActiveSupportedPage: true,
  companySecrets: {
    enabled: true,
    syncIntervalMinutes: 60,
    fallbackToCache: true,
    maxCacheAgeHours: 168,
    // Fail toward protection: a high-severity company match cannot be
    // deselected in the review overlay. Managed policy can widen to medium.
    enforceSeverity: 'high',
  },
};

/** Placeholder format for anonymized entities. */
export function placeholder(type: string, index: number): string {
  return `[${type}_${index}]`;
}

/** Regex to match placeholders in text (e.g., [PERSON_1], [EMAIL_2]). */
export const PLACEHOLDER_REGEX = /\[([A-Z][A-Z0-9_]*)_(\d+)\]/g;

export * from './ner-models';
