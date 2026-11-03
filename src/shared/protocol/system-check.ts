/**
 * System-check result DTO.
 *
 * `GET_SYSTEM_COMPATIBILITY_STATUS` replies with this shape and the
 * persistence layer stores it, so it lives in the protocol layer: the wire
 * contract must not depend on storage. Normalization and defaults stay in
 * `persistence/system-check-storage.ts`.
 */
import { NER_RUNTIME_STATES, type NerRuntimeState } from './ner-runtime-state';
import type {
  BrowserMemoryTier,
  LocalAiProtectionState,
  LocalAiRecommendation,
  WebGpuAvailability,
} from './system-compatibility-policy';

export type SystemCheckRuntimeState = NerRuntimeState | 'unknown' | 'not-loaded';

/**
 * The runtime list is the single declaration: a new member cannot compile as
 * a type while `normalizeSystemCheckResult` keeps replacing it with `none`.
 */
export const SYSTEM_CHECK_CRITICAL_MODAL_STATES = ['none', 'pending', 'dismissed'] as const;
export type SystemCheckCriticalModal = (typeof SYSTEM_CHECK_CRITICAL_MODAL_STATES)[number];

/** The last Local AI load failure a system-check result carries. */
export interface LoadFailure {
  message: string;
  at: number;
}

export interface SystemCheckResult {
  schemaVersion: number;
  policyVersion: number;
  checkedAt: number;
  browserMemoryGb?: number;
  webGpu: WebGpuAvailability;
  tier: BrowserMemoryTier;
  recommendation: LocalAiRecommendation;
  notes: string[];
  localAiState: LocalAiProtectionState;
  runtimeState: SystemCheckRuntimeState;
  criticalModal: SystemCheckCriticalModal;
  lowMemoryOverride: boolean;
  recommendationDeclinedAt?: number;
  loadFailure?: LoadFailure;
}

export const SYSTEM_CHECK_RUNTIME_STATES = [
  ...NER_RUNTIME_STATES,
  'unknown',
  'not-loaded',
] as const satisfies readonly SystemCheckRuntimeState[];

export function isSystemCheckRuntimeState(value: unknown): value is SystemCheckRuntimeState {
  return (SYSTEM_CHECK_RUNTIME_STATES as readonly unknown[]).includes(value);
}

export function isSystemCheckCriticalModal(value: unknown): value is SystemCheckCriticalModal {
  return (SYSTEM_CHECK_CRITICAL_MODAL_STATES as readonly unknown[]).includes(value);
}

/**
 * Describe how a raw value fails the {@link LoadFailure} contract, or null.
 * Message validation and storage normalization both read the same rule from
 * here so the wire check and the persist check cannot drift apart.
 */
export function describeLoadFailureProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return 'load failure must be an object';
  const { message, at } = value as Partial<Record<keyof LoadFailure, unknown>>;
  if (typeof message !== 'string') return 'load failure message must be a string';
  if (typeof at !== 'number' || !Number.isFinite(at)) {
    return 'load failure timestamp must be a finite number';
  }
  return null;
}

export function isLoadFailure(value: unknown): value is LoadFailure {
  return describeLoadFailureProblem(value) === null;
}
