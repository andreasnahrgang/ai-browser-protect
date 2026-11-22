/**
 * Privacy Guardrail — Runtime message validation
 *
 * The `Message` union describes the contract, but every context shares
 * `chrome.runtime.onMessage`, so content scripts, extension pages, and the
 * offscreen documents receive messages no union member describes. These
 * validators check the envelope and the fields each handler reads before a
 * caller trusts a payload.
 */

import type { Message, NerStatus } from './message-types';
import {
  COMPOSER_MATCH_STATES,
  MESSAGE_DISCRIMINANTS,
  NER_INFERENCE_DEVICES,
} from './message-types';
import { NER_PROVIDER_MODES, isCancelDetectionBehavior } from './settings-types';

import { isNerFailureState, NER_RUNTIME_STATES } from './ner-runtime-state';
import { describeAllowlistEntryProblem } from './allowlist-validation';
import { describePiiSpanProblem } from './pii-span-validation';
import { isCatalogNerModelKey, isNerWebGpuDtype } from './ner-catalog';
import { isCompanyRulesRejectedRule, isCompanySecretEntityType } from './company-secrets';
import { isCompanySecretsStatus } from '../company-secrets/status';
import { isNonNegativeInteger, isRecord } from './primitive-guards';
import {
  isBrowserMemoryTier,
  isLocalAiProtectionState,
  isLocalAiRecommendation,
  isWebGpuAvailability,
} from './system-compatibility-policy';
import {
  describeLoadFailureProblem,
  isSystemCheckCriticalModal,
  isSystemCheckRuntimeState,
} from './system-check';
import type { TaggedLogger } from '../logging';

const KNOWN_MESSAGE_TYPES = new Set<string>(MESSAGE_DISCRIMINANTS);

const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const isOptionalString = (value: unknown): boolean => value === undefined || isString(value);
const isOptionalNumber = (value: unknown): boolean => value === undefined || isNumber(value);
const isOptionalBoolean = (value: unknown): boolean => value === undefined || isBoolean(value);
const isOneOf = (value: unknown, allowed: readonly string[]): boolean =>
  isString(value) && allowed.includes(value);

/** First non-null problem description, or null when every check passed. */
function firstProblem(...problems: Array<string | null>): string | null {
  for (const problem of problems) {
    if (problem) return problem;
  }
  return null;
}

/** Problem with `payload[key]`, or null when `accepts` holds for it. */
function fieldProblem(
  payload: Record<string, unknown>,
  key: string,
  accepts: (value: unknown) => boolean,
  expected: string,
): string | null {
  return accepts(payload[key]) ? null : `payload.${key} must be ${expected}`;
}

function payloadProblem(
  message: Record<string, unknown>,
  check: (payload: Record<string, unknown>) => string | null,
): string | null {
  if (!isRecord(message.payload)) return 'payload must be an object';
  return check(message.payload);
}

function optionalPayloadProblem(
  message: Record<string, unknown>,
  check: (payload: Record<string, unknown>) => string | null,
): string | null {
  return message.payload === undefined ? null : payloadProblem(message, check);
}

function noPayloadProblem(message: Record<string, unknown>): string | null {
  return message.payload === undefined ? null : 'message takes no payload';
}

function spansProblem(value: unknown): string | null {
  if (!Array.isArray(value)) return 'payload.spans must be an array';
  for (const [index, span] of value.entries()) {
    const problem = describePiiSpanProblem(span);
    if (problem) return `payload.spans[${index}]: ${problem}`;
  }
  return null;
}

function timingsProblem(value: unknown): string | null {
  if (value === undefined) return null;
  if (!isRecord(value) || !isNumber(value.totalMs)) {
    return 'payload.timings must be an object with a numeric totalMs';
  }
  return isOptionalNumber(value.nerMs) ? null : 'payload.timings.nerMs must be a number';
}

function nerFailureProblem(value: unknown): string | null {
  if (value === undefined) return null;
  if (!isRecord(value)) return 'payload.nerFailure must be an object';
  const ok = isNerFailureState(value.state) && isOptionalString(value.message);
  return ok ? null : 'payload.nerFailure must carry a failed or unavailable state';
}

function nerStatusProblem(value: unknown): string | null {
  if (value === undefined) return null;
  return isNerStatus(value) ? null : 'payload.nerStatus must be a NER status';
}

/**
 * Validate the caller-intent fields a `config` payload may carry.
 *
 * Only `ner_provider`, `ner_model` and `ner_webgpu_dtype` are ever read from a
 * cross-context config — `detectionOptionsFromSettings` resolves every other
 * field from persisted settings — so the check covers exactly that vocabulary
 * instead of accepting any object.
 */
function detectionOptionsProblem(value: unknown): string | null {
  if (value === undefined) return null;
  if (!isRecord(value)) return 'payload.config must be an object when present';

  const { ner_provider: provider, ner_model: model, ner_webgpu_dtype: dtype } = value;
  if (provider !== undefined && !isOneOf(provider, NER_PROVIDER_MODES)) {
    return 'payload.config.ner_provider must be off, fixture or transformers when present';
  }
  if (model !== undefined && !isCatalogNerModelKey(model)) {
    return 'payload.config.ner_model must be a known model key when present';
  }
  if (dtype !== undefined && !isNerWebGpuDtype(dtype)) {
    return 'payload.config.ner_webgpu_dtype must be q4f16 when present';
  }
  return null;
}

function loadFailureProblem(value: unknown): string | null {
  if (value === undefined) return null;
  const problem = describeLoadFailureProblem(value);
  return problem === null ? null : `payload.loadFailure: ${problem}`;
}

function hasSystemStatusShape(value: Record<string, unknown>): boolean {
  return (
    isNumber(value.schemaVersion) &&
    isNumber(value.policyVersion) &&
    isNumber(value.checkedAt) &&
    isWebGpuAvailability(value.webGpu) &&
    isBrowserMemoryTier(value.tier) &&
    isLocalAiRecommendation(value.recommendation) &&
    Array.isArray(value.notes) &&
    value.notes.every(isString) &&
    isLocalAiProtectionState(value.localAiState) &&
    isSystemCheckRuntimeState(value.runtimeState) &&
    isSystemCheckCriticalModal(value.criticalModal) &&
    isBoolean(value.lowMemoryOverride)
  );
}

function systemStatusProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'payload must be a system-check result';
  return firstProblem(
    hasSystemStatusShape(value) ? null : 'payload must be a system-check result',
    isOptionalNumber(value.browserMemoryGb)
      ? null
      : 'payload.browserMemoryGb must be a number when present',
    isOptionalNumber(value.recommendationDeclinedAt)
      ? null
      : 'payload.recommendationDeclinedAt must be a number when present',
    loadFailureProblem(value.loadFailure),
  );
}

function companyRuleProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'rule must be an object';
  const ok =
    isString(value.pattern) &&
    isCompanySecretEntityType(value.entity_type) &&
    isString(value.replacement) &&
    isNumber(value.priority) &&
    value.source === 'company-secret';
  return ok ? null : 'rule must be a WasmCompanyRule';
}

function rejectedRuleProblem(value: unknown): string | null {
  return isCompanyRulesRejectedRule(value)
    ? null
    : 'rejected rule must carry index, pattern and reason';
}

function ruleSummaryProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'rule summary must be an object';
  const ok =
    isString(value.id) &&
    isString(value.pattern) &&
    isCompanySecretEntityType(value.entityType) &&
    isNumber(value.priority);
  return ok ? null : 'rule summary must carry id, pattern, entityType and priority';
}

function companySecretsStatusProblem(value: unknown): string | null {
  return value === null || isCompanySecretsStatus(value)
    ? null
    : 'payload.status must be null or a company-secrets status';
}

function arrayItemProblem(
  value: unknown,
  label: string,
  check: (item: unknown) => string | null,
): string | null {
  if (!Array.isArray(value)) return `${label} must be an array`;
  for (const [index, item] of value.entries()) {
    const problem = check(item);
    if (problem) return `${label}[${index}]: ${problem}`;
  }
  return null;
}

/**
 * Per-discriminant payload checks. Each validator describes what is wrong with
 * the fields its consumers actually read; extra fields pass through so a
 * sender and receiver can carry additive data without a protocol bump.
 *
 * The `satisfies Record<Message['type'], ...>` makes this exhaustive: adding a
 * union member without deciding how its payload is validated is a compile
 * error, not a silently trusted shape.
 */
const MESSAGE_PAYLOAD_VALIDATORS = {
  DETECT_PII: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        fieldProblem(payload, 'text', isString, 'a string'),
        fieldProblem(payload, 'requestId', isString, 'a string'),
        detectionOptionsProblem(payload.config),
        fieldProblem(payload, 'ownerScope', isOptionalString, 'a string when present'),
      ),
    ),
  CANCEL_DETECTION: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        fieldProblem(payload, 'requestId', isString, 'a string'),
        fieldProblem(payload, 'ownerScope', isOptionalString, 'a string when present'),
      ),
    ),
  DETECTION_CANCELED: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'requestId', isString, 'a string')),
  PII_RESULT: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        fieldProblem(payload, 'requestId', isString, 'a string'),
        spansProblem(payload.spans),
        timingsProblem(payload.timings),
        nerFailureProblem(payload.nerFailure),
        nerStatusProblem(payload.nerStatus),
      ),
    ),
  GET_NER_STATUS: (message) =>
    optionalPayloadProblem(message, (payload) => detectionOptionsProblem(payload.config)),
  GET_CACHED_NER_STATUS: noPayloadProblem,
  NER_STATUS: (message) =>
    payloadProblem(message, (payload) =>
      isNerStatus(payload) ? null : 'payload is not a NER status',
    ),
  NER_STATUS_CHANGED: (message) =>
    payloadProblem(message, (payload) =>
      isNerStatus(payload) ? null : 'payload is not a NER status',
    ),
  GET_WASM_STATUS: noPayloadProblem,
  WASM_STATUS: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'loaded', isBoolean, 'a boolean')),
  OFFSCREEN_PING: noPayloadProblem,
  OFFSCREEN_PONG: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'url', isString, 'a string')),
  OPEN_OPTIONS_PAGE: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'url', isString, 'a string')),
  GET_SYSTEM_COMPATIBILITY_STATUS: noPayloadProblem,
  SYSTEM_COMPATIBILITY_STATUS: (message) =>
    payloadProblem(message, (payload) => systemStatusProblem(payload)),
  SET_LOCAL_AI_DETECTION: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'enabled', isBoolean, 'a boolean')),
  WARM_UP_LOCAL_AI: (message) =>
    optionalPayloadProblem(message, (payload) => detectionOptionsProblem(payload.config)),
  SUPPORTED_PAGE_ACTIVITY: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'visible', isBoolean, 'a boolean')),
  UPDATE_CONTENT_SETTINGS: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        payload.allowlist === undefined && payload.cancelDetectionBehavior === undefined
          ? 'payload must name allowlist or cancelDetectionBehavior'
          : null,
        payload.allowlist === undefined
          ? null
          : arrayItemProblem(payload.allowlist, 'payload.allowlist', describeAllowlistEntryProblem),
        fieldProblem(
          payload,
          'cancelDetectionBehavior',
          (value) => value === undefined || isCancelDetectionBehavior(value),
          'ask, paste-original or drop when present',
        ),
      ),
    ),
  DISMISS_CRITICAL_LOCAL_AI_MODAL: noPayloadProblem,
  COLLECT_SYSTEM_SIGNALS: noPayloadProblem,
  SYSTEM_SIGNALS: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        fieldProblem(payload, 'webGpu', isWebGpuAvailability, 'available, unavailable or unknown'),
        fieldProblem(payload, 'browserMemoryGb', isOptionalNumber, 'a number when present'),
      ),
    ),
  RE_RUN_SYSTEM_CHECK: noPayloadProblem,
  SYSTEM_CHECK_RERUN_RESULT: (message) =>
    payloadProblem(message, systemStatusProblem) ??
    (isBoolean(message.pendingCriticalRecommendation)
      ? null
      : 'pendingCriticalRecommendation must be a boolean'),
  APPLY_CRITICAL_RECOMMENDATION: (message) =>
    payloadProblem(message, (payload) => fieldProblem(payload, 'accepted', isBoolean, 'a boolean')),
  GET_PAGE_PROTECTION_STATE: noPayloadProblem,
  PAGE_PROTECTION_STATE: (message) =>
    payloadProblem(message, (payload) =>
      payload.composerMatch === null || isOneOf(payload.composerMatch, COMPOSER_MATCH_STATES)
        ? null
        : 'payload.composerMatch must be null, adapter, generic or none',
    ),
  GET_COMPANY_SECRETS_STATUS: noPayloadProblem,
  COMPANY_SECRETS_STATUS: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        companySecretsStatusProblem(payload.status),
        arrayItemProblem(payload.rules, 'payload.rules', ruleSummaryProblem),
      ),
    ),
  UPDATE_COMPANY_RULES: (message) =>
    payloadProblem(message, (payload) =>
      arrayItemProblem(payload.rules, 'payload.rules', companyRuleProblem),
    ),
  UPDATE_COMPANY_RULES_RESULT: (message) =>
    payloadProblem(message, (payload) =>
      firstProblem(
        fieldProblem(payload, 'accepted', isNonNegativeInteger, 'a non-negative integer'),
        arrayItemProblem(payload.rejected, 'payload.rejected', rejectedRuleProblem),
        isOptionalString(payload.error) ? null : 'payload.error must be a string',
      ),
    ),
} satisfies Record<Message['type'], (message: Record<string, unknown>) => string | null>;

const isMessageDiscriminant = (type: string): type is Message['type'] =>
  KNOWN_MESSAGE_TYPES.has(type);

/**
 * Runtime validation for inbound runtime messages. Listeners annotated as
 * `message: Message` trust the channel — but every context shares
 * `chrome.runtime.onMessage`, so content scripts, extension pages, and the
 * offscreen documents can (and over time will) receive messages no union
 * member describes. Malformed traffic must not brick a context or crash a
 * handler, and it must not be silently swallowed either.
 *
 * Validates the envelope and the payload fields each handler reads, so the
 * returned `Message` is not merely a type assertion over an arbitrary object.
 * Tolerant contract: return the message for known, well-shaped types; `null`
 * with a warning from the caller's own logger naming the problem for anything
 * else — callers `if (!parsed) return;`. The logger comes in because each
 * listener already owns the tag its context reports under.
 */
export function asMessage(value: unknown, logger: TaggedLogger): Message | null {
  if (!isRecord(value)) {
    logger.warn('ignored non-object runtime message', value);
    return null;
  }
  const type = value.type;
  if (!isString(type) || !isMessageDiscriminant(type)) {
    logger.warn('ignored message with unknown type', type);
    return null;
  }

  const problem = MESSAGE_PAYLOAD_VALIDATORS[type](value);
  if (problem) {
    logger.warn(`ignored malformed ${type} message: ${problem}`);
    return null;
  }
  return value as unknown as Message;
}

/**
 * Boundary check for a NER status payload. Shared by {@link asMessage} and the
 * popup's status renderer so both reject the same malformed shape. Every
 * optional field is checked against the vocabulary its type closes over, not
 * merely against `typeof`, so a payload cannot carry a device or model the
 * renderer has no branch for.
 */
export function isNerStatus(value: unknown): value is NerStatus {
  if (!isRecord(value)) return false;
  return (
    isOneOf(value.mode, NER_PROVIDER_MODES) &&
    isOneOf(value.state, NER_RUNTIME_STATES) &&
    (value.model === undefined || isCatalogNerModelKey(value.model)) &&
    isOptionalString(value.modelLabel) &&
    (value.device === undefined || isOneOf(value.device, NER_INFERENCE_DEVICES)) &&
    isOptionalString(value.message) &&
    (value.timings === undefined || isNerTimingInfo(value.timings))
  );
}

function isNerTimingInfo(value: unknown): boolean {
  if (!isRecord(value) || !isNumber(value.totalMs)) return false;
  return (
    isOptionalNumber(value.loadMs) &&
    isOptionalNumber(value.inferenceMs) &&
    isOptionalNumber(value.chunkCount) &&
    isOptionalNumber(value.textBytes) &&
    isOptionalBoolean(value.wasCold)
  );
}
