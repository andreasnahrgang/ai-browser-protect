import type { Readable, Writable } from 'svelte/store';
import type {
  ComposerMatchState,
  SystemCompatibilityStatus,
} from '../shared/protocol/message-types';
import type { NerModelKey, ReplacementMode, Settings } from '../shared/protocol/settings-types';
import type { StatusRead } from '../shared/protocol/status-read';

import type { GroupName } from '../shared/protocol/entity-types';
import type { NerModelChoice } from '../shared/protocol/ner-catalog';
import type { ResourceSummary } from './popup-resource-summary';

/**
 * The popup's view contract. Each tab consumes one slice of the store, and the
 * components depend on these shapes rather than on `PopupModelStore`, so a
 * slice can change without dragging the store implementation into a component.
 */
export type TabId = 'protect' | 'detect' | 'test' | 'settings';

export interface TabDefinition {
  id: TabId;
  label: string;
}

export interface DetectionCategory {
  id: GroupName;
  label: string;
  description: string;
  enabled: boolean;
  defaultEnabled: boolean;
}

export interface FeedbackCounts {
  corrections: number;
  allowlisted: number;
}

export type StatusTone = 'ok' | 'danger' | 'muted';

export interface StatusPill {
  label: string;
  tone: StatusTone;
  title?: string;
}

export interface NavigationModel {
  activeTab: Writable<TabId>;
  setActiveTab: (tab: TabId) => void;
}

export interface ProtectionModel {
  enabled: Readable<boolean>;
  wasmStatus: Writable<StatusPill>;
  nerStatus: Writable<StatusPill>;
  cpuFallback: Writable<boolean>;
  version: Writable<string>;
  modelLabel: Readable<string>;
  systemCompatibility: Writable<SystemCompatibilityStatus | null>;
  resourceSummary: Readable<ResourceSummary | null>;
  /** How the active supported page last found its message box, if it has. */
  composerMatch: Writable<ComposerMatchState | null>;
  /** Why the last read-only status round-trip failed, or null when it answered. */
  lastStatusError: Writable<string | null>;
  toggle: () => Promise<StatusRead<void>>;
  setEnabled: (enabled: boolean) => Promise<StatusRead<void>>;
}

export interface CategoriesModel {
  categories: Readable<DetectionCategory[]>;
  enabledCount: Readable<number>;
  sensitivityMode: Readable<Settings['sensitivityMode']>;
  toggleCategory: (categoryId: GroupName) => Promise<StatusRead<void>>;
  setCategoryEnabled: (categoryId: GroupName, enabled: boolean) => Promise<StatusRead<void>>;
  restoreDefaults: () => Promise<StatusRead<void>>;
}

export interface VaultModel {
  vaultEnabled: Readable<boolean>;
  replacementMode: Readable<ReplacementMode>;
  savedIdentityCount: Writable<number>;
  clearConversationRecords: () => Promise<void>;
  openVaultOptions: () => void;
  setVaultEnabled: (enabled: boolean) => Promise<StatusRead<void>>;
  setDefaultReplacementMode: (mode: ReplacementMode) => Promise<StatusRead<void>>;
}

export interface SelfTestModel {
  testSample: Writable<string>;
  isRunning: Writable<boolean>;
  selfTestResult: Writable<string>;
  feedbackCounts: Writable<FeedbackCounts>;
  runSelfTest: () => Promise<void>;
  clearFeedback: () => Promise<void>;
}

export interface SettingsModel {
  /** Global sensitivity slider position; see `Settings.globalSensitivityPosition`. */
  sensitivity: Readable<number>;
  debug: Readable<boolean>;
  clipboardInterceptEnabled: Readable<boolean>;
  nerModel: Readable<NerModelKey>;
  nerModelChoice: Readable<string>;
  nerModelChoices: readonly NerModelChoice[];
  openOptions: () => void;
  openIssueReport: () => void;
  openSecurityReport: () => void;
  openPrivacySupport: () => void;
  openPrivacyPolicy: () => void;
  openTermsOfUse: () => void;
  openImpressum: () => void;
  setGlobalSensitivity: (value: number) => Promise<StatusRead<void>>;
  setDebug: (enabled: boolean) => Promise<StatusRead<void>>;
  setClipboardInterceptEnabled: (enabled: boolean) => Promise<StatusRead<void>>;
  setNerModelChoice: (value: string) => Promise<StatusRead<void>>;
}

/**
 * The store surface the popup page reads. `PopupModelStore` implements it, so a
 * slice that is missing or renamed fails to compile at the class boundary
 * instead of surfacing as `undefined` in a component; components import the
 * per-card slices here for their prop types.
 */
export interface AppModels {
  ready: Promise<void>;
  loadError: Writable<string | null>;
  saveError: Writable<string | null>;
  navigation: NavigationModel;
  protection: ProtectionModel;
  categories: CategoriesModel;
  vault: VaultModel;
  selfTest: SelfTestModel;
  settings: SettingsModel;
}
