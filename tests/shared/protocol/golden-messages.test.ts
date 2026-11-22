// Golden round-trip tests for the cross-context message protocol.
//
// Two guards live here:
//  1. Every member of the `Message` union must have a canonical sample AND be
//     JSON-serializable — the messages cross `chrome.runtime.postMessage` /
//     `sendMessage` boundaries, so a non-serializable payload (class instance,
//     Map, `undefined`-valued required field) would silently arrive mangled.
//  2. Discriminant uniqueness: every union member has its own `type` value, so
//     a reply can never be mistaken for a request (SystemCheckRerunResultResponse
//     is `SYSTEM_CHECK_RERUN_RESULT`, not its request's `RE_RUN_SYSTEM_CHECK`).
//     The registry tests below keep it that way.

import { readFileSync } from 'fs';
import { resolve } from 'path';

import type { DetectPiiRequest } from '../../../src/shared/protocol/message-types';
import type { DismissCriticalLocalAiModalRequest } from '../../../src/shared/protocol/message-types';
import type {
  GetPageProtectionStateRequest,
  NerStatusChangedBroadcast,
  OffscreenPongResponse,
  PageProtectionStateResponse,
  SystemCheckRerunResultResponse,
} from '../../../src/shared/protocol/message-types';
import {
  BACKGROUND_REQUEST_TYPES,
  MESSAGE_DISCRIMINANTS,
  REQUEST_REPLY_DISCRIMINANTS,
  type ApplyCriticalRecommendationRequest,
  type BackgroundAckResponse,
  type BackgroundOperationError,
  type CancelDetectionRequest,
  type CollectSystemSignalsRequest,
  type CompanySecretsStatusResponse,
  type DetectionCanceledResponse,
  type DismissCriticalLocalAiModalResponse,
  type GetCachedNerStatusRequest,
  type GetCompanySecretsStatusRequest,
  type GetNerStatusRequest,
  type GetSystemCompatibilityStatusRequest,
  type GetWasmStatusRequest,
  type Message,
  type OffscreenPingRequest,
  type OpenOptionsPageRequest,
  type OperationAcknowledged,
  type PiiResultResponse,
  type RerunSystemCheckRequest,
  type SetLocalAiDetectionRequest,
  type SupportedPageActivityRequest,
  type SystemCompatibilityStatusResponse,
  type SystemSignalsResponse,
  type UpdateCompanyRulesRequest,
  type UpdateCompanyRulesResultResponse,
  type UpdateContentSettingsRequest,
  type WarmupLocalAiRequest,
  type WasmStatusResponse,
} from '../../../src/shared/protocol/message-types';
import { asMessage } from '../../../src/shared/protocol/message-validation';
import { BACKGROUND_HANDLERS } from '../../../src/background/background-routes';
import {
  BACKGROUND_BROADCAST_TYPES,
  HANDLED_MESSAGE_TYPES,
  type MessageHandler,
} from '../../../src/shared/protocol/message-authorization';
import type {
  CompanyRulesRejectedRule,
  WasmCompanyRule,
} from '../../../src/shared/protocol/company-secrets';

// asMessage warns through the caller's logger, so the listener tag is whatever
// the module hands in. A recording logger keeps that traffic out of the run and
// counts exactly which rejections got reported.
function recordingLogger() {
  return {
    debug: jest.fn(),
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
}

const asMessageLogger = recordingLogger();

// ---------------------------------------------------------------- samples ---

const detectPii: DetectPiiRequest = {
  type: 'DETECT_PII',
  payload: {
    text: 'Contact Jordan Park at jordan.park@example.com by 15.01.1990.',
    requestId: 'req-1',
    config: { ner_provider: 'transformers' },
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
    nerStatus: {
      mode: 'transformers',
      state: 'ready',
      model: 'bardsai',
      modelLabel: 'BardsAI eu-pii-anonimization',
      device: 'wasm',
      timings: { totalMs: 21 },
    },
  },
};

const getNerStatus: GetNerStatusRequest = {
  type: 'GET_NER_STATUS',
  payload: { config: { ner_provider: 'fixture' } },
};

const getCachedNerStatus: GetCachedNerStatusRequest = {
  type: 'GET_CACHED_NER_STATUS',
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

const getWasmStatus: GetWasmStatusRequest = { type: 'GET_WASM_STATUS' };

const wasmStatus: WasmStatusResponse = {
  type: 'WASM_STATUS',
  payload: { loaded: true },
};

const offscreenPing: OffscreenPingRequest = { type: 'OFFSCREEN_PING' };

const offscreenPong: OffscreenPongResponse = {
  type: 'OFFSCREEN_PONG' as const,
  payload: { url: 'offscreen/offscreen.html' },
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
    lowMemoryOverride: false,
  },
};

const setLocalAiDetection: SetLocalAiDetectionRequest = {
  type: 'SET_LOCAL_AI_DETECTION',
  payload: { enabled: true },
};

const warmUpLocalAi: WarmupLocalAiRequest = {
  type: 'WARM_UP_LOCAL_AI',
  payload: { config: { ner_provider: 'transformers' } },
};

const supportedPageActivity: SupportedPageActivityRequest = {
  type: 'SUPPORTED_PAGE_ACTIVITY',
  payload: { visible: true },
};

const updateContentSettings: UpdateContentSettingsRequest = {
  type: 'UPDATE_CONTENT_SETTINGS',
  payload: {
    allowlist: [{ pattern: 'ACME', scope: 'any', addedAt: 1, source: 'detection' }],
    cancelDetectionBehavior: 'drop',
  },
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

const reRunSystemCheck: RerunSystemCheckRequest = { type: 'RE_RUN_SYSTEM_CHECK' };

const reRunSystemCheckResponse: SystemCheckRerunResultResponse = {
  type: 'SYSTEM_CHECK_RERUN_RESULT',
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

const getCompanySecretsStatus: GetCompanySecretsStatusRequest = {
  type: 'GET_COMPANY_SECRETS_STATUS',
};

const companySecretsStatus: CompanySecretsStatusResponse = {
  type: 'COMPANY_SECRETS_STATUS',
  payload: {
    status: {
      hostState: 'reachable',
      source: 'native',
      packId: 'fixture-pack',
      packVersion: '1.0.0',
      signatureState: 'verified',
      activeRuleCount: 1,
      rejectedRules: [],
      lastSyncAt: 1_700_000_000_000,
      lastError: null,
      lastErrorCode: null,
      cacheAgeHours: null,
    },
    rules: [
      {
        id: 'project',
        pattern: 'PRJ-[0-9]{4}',
        entityType: 'PROJECT_CODE',
        priority: 10,
      },
    ],
  },
};

const updateCompanyRules: UpdateCompanyRulesRequest = {
  type: 'UPDATE_COMPANY_RULES',
  payload: { rules: [wasmCompanyRule] },
};

const rejectedRule: CompanyRulesRejectedRule = {
  index: 0,
  pattern: 'bad(?:lookahead',
  reason: 'invalid regex',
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
  getCachedNerStatus,
  nerStatusResponse,
  nerStatusChanged,
  getWasmStatus,
  wasmStatus,
  offscreenPing,
  offscreenPong,
  openOptionsPage,
  getSystemCompatibilityStatus,
  systemCompatibilityStatus,
  setLocalAiDetection,
  warmUpLocalAi,
  supportedPageActivity,
  updateContentSettings,
  dismissCriticalLocalAiModal,
  collectSystemSignals,
  systemSignals,
  reRunSystemCheck,
  reRunSystemCheckResponse,
  applyCriticalRecommendation,
  getPageProtectionState,
  pageProtectionState,
  getCompanySecretsStatus,
  companySecretsStatus,
  updateCompanyRules,
  updateCompanyRulesResult,
] as const satisfies readonly Message[];

/**
 * The ad-hoc background replies (no discriminant, therefore not
 * `Message` members) got named types in message-types.ts. They cross the same
 * `chrome.runtime` channels, so they get the same JSON round-trip pins.
 */
const operationAcknowledged = { ok: true } satisfies OperationAcknowledged;
const dismissCriticalAck = {
  ok: true,
  payload: systemCompatibilityStatus.payload,
} satisfies DismissCriticalLocalAiModalResponse;
const backgroundOperationError = {
  ok: false,
  error: 'handler failed',
} satisfies BackgroundOperationError;

const AD_HOC_RESPONSES = [
  operationAcknowledged,
  dismissCriticalAck,
  backgroundOperationError,
] as const satisfies readonly BackgroundAckResponse[];

/**
 * The `Message` union has 29 members (message-types.ts), each with its own
 * discriminant: a reply can never type-check or validate as a request.
 */
const EXPECTED_MESSAGE_KINDS = 31;

/** Discriminant → samples registry (completeness asserted in the registry tests). */
const COVERAGE = {
  DETECT_PII: [detectPii],
  CANCEL_DETECTION: [cancelDetection],
  DETECTION_CANCELED: [detectionCanceled],
  PII_RESULT: [piiResult],
  GET_NER_STATUS: [getNerStatus],
  GET_CACHED_NER_STATUS: [getCachedNerStatus],
  NER_STATUS: [nerStatusResponse],
  NER_STATUS_CHANGED: [nerStatusChanged],
  GET_WASM_STATUS: [getWasmStatus],
  WASM_STATUS: [wasmStatus],
  OFFSCREEN_PING: [offscreenPing],
  OFFSCREEN_PONG: [offscreenPong],
  OPEN_OPTIONS_PAGE: [openOptionsPage],
  SYSTEM_COMPATIBILITY_STATUS: [systemCompatibilityStatus],
  GET_SYSTEM_COMPATIBILITY_STATUS: [getSystemCompatibilityStatus],
  SET_LOCAL_AI_DETECTION: [setLocalAiDetection],
  WARM_UP_LOCAL_AI: [warmUpLocalAi],
  SUPPORTED_PAGE_ACTIVITY: [supportedPageActivity],
  UPDATE_CONTENT_SETTINGS: [updateContentSettings],
  DISMISS_CRITICAL_LOCAL_AI_MODAL: [dismissCriticalLocalAiModal],
  COLLECT_SYSTEM_SIGNALS: [collectSystemSignals],
  SYSTEM_SIGNALS: [systemSignals],
  RE_RUN_SYSTEM_CHECK: [reRunSystemCheck],
  SYSTEM_CHECK_RERUN_RESULT: [reRunSystemCheckResponse],
  APPLY_CRITICAL_RECOMMENDATION: [applyCriticalRecommendation],
  GET_PAGE_PROTECTION_STATE: [getPageProtectionState],
  PAGE_PROTECTION_STATE: [pageProtectionState],
  GET_COMPANY_SECRETS_STATUS: [getCompanySecretsStatus],
  COMPANY_SECRETS_STATUS: [companySecretsStatus],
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

  test('declares every union member with its own discriminant', () => {
    // Requests and replies never share a value: a reply that reuses its
    // request's discriminant would type-check and validate as that request.
    expect(byType.size).toBe(EXPECTED_MESSAGE_KINDS);
    for (const [type, count] of byType) {
      expect([type, count]).toEqual([type, 1]);
    }
  });
});

describe('ad-hoc responses + runtime message guard', () => {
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
      expect(asMessage(JSON.parse(JSON.stringify(sample)), asMessageLogger)).toStrictEqual(sample);
    }
  });

  test('asMessage accepts a PII_RESULT carrying a degraded NER outcome', () => {
    const degraded: PiiResultResponse = {
      ...piiResult,
      payload: {
        ...piiResult.payload,
        nerFailure: { state: 'unavailable', message: 'Missing transformer NER assets' },
      },
    };

    expect(asMessage(JSON.parse(JSON.stringify(degraded)), asMessageLogger)).toStrictEqual(
      degraded,
    );
  });

  test('asMessage rejects malformed traffic tolerantly', () => {
    asMessageLogger.warn.mockClear();
    expect(asMessage(undefined, asMessageLogger)).toBeNull();
    expect(asMessage(null, asMessageLogger)).toBeNull();
    expect(asMessage(42, asMessageLogger)).toBeNull();
    expect(asMessage({}, asMessageLogger)).toBeNull(); // no type
    expect(asMessage({ type: 7 }, asMessageLogger)).toBeNull(); // non-string type
    expect(asMessage({ type: 'UNKNOWN_LATER_ADDITION' }, asMessageLogger)).toBeNull();
    expect(asMessageLogger.warn).toHaveBeenCalledTimes(6);
    expect(asMessageLogger.warn).toHaveBeenCalledWith(
      'ignored message with unknown type',
      'UNKNOWN_LATER_ADDITION',
    );
  });

  test('asMessage rejects known discriminants whose payload breaks the contract', () => {
    asMessageLogger.warn.mockClear();
    const malformed: Array<[string, unknown]> = [
      ['DETECT_PII without a payload', { type: 'DETECT_PII' }],
      ['DETECT_PII without text', { type: 'DETECT_PII', payload: { requestId: 'req-1' } }],
      [
        'DETECT_PII with a non-object config',
        { type: 'DETECT_PII', payload: { text: 'x', requestId: 'req-1', config: 'off' } },
      ],
      [
        'DETECT_PII with an off-contract provider in its config',
        {
          type: 'DETECT_PII',
          payload: { text: 'x', requestId: 'req-1', config: { ner_provider: 'remote' } },
        },
      ],
      [
        'GET_NER_STATUS with an unknown model in its config',
        { type: 'GET_NER_STATUS', payload: { config: { ner_model: 'gpt-4' } } },
      ],
      [
        'WARM_UP_LOCAL_AI with an off-contract WebGPU dtype in its config',
        { type: 'WARM_UP_LOCAL_AI', payload: { config: { ner_webgpu_dtype: 'fp16' } } },
      ],
      ['CANCEL_DETECTION without requestId', { type: 'CANCEL_DETECTION', payload: {} }],
      [
        'CANCEL_DETECTION with a non-string ownerScope',
        { type: 'CANCEL_DETECTION', payload: { requestId: 'req-1', ownerScope: 7 } },
      ],
      [
        'PII_RESULT with a malformed span',
        { type: 'PII_RESULT', payload: { requestId: 'req-1', spans: [{ start: 3 }] } },
      ],
      [
        'PII_RESULT with an unknown NER failure state',
        {
          type: 'PII_RESULT',
          payload: { requestId: 'req-1', spans: [], nerFailure: { state: 'maybe' } },
        },
      ],
      [
        'PII_RESULT with a non-string NER failure message',
        {
          type: 'PII_RESULT',
          payload: { requestId: 'req-1', spans: [], nerFailure: { state: 'failed', message: 7 } },
        },
      ],
      [
        'PII_RESULT with a malformed NER status',
        {
          type: 'PII_RESULT',
          payload: { requestId: 'req-1', spans: [], nerStatus: { mode: 'transformers' } },
        },
      ],
      [
        'PII_RESULT with inverted span offsets',
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'req-1',
            spans: [
              { start: 9, end: 3, entity_type: 'PERSON', score: 0.9, text: 'x', source: 'ner' },
            ],
          },
        },
      ],
      [
        'PII_RESULT with a zero-width span',
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'req-1',
            spans: [
              { start: 5, end: 5, entity_type: 'PERSON', score: 0.9, text: '', source: 'ner' },
            ],
          },
        },
      ],
      [
        'PII_RESULT with a fractional span offset',
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'req-1',
            spans: [
              { start: 1.5, end: 3, entity_type: 'PERSON', score: 0.9, text: 'x', source: 'ner' },
            ],
          },
        },
      ],
      [
        'PII_RESULT with a negative span offset',
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'req-1',
            spans: [
              { start: -1, end: 3, entity_type: 'PERSON', score: 0.9, text: 'x', source: 'ner' },
            ],
          },
        },
      ],
      [
        'PII_RESULT with a span score above 1',
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'req-1',
            spans: [
              { start: 0, end: 3, entity_type: 'PERSON', score: 1.5, text: 'x', source: 'ner' },
            ],
          },
        },
      ],
      [
        'PII_RESULT with a non-boolean span inCodeBlock',
        {
          type: 'PII_RESULT',
          payload: {
            requestId: 'req-1',
            spans: [
              {
                start: 0,
                end: 3,
                entity_type: 'PERSON',
                score: 0.9,
                text: 'x',
                source: 'ner',
                inCodeBlock: 'yes',
              },
            ],
          },
        },
      ],
      [
        'NER_STATUS with an unknown runtime state',
        { type: 'NER_STATUS', payload: { mode: 'off', state: 'sleeping' } },
      ],
      [
        'OFFSCREEN_PING carrying a payload',
        { type: 'OFFSCREEN_PING', payload: { requestId: 'r' } },
      ],
      [
        'OPEN_OPTIONS_PAGE with a non-string url',
        { type: 'OPEN_OPTIONS_PAGE', payload: { url: undefined } },
      ],
      [
        'SET_LOCAL_AI_DETECTION with a string flag',
        { type: 'SET_LOCAL_AI_DETECTION', payload: { enabled: 'true' } },
      ],
      ['SUPPORTED_PAGE_ACTIVITY without visible', { type: 'SUPPORTED_PAGE_ACTIVITY', payload: {} }],
      [
        'UPDATE_CONTENT_SETTINGS without an owned key',
        { type: 'UPDATE_CONTENT_SETTINGS', payload: {} },
      ],
      [
        'UPDATE_CONTENT_SETTINGS with an unknown cancel behavior',
        { type: 'UPDATE_CONTENT_SETTINGS', payload: { cancelDetectionBehavior: 'always' } },
      ],
      [
        'UPDATE_CONTENT_SETTINGS with a malformed allowlist entry',
        { type: 'UPDATE_CONTENT_SETTINGS', payload: { allowlist: [{ pattern: 'ACME' }] } },
      ],
      [
        'SYSTEM_COMPATIBILITY_STATUS with an off-contract tier',
        {
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: { ...systemCompatibilityStatus.payload, tier: 'great' },
        },
      ],
      [
        'SYSTEM_COMPATIBILITY_STATUS with an off-contract Local AI state',
        {
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: { ...systemCompatibilityStatus.payload, localAiState: 'sleeping' },
        },
      ],
      [
        'SYSTEM_COMPATIBILITY_STATUS with a non-string note',
        {
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: { ...systemCompatibilityStatus.payload, notes: [7] },
        },
      ],
      [
        'SYSTEM_COMPATIBILITY_STATUS with a non-numeric memory reading',
        {
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: { ...systemCompatibilityStatus.payload, browserMemoryGb: '16' },
        },
      ],
      [
        'SYSTEM_COMPATIBILITY_STATUS with a non-numeric decline timestamp',
        {
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: { ...systemCompatibilityStatus.payload, recommendationDeclinedAt: 'yesterday' },
        },
      ],
      [
        'SYSTEM_COMPATIBILITY_STATUS with a malformed load failure',
        {
          type: 'SYSTEM_COMPATIBILITY_STATUS',
          payload: { ...systemCompatibilityStatus.payload, loadFailure: { message: 'boom' } },
        },
      ],
      [
        'SYSTEM_CHECK_RERUN_RESULT without the pending flag',
        { type: 'SYSTEM_CHECK_RERUN_RESULT', payload: systemCompatibilityStatus.payload },
      ],
      [
        'PAGE_PROTECTION_STATE with an unknown composer state',
        { type: 'PAGE_PROTECTION_STATE', payload: { composerMatch: 'guessed' } },
      ],
      [
        'UPDATE_COMPANY_RULES with a malformed rule',
        { type: 'UPDATE_COMPANY_RULES', payload: { rules: [{ pattern: 'PRJ-1' }] } },
      ],
      ['SYSTEM_SIGNALS without webGpu', { type: 'SYSTEM_SIGNALS', payload: { notes: [] } }],
      [
        'SYSTEM_SIGNALS with an off-contract webGpu value',
        { type: 'SYSTEM_SIGNALS', payload: { webGpu: 'maybe' } },
      ],
      [
        'UPDATE_COMPANY_RULES_RESULT with a fractional accepted count',
        { type: 'UPDATE_COMPANY_RULES_RESULT', payload: { accepted: 0.5, rejected: [] } },
      ],
      [
        'UPDATE_COMPANY_RULES_RESULT with a negative accepted count',
        { type: 'UPDATE_COMPANY_RULES_RESULT', payload: { accepted: -1, rejected: [] } },
      ],
    ];

    for (const [label, message] of malformed) {
      expect([label, asMessage(message, asMessageLogger)]).toEqual([label, null]);
    }
    expect(asMessageLogger.warn).toHaveBeenCalledTimes(malformed.length);
  });

  test('asMessage passes additive fields through unchanged', () => {
    const extended = {
      ...detectPii,
      futureFlag: true,
      payload: { ...detectPii.payload, futureField: 'x' },
    };

    expect(asMessage(extended, asMessageLogger)).toBe(extended);
  });
});

describe('background message ownership', () => {
  test('the ownership list and router table cover each other exactly', () => {
    expect(Object.keys(BACKGROUND_HANDLERS).sort()).toEqual([...BACKGROUND_REQUEST_TYPES].sort());
  });
});

describe('handler policy ownership', () => {
  // Each listener branches on its inbound discriminants inline; the scan keeps
  // HANDLED_MESSAGE_TYPES (which keys the caller policy) equal to the branches
  // actually implemented. The background dispatches requests through
  // BACKGROUND_HANDLERS (covered above), so only its broadcast branches are
  // literal and the scan compares them with the broadcast subset.
  interface ListenerSource {
    handler: MessageHandler;
    file: string;
    pattern: RegExp;
    expected?: readonly string[];
  }

  const LISTENER_SOURCES: readonly ListenerSource[] = [
    {
      handler: 'detection-offscreen',
      file: resolve(__dirname, '..', '..', '..', 'src', 'offscreen', 'offscreen.ts'),
      pattern: /message\.type\s*[!=]==\s*'([A-Z_]+)'/g,
    },
    {
      handler: 'system-check-offscreen',
      file: resolve(
        __dirname,
        '..',
        '..',
        '..',
        'src',
        'system-check',
        'system-check-offscreen.ts',
      ),
      pattern: /parsed\??\.type\s*[!=]==\s*'([A-Z_]+)'/g,
    },
    {
      handler: 'popup',
      file: resolve(__dirname, '..', '..', '..', 'src', 'popup', 'popup-model.ts'),
      pattern: /message\?\.type\s*===\s*'([A-Z_]+)'/g,
    },
    {
      handler: 'content-script',
      file: resolve(__dirname, '..', '..', '..', 'src', 'content', 'session', 'content-session.ts'),
      pattern: /message\.type\s*===\s*'([A-Z_]+)'/g,
    },
    {
      handler: 'background',
      file: resolve(__dirname, '..', '..', '..', 'src', 'background', 'service-worker.ts'),
      pattern: /message\.type\s*===\s*'([A-Z_]+)'/g,
      expected: BACKGROUND_BROADCAST_TYPES,
    },
  ];

  test.each(LISTENER_SOURCES)(
    '$handler handles exactly the types its policy covers',
    ({ handler, file, pattern, expected }) => {
      const source = readFileSync(file, 'utf8');
      const handled = [...source.matchAll(pattern)].map((match) => match[1]);
      const declared = expected ?? HANDLED_MESSAGE_TYPES[handler];
      expect([...new Set(handled)].sort()).toEqual([...declared].sort());
    },
  );
});

describe('reply correlation', () => {
  // Requests answered outside the service worker: by the offscreen document
  // (COLLECT_SYSTEM_SIGNALS, OFFSCREEN_PING, UPDATE_COMPANY_RULES) or by the
  // content script (GET_PAGE_PROTECTION_STATE).
  const NON_BACKGROUND_REQUESTS = [
    'COLLECT_SYSTEM_SIGNALS',
    'GET_PAGE_PROTECTION_STATE',
    'OFFSCREEN_PING',
    'UPDATE_COMPANY_RULES',
  ] as const;

  test('declares exactly one reply entry per request type', () => {
    const declared = Object.keys(REQUEST_REPLY_DISCRIMINANTS);
    expect(declared.sort()).toEqual(
      [...BACKGROUND_REQUEST_TYPES, ...NON_BACKGROUND_REQUESTS].sort(),
    );
    for (const request of NON_BACKGROUND_REQUESTS) {
      expect(MESSAGE_DISCRIMINANTS).toContain(request);
    }
  });

  test('every declared reply discriminant is a known Message member, declared once', () => {
    for (const discriminants of Object.values(REQUEST_REPLY_DISCRIMINANTS)) {
      expect(new Set(discriminants).size).toBe(discriminants.length);
      for (const discriminant of discriminants) {
        expect(MESSAGE_DISCRIMINANTS).toContain(discriminant);
      }
    }
  });
});

function labelFor(sample: Message): string {
  switch ((sample as { type: string }).type) {
    case 'SYSTEM_COMPATIBILITY_STATUS':
      return 'SYSTEM_COMPATIBILITY_STATUS (GET_SYSTEM_COMPATIBILITY_STATUS response)';
    default:
      return (sample as { type: string }).type;
  }
}
