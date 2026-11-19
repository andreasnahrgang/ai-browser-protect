/**
 * Settings and user-preference vocabulary.
 *
 * These shapes are stored, compared and rendered across every surface; they
 * are not wire messages. Keeping them apart from `message-types.ts` means a
 * consumer that only needs `Settings` (persistence, detection configuration,
 * page models) does not depend on the whole runtime message catalogue.
 *
 * The module is a leaf: it imports entity and tenant-rule vocabulary only, so
 * both the wire catalogue and the storage layer can depend on it.
 */
import type { EntityType, GroupName } from './entity-types';
import type { CompanySecretsConfig } from './company-secrets';

export const NER_PROVIDER_MODES = ['off', 'fixture', 'transformers'] as const;
export type NerProviderMode = (typeof NER_PROVIDER_MODES)[number];
/**
 * The one model the picker and runtime select. Only this key can be persisted
 * in {@link Settings}; every other catalog entry is kept so its label maps and
 * benchmark artifacts stay typed.
 */
export const NER_MODEL_KEYS = ['bardsai'] as const;
export type NerModelKey = (typeof NER_MODEL_KEYS)[number];
/**
 * Every key `ner-model-catalog.json` may define: the selectable
 * {@link NerModelKey} plus inactive prototypes kept for label maps and
 * benchmarking. Stored or inbound values may still name one, so readers
 * resolve them through `runtimeNerModelKey` before acting.
 */
export const CATALOG_NER_MODEL_KEYS = ['ai4privacy', 'bardsai', 'hikmaai'] as const;
export type CatalogNerModelKey = (typeof CATALOG_NER_MODEL_KEYS)[number];
/**
 * User-selectable ONNX artifact for the WebGPU device path. q4f16 is the only
 * packaged runtime artifact and is also used by the WASM fallback.
 */
export const NER_WEBGPU_DTYPES = ['q4f16'] as const;
export type NerWebGpuDtype = (typeof NER_WEBGPU_DTYPES)[number];

/** How a stored allowlist or blocklist entry came to exist. */
export const ENTRY_SOURCES = ['manual', 'detection'] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

export function isEntrySource(value: unknown): value is EntrySource {
  return (ENTRY_SOURCES as readonly unknown[]).includes(value);
}

/** Feedback entry logged when a user corrects a detection. */
export interface FeedbackEntry {
  text: string;
  detectedType: EntityType | null;
  correctedType: EntityType | 'NOT_PII';
  context: string;
  timestamp: number;
}

export interface AllowlistEntry {
  pattern: string;
  scope: 'any';
  addedAt: number;
  source: EntrySource;
}

export interface BlocklistEntry {
  pattern: string;
  /** 'any' means inject as MISC; a concrete EntityType forces that category. */
  scope: EntityType | 'any';
  addedAt: number;
  source: EntrySource;
}

/**
 * How an anonymised entity is rendered into the outgoing prompt.
 *  - `placeholder`: typed token like `[PERSON_1]` (default; safest, easy
 *    to round-trip but can degrade LLM response quality).
 *  - `synthetic`: realistic but obviously-fake replacement like
 *    `Jordan Park`. Improves response naturalness at the cost of having
 *    to track synthetic-to-original mappings during de-anonymisation.
 *
 * Single owner for the concept: vault records, settings and the anonymiser
 * all speak this union rather than declaring their own copy.
 */
export const REPLACEMENT_MODES = ['placeholder', 'synthetic'] as const;
export type ReplacementMode = (typeof REPLACEMENT_MODES)[number];

/** Runtime companion to {@link ReplacementMode} for DOM-boundary checks. */
export function isReplacementMode(value: unknown): value is ReplacementMode {
  return (REPLACEMENT_MODES as readonly unknown[]).includes(value);
}

/**
 * Visual theme applied to extension UI surfaces (popup, options page,
 * Shadow DOM components on host pages). `dark` matches the default
 * deep-blue gradient palette; `light` is a minimal, low-contrast white
 * scheme that fits better on light hosts.
 */
export const THEME_SETTINGS = ['dark', 'light'] as const;
export type ThemeSetting = (typeof THEME_SETTINGS)[number];

/**
 * The dialog choices, in the order the dialog offers them. The tuple is the
 * single declaration: {@link CancelDecision} is read off it, so a new choice
 * cannot appear in the dialog without also appearing in the type.
 */
const CANCEL_DECISION_BEHAVIORS = ['paste-original', 'drop'] as const;

/** Choice offered after the user explicitly cancels a paste scan. */
export type CancelDecision = (typeof CANCEL_DECISION_BEHAVIORS)[number];

/**
 * What to do after an explicit cancel; `ask` shows the dialog first. The
 * runtime list is the single declaration: a new behavior cannot compile as a
 * type member while the boundary guard still rejects it.
 */
export const CANCEL_DETECTION_BEHAVIORS = ['ask', ...CANCEL_DECISION_BEHAVIORS] as const;
export type CancelDetectionBehavior = (typeof CANCEL_DETECTION_BEHAVIORS)[number];

export function isCancelDetectionBehavior(value: unknown): value is CancelDetectionBehavior {
  return (CANCEL_DETECTION_BEHAVIORS as readonly unknown[]).includes(value);
}

/**
 * Local AI idle-unload choices in ascending order; `null` never unloads. The
 * tuple is the single declaration: the settings value, the schema membership
 * check, and the options picker all derive from it.
 */
export const LOCAL_AI_UNLOAD_TIMEOUT_CHOICES = [60_000, 300_000, 600_000, 1_800_000, null] as const;

export type LocalAiUnloadTimeoutMs = (typeof LOCAL_AI_UNLOAD_TIMEOUT_CHOICES)[number];

export function isLocalAiUnloadTimeoutMs(value: unknown): value is LocalAiUnloadTimeoutMs {
  return (LOCAL_AI_UNLOAD_TIMEOUT_CHOICES as readonly unknown[]).includes(value);
}

/** Whether the sensitivity sliders apply globally or per group. */
export const SENSITIVITY_MODES = ['global', 'individual'] as const;
export type SensitivityMode = (typeof SENSITIVITY_MODES)[number];

export interface Settings {
  enabled: boolean;
  debug: boolean;
  /**
   * Global sensitivity slider position in [0, 1]. This is a UI position, not a
   * confidence floor: 0 is the strictest setting and 1 the loosest. The
   * per-type confidence thresholds it produces are computed by
   * `resolveThreshold` in detection/sensitivity-resolver.
   */
  globalSensitivityPosition: number;
  sensitivityMode: SensitivityMode;
  /**
   * Per-group slider positions applied in `individual` mode, on the same
   * scale as {@link globalSensitivityPosition}. A group without an entry falls
   * back to the global position.
   */
  groupSensitivityPositions: Partial<Record<GroupName, number>>;
  contextBoost: number;
  contextWindow: number;
  curatedUrls: string[];
  allowlist: AllowlistEntry[];
  blocklist: BlocklistEntry[];
  nerProvider: NerProviderMode;
  nerModel: NerModelKey;
  /** ONNX artifact used when Local AI runs on WebGPU. The wasm fallback
   *  uses the model's low-memory CPU artifact, so this only matters on capable GPUs. */
  nerWebGpuDtype: NerWebGpuDtype;
  groupsEnabled: Record<GroupName, boolean>;
  /** Replacement mode assigned to identities the vault sees for the first
   *  time. Existing records keep their own `replacementMode` (editable per
   *  record), so changing this affects only new identities — it never
   *  rewrites the vault retroactively. */
  defaultReplacementMode: ReplacementMode;
  /** Master switch for the cross-session identity vault. When false the
   *  legacy per-conversation anonymisation behaviour is used. */
  identityVaultEnabled: boolean;
  /** UI colour scheme. `dark` is the default dramatic palette; `light`
   *  is a minimal white surface for users who prefer a quiet UI. */
  theme: ThemeSetting;
  /** Fine-grained switch for the clipboard de-anonymization toast. */
  clipboardInterceptEnabled: boolean;
  /** When true, skip PII detection inside fenced code blocks / preformatted regions. */
  skipCodeBlocks: boolean;
  /** What to do after the user explicitly cancels a running paste scan. */
  cancelDetectionBehavior: CancelDetectionBehavior;
  /** How long the Local AI runtime may remain loaded after relevant activity. Null keeps it for the browser session. */
  localAiUnloadTimeoutMs: LocalAiUnloadTimeoutMs;
  /** Keep an already-loaded Local AI runtime resident while the user is active on a foreground supported page. */
  keepLocalAiLoadedWhileActive: boolean;
  /** Proactively load Local AI when the user is active on a foreground supported page. */
  autoWarmLocalAiOnActiveSupportedPage: boolean;
  /** Company secrets detection configuration (tenant-specific regex rules). */
  companySecrets: CompanySecretsConfig;
}
