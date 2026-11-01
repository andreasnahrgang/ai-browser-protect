// Phase R0 (refactor plan §2): golden round-trip tests for the cross-context
// message protocol.
//
// Two guards live here:
//  1. Every member of the `Message` union must have a canonical sample AND be
//     JSON-serializable — the messages cross `chrome.runtime.postMessage` /
//     `sendMessage` boundaries, so a non-serializable payload (class instance,
//     Map, `undefined`-valued required field) would silently arrive mangled.
//  2. Discriminant uniqueness: every union member has its own `type` value.
//     (Phase R2.1 renamed ReRunSystemCheckResponse from the duplicated
//     `'SYSTEM_COMPATIBILITY_STATUS'` to `'RE_RUN_SYSTEM_CHECK'`; the registry
//     tests below keep it that way.)

import type { DetectPiiRequest } from '../../src/shared/message-types';
import type { DismissCriticalLocalAiModalRequest } from '../../src/shared/message-types';
import type {
  GetPageProtectionStateRequest,
  NerStatusChangedBroadcast,
  NerStatusResponse,
  OffscreenPongResponse,
  PageProtectionStateResponse,
  ReRunSystemCheckResponse,
  SettingsUpdatedMessage,
} from '../../src/shared/message-types';
import {
  asMessage,
  MESSAGE_DISCRIMINANTS,
  type ApplyCriticalRecommendationRequest,
  type BackgroundAckResponse,
  type BackgroundOperationError,
  type CancelDetectionRequest,
  type CollectSystemSignalsRequest,
  type DetectionCanceledResponse,
  type DismissCriticalLocalAiModalResponse,
  type GetNerStatusRequest,
  type GetSystemCompatibilityStatusRequest,
  type Message,
  type OffscreenPingRequest,
  type OpenOptionsPageRequest,
  type OperationAcknowledged,
  type PiiResultResponse,
  type ReRunSystemCheckRequest,
  type SetLocalAiDetectionRequest,
  type SupportedPageActivityRequest,
  type SystemCompatibilityStatusResponse,
  type SystemSignalsResponse,
  type UpdateCompanyRulesRequest,
  type UpdateCompanyRulesResultResponse,
  type WarmUpLocalAiRequest,
} from '../../src/shared/message-types';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { CompanyRulesRejectedRule, WasmCompanyRule } from '../../src/shared/company-secrets';

// ---------------------------------------------------------------- samples ---

const detectPii: DetectPiiRequest = {
  type: 'DETECT_PII',
  payload: {
    text: 'Contact Jordan Park at jordan.park@example.com by 15.01.1990.',
    requestId: 'req-1',
    config: { ner_provider: 'transformers', min_confidence: 0.5 },
  },
};

const cancelDetection: CancelDetectionRequest = {
  type: 'CANCEL_DETECTION',
  payload: { requestId: 'req-1' },
};

const detectionCanceled: DetectionCanceledResponse = {
  type: 'DETECTION_CANCELED',
  payload: { requestId: 'req-1' },
};

const piiResult: PiiResultResponse = {
  type: 'PII_RESULT',
  payload: {
    requestId: 'req-1',
    spans: [
      {
        start: 8,
        end: 19,
        entity_type: 'PERSON',
        score: 0.92,
        text: 'Jordan Park',
        source: 'ner',
      },
    ],
    timings: { totalMs: 34, nerMs: 21 },
  },
};

const getNerStatus: GetNerStatusRequest = {
  type: 'GET_NER_STATUS',
  payload: { config: { ner_provider: 'fixture' } },
};

const nerStatusResponse = {
  type: 'NER_STATUS' as const,
  payload: {
    mode: 'transformers' as const,
    state: 'ready' as const,
    model: 'bardsai' as const,
    modelLabel: 'BardsAI eu-pii-anonimization',
    device: 'wasm' as const,
    timings: { totalMs: 1200, loadMs: 900, inferenceMs: 28, chunkCount: 2, wasCold: true },
  },
};

const nerStatusChanged: NerStatusChangedBroadcast = {
  type: 'NER_STATUS_CHANGED' as const,
  payload: { mode: 'off' as const, state: 'idle' as const },
};

const offscreenPing: OffscreenPingRequest = { type: 'OFFSCREEN_PING' };

const offscreenPong: OffscreenPongResponse = { type: 'OFFSCREEN_PONG' as const };

const settingsUpdated: SettingsUpdatedMessage = {
  type: 'SETTINGS_UPDATED' as const,
  payload: { ...DEFAULT_SETTINGS },
};

const openOptionsPage: OpenOptionsPageRequest = {
  type: 'OPEN_OPTIONS_PAGE',
  payload: { url: 'chrome-extension://test/options/options.html' },
};

const getSystemCompatibilityStatus: GetSystemCompatibilityStatusRequest = {
  type: 'GET_SYSTEM_COMPATIBILITY_STATUS',
};

const systemCompatibilityStatus: SystemCompatibilityStatusResponse = {
  type: 'SYSTEM_COMPATIBILITY_STATUS',
  payload: {
    schemaVersion: 1,
    policyVersion: 1,
    checkedAt: Date.parse('2026-10-28T10:00:00.000Z'),
    browserMemoryGb: 16,
    webGpu: 'available',
    tier: 'ok',
    recommendation: 'none',
    notes: [],
    localAiState: 'enabled',
    runtimeState: 'ready',
    criticalModal: 'none',
  },
};

const setLocalAiDetection: SetLocalAiDetectionRequest = {
  type: 'SET_LOCAL_AI_DETECTION',
  payload: { enabled: true },
};

const warmUpLocalAi: WarmUpLocalAiRequest = {
  type: 'WARM_UP_LOCAL_AI',
  payload: { config: { ner_provider: 'transformers' } },
};

const supportedPageActivity: SupportedPageActivityRequest = {
  type: 'SUPPORTED_PAGE_ACTIVITY',
  payload: { visible: true },
};

const dismissCriticalLocalAiModal: DismissCriticalLocalAiModalRequest = {
  type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL',
};

const collectSystemSignals: CollectSystemSignalsRequest = {
  type: 'COLLECT_SYSTEM_SIGNALS',
};

const systemSignals: SystemSignalsResponse = {
  type: 'SYSTEM_SIGNALS',
  payload: { browserMemoryGb: 8, webGpu: 'unavailable' },
};

const reRunSystemCheck: ReRunSystemCheckRequest = { type: 'RE_RUN_SYSTEM_CHECK' };

const reRunSystemCheckResponse: ReRunSystemCheckResponse = {
  type: 'RE_RUN_SYSTEM_CHECK',
  payload: { ...systemCompatibilityStatus.payload },
  pendingCriticalRecommendation: false,
};

const applyCriticalRecommendation: ApplyCriticalRecommendationRequest = {
  type: 'APPLY_CRITICAL_RECOMMENDATION',
  payload: { accepted: true },
};

const getPageProtectionState: GetPageProtectionStateRequest = {
  type: 'GET_PAGE_PROTECTION_STATE',
};

const pageProtectionState: PageProtectionStateResponse = {
  type: 'PAGE_PROTECTION_STATE',
  payload: { composerMatch: 'adapter' },
};

const wasmCompanyRule: WasmCompanyRule = {
  pattern: 'PRJ-[0-9]{4}',
  entity_type: 'PROJECT_CODE',
  replacement: '',
  priority: 10,
  source: 'company-secret',
};

const updateCompanyRules: UpdateCompanyRulesRequest = {
  type: 'UPDATE_COMPANY_RULES',
  payload: { rules: [wasmCompanyRule] },
};

const rejectedRule: CompanyRulesRejectedRule = {
  index: 0,
  pattern: 'bad(?:lookahead',
  reason: 'invalid-regex',
};

const updateCompanyRulesResult: UpdateCompanyRulesResultResponse = {
  type: 'UPDATE_COMPANY_RULES_RESULT',
  payload: { accepted: 1, rejected: [rejectedRule] },
};

// -------------------------------------------------------------- registry ---

/**
 * One sample per `Message` union member; every sample is annotated with its
 * member interface, so SAMPLES pairing is intentional. Coverage is enforced
 * by the two registry tests below (an `Exclude`-based compile-time proof uses
 * the wrong assignability direction: "member extends sample" never holds
 * because samples carry concrete payloads).
 */
const SAMPLES = [
  detectPii,
  cancelDetection,
  detectionCanceled,
  piiResult,
  getNerStatus,
  nerStatusResponse,
  nerStatusChanged,
  offscreenPing,
  offscreenPong,
  settingsUpdated,
  openOptionsPage,
  getSystemCompatibilityStatus,
  systemCompatibilityStatus,
  setLocalAiDetection,
  warmUpLocalAi,
  supportedPageActivity,
  dismissCriticalLocalAiModal,
  collectSystemSignals,
  systemSignals,
  reRunSystemCheck,
  reRunSystemCheckResponse,
  applyCriticalRecommendation,
  getPageProtectionState,
  pageProtectionState,
  updateCompanyRules,
  updateCompanyRulesResult,
] as const satisfies readonly Message[];

/**
 * Phase R2.2: the ad-hoc background replies (no discriminant, therefore not
 * `Message` members) got named types in message-types.ts. They cross the same
 * `chrome.runtime` channels, so they get the same JSON round-trip pins.
 */
const operationAcknowledged = { ok: true } satisfies OperationAcknowledged;
const dismissCriticalAck = {
  ok: true,
  payload: systemCompatibilityStatus.payload,
} satisfies DismissCriticalLocalAiModalResponse;
const backgroundOperationError = {
  error: 'handler failed',
} satisfies BackgroundOperationError;

const AD_HOC_RESPONSES = [
  operationAcknowledged,
  dismissCriticalAck,
  backgroundOperationError,
] as const satisfies readonly BackgroundAckResponse[];

/**
 * The `Message` union has 26 members (message-types.ts), each with its own
 * discriminant since Phase R2.1 gave ReRunSystemCheckResponse its own
 * `RE_RUN_SYSTEM_CHECK` value (previously it duplicated
 * `SYSTEM_COMPATIBILITY_STATUS`).
 */
const EXPECTED_MESSAGE_KINDS = 26;

/** Discriminant → samples registry (completeness asserted in the registry tests). */
const COVERAGE = {
  DETECT_PII: [detectPii],
  CANCEL_DETECTION: [cancelDetection],
  DETECTION_CANCELED: [detectionCanceled],
  PII_RESULT: [piiResult],
  GET_NER_STATUS: [getNerStatus],
  NER_STATUS: [nerStatusResponse],
  NER_STATUS_CHANGED: [nerStatusChanged],
  OFFSCREEN_PING: [offscreenPing],
  OFFSCREEN_PONG: [offscreenPong],
  SETTINGS_UPDATED: [settingsUpdated],
  OPEN_OPTIONS_PAGE: [openOptionsPage],
  SYSTEM_COMPATIBILITY_STATUS: [systemCompatibilityStatus],
  GET_SYSTEM_COMPATIBILITY_STATUS: [getSystemCompatibilityStatus],
  SET_LOCAL_AI_DETECTION: [setLocalAiDetection],
  WARM_UP_LOCAL_AI: [warmUpLocalAi],
  SUPPORTED_PAGE_ACTIVITY: [supportedPageActivity],
  DISMISS_CRITICAL_LOCAL_AI_MODAL: [dismissCriticalLocalAiModal],
  COLLECT_SYSTEM_SIGNALS: [collectSystemSignals],
  SYSTEM_SIGNALS: [systemSignals],
  RE_RUN_SYSTEM_CHECK: [reRunSystemCheck, reRunSystemCheckResponse],
  APPLY_CRITICAL_RECOMMENDATION: [applyCriticalRecommendation],
  GET_PAGE_PROTECTION_STATE: [getPageProtectionState],
  PAGE_PROTECTION_STATE: [pageProtectionState],
  UPDATE_COMPANY_RULES: [updateCompanyRules],
  UPDATE_COMPANY_RULES_RESULT: [updateCompanyRulesResult],
} satisfies Record<string, readonly Message[]>;

// ------------------------------------------------------------------ tests ---

describe('message protocol golden samples', () => {
  test('covers every Message union member', () => {
    expect(SAMPLES.length).toBe(EXPECTED_MESSAGE_KINDS);
  });

  test.each(SAMPLES.map((sample) => [labelFor(sample), sample] as const))(
    'is JSON round-trip stable: %s',
    (_label, sample) => {
      const throughWire = JSON.parse(JSON.stringify(sample)) as Message;
      expect(throughWire).toStrictEqual(sample);
    },
  );
});

describe('coverage registry', () => {
  const allRegistrySamples = Object.values(COVERAGE).flat();
  const sampleSet = new Set<unknown>(allRegistrySamples as unknown[]);

  test('registry keys match the set of distinct discriminants', () => {
    const discriminants = new Set(SAMPLES.map((sample) => (sample as { type: string }).type));
    expect(Object.keys(COVERAGE).sort()).toEqual([...discriminants].sort());
  });

  test('registry lists every sample exactly once', () => {
    expect(allRegistrySamples.length).toBe(SAMPLES.length);
    expect(sampleSet.size).toBe(SAMPLES.length);
    for (const sample of SAMPLES) {
      expect(sampleSet.has(sample as unknown as object)).toBe(true);
    }
  });
});

describe('discriminant registry', () => {
  const byType = new Map<string, number>();
  for (const sample of SAMPLES) {
    // Every union member narrows to an object with a literal-ish `type`.
    byType.set(
      (sample as { type: string }).type,
      (byType.get((sample as { type: string }).type) ?? 0) + 1,
    );
  }

  test('counts the expected number of distinct discriminants', () => {
    // EXPECTED_MESSAGE_KINDS members minus the one shared request/response
    // pair — see DUPLICATED_ALLOWED below.
    expect(byType.size).toBe(EXPECTED_MESSAGE_KINDS - DUPLICATED_ALLOWED.size);
  });

  /**
   * Phase R2.1 renamed `ReRunSystemCheckResponse` from the duplicated
   * `'SYSTEM_COMPATIBILITY_STATUS'` (two RESPONSE types colliding — a real
   * hazard, since a receiver switching on inbound messages could not tell
   * which response it got) to `'RE_RUN_SYSTEM_CHECK'`. Request/response pairs
   * sharing a discriminant are safe by construction: they travel in opposite
   * directions (`onMessage` inbound vs. `sendResponse`/`sendMessage` reply),
   * so no receiver branches on an ambiguous union. Any NEW duplicate must be
   * added here with the same justification.
   */
  const DUPLICATED_ALLOWED = new Set(['RE_RUN_SYSTEM_CHECK']);

  test('every discriminant is unique except the allowed request/response pair', () => {
    const duplicated = [...byType.entries()].filter(([, count]) => count > 1);
    expect(duplicated.map(([type]) => type).sort()).toEqual([...DUPLICATED_ALLOWED].sort());
    for (const count of byType.values()) {
      expect(count >= 1 && count <= 2).toBe(true);
    }
  });
});

describe('ad-hoc responses + runtime message guard (Phase R2.2)', () => {
  test.each(
    AD_HOC_RESPONSES.map((response, index) => [`ad-hoc response #${index}`, response] as const),
  )('is JSON round-trip stable: %s', (_label, sample) => {
    const throughWire = JSON.parse(JSON.stringify(sample)) as BackgroundAckResponse;
    expect(throughWire).toStrictEqual(sample);
  });

  test('MESSAGE_DISCRIMINANTS mirrors the Message union exactly', () => {
    // The runtime registry the asMessage guard validates against must cover
    // every union discriminant — and only those — or inbound traffic gets
    // dropped that a context has a handler for.
    const discriminants = new Set(SAMPLES.map((sample) => (sample as { type: string }).type));
    expect(new Set(MESSAGE_DISCRIMINANTS).size).toBe(discriminants.size);
    for (const type of discriminants) {
      expect(MESSAGE_DISCRIMINANTS).toContain(type);
    }
  });

  test('asMessage passes canonical samples through unchanged', () => {
    for (const sample of SAMPLES) {
      expect(asMessage(JSON.parse(JSON.stringify(sample)), 'test')).toStrictEqual(sample);
    }
  });

  test('asMessage rejects malformed traffic tolerantly', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(asMessage(undefined, 'test')).toBeNull();
      expect(asMessage(null, 'test')).toBeNull();
      expect(asMessage(42, 'test')).toBeNull();
      expect(asMessage({}, 'test')).toBeNull(); // no type
      expect(asMessage({ type: 7 }, 'test')).toBeNull(); // non-string type
      expect(asMessage({ type: 'UNKNOWN_LATER_ADDITION' }, 'test')).toBeNull();
      expect(warnSpy).toHaveBeenCalledTimes(6);
    } finally {
      warnSpy.mockRestore();
    }
  });
});

function labelFor(sample: Message): string {
  switch ((sample as { type: string }).type) {
    case 'SYSTEM_COMPATIBILITY_STATUS':
      return 'SYSTEM_COMPATIBILITY_STATUS (GET_SYSTEM_COMPATIBILITY_STATUS response)';
    case 'RE_RUN_SYSTEM_CHECK':
      return 'pendingCriticalRecommendation' in sample
        ? 'RE_RUN_SYSTEM_CHECK (response)'
        : 'RE_RUN_SYSTEM_CHECK (request)';
    default:
      return (sample as { type: string }).type;
  }
}
