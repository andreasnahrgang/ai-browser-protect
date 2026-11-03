import {
  type CollectSystemSignalsRequest,
  type DismissCriticalLocalAiModalRequest,
  type GetSystemCompatibilityStatusRequest,
  type SetLocalAiDetectionRequest,
  type SupportedPageActivityRequest,
  type SystemCompatibilityStatus,
  type SystemCompatibilityStatusResponse,
  type SystemSignalsResponse,
  type WarmupLocalAiRequest,
} from '../../../src/shared/protocol/message-types';
import {
  ENTITY_TYPES,
  isEntityType,
  type EntityType,
} from '../../../src/shared/protocol/entity-types';
import { type PassiveSystemSignals } from '../../../src/shared/protocol/system-compatibility-policy';
import { isNerStatus } from '../../../src/shared/protocol/message-validation';
import {
  COMPANY_SECRET_ENTITY_TYPES,
  isCompanyRuleRejectionReason,
  isCompanySecretEntityType,
  normalizeCompanyRulesUpdateReport,
} from '../../../src/shared/protocol/company-secrets';

describe('EntityType contract', () => {
  test('contains existing and new taxonomy values in review order', () => {
    const expected: EntityType[] = [
      'PERSON',
      'EMAIL',
      'PHONE',
      'CREDIT_CARD',
      'SSN',
      'IBAN',
      'IP_ADDRESS',
      'LOCATION',
      'ORGANIZATION',
      'ADDRESS',
      'URL',
      'USERNAME',
      'PASSWORD',
      'BANK_ACCOUNT',
      'DATE',
      'MISC',
      'PROJECT_CODE',
      'TICKET_ID',
      'INTERNAL_REF',
      'CUSTOM_SECRET',
    ];

    expect(ENTITY_TYPES).toEqual(expected);
  });

  test('isEntityType accepts every taxonomy value and rejects everything else', () => {
    for (const type of ENTITY_TYPES) {
      expect(isEntityType(type)).toBe(true);
    }
    expect(isEntityType('RETIRED_TYPE')).toBe(false);
    expect(isEntityType('person')).toBe(false);
    expect(isEntityType(7)).toBe(false);
    expect(isEntityType(null)).toBe(false);
    expect(isEntityType(undefined)).toBe(false);
  });

  test('contains system compatibility message contracts', () => {
    const request: GetSystemCompatibilityStatusRequest = {
      type: 'GET_SYSTEM_COMPATIBILITY_STATUS',
    };
    const collect: CollectSystemSignalsRequest = { type: 'COLLECT_SYSTEM_SIGNALS' };
    const setLocalAi: SetLocalAiDetectionRequest = {
      type: 'SET_LOCAL_AI_DETECTION',
      payload: { enabled: true },
    };
    const warmUp: WarmupLocalAiRequest = {
      type: 'WARM_UP_LOCAL_AI',
      payload: { config: { ner_provider: 'transformers' } },
    };
    const activity: SupportedPageActivityRequest = {
      type: 'SUPPORTED_PAGE_ACTIVITY',
      payload: { visible: true },
    };
    const dismissModal: DismissCriticalLocalAiModalRequest = {
      type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL',
    };
    const response: SystemCompatibilityStatusResponse = {
      type: 'SYSTEM_COMPATIBILITY_STATUS',
      payload: {
        schemaVersion: 1,
        policyVersion: 2,
        checkedAt: 1,
        browserMemoryGb: 2,
        webGpu: 'unknown',
        tier: 'critical',
        recommendation: 'auto-disable-local-ai',
        notes: ['Browser-reported memory is low.'],
        localAiState: 'enabled',
        runtimeState: 'not-loaded',
        criticalModal: 'pending',
        lowMemoryOverride: false,
      },
    };

    expect(request.type).toBe('GET_SYSTEM_COMPATIBILITY_STATUS');
    expect(collect.type).toBe('COLLECT_SYSTEM_SIGNALS');
    expect(setLocalAi.payload.enabled).toBe(true);
    expect(warmUp.payload?.config?.ner_provider).toBe('transformers');
    expect(activity.payload.visible).toBe(true);
    expect(dismissModal.type).toBe('DISMISS_CRITICAL_LOCAL_AI_MODAL');
    expect(response.payload.tier).toBe('critical');
  });

  test('wire status carries the override fields the background sends', () => {
    const status: SystemCompatibilityStatus = {
      schemaVersion: 1,
      policyVersion: 2,
      checkedAt: 1,
      browserMemoryGb: 2,
      webGpu: 'unavailable',
      tier: 'critical',
      recommendation: 'auto-disable-local-ai',
      notes: [],
      localAiState: 'enabled-low-memory-override',
      runtimeState: 'ready',
      criticalModal: 'dismissed',
      lowMemoryOverride: true,
      recommendationDeclinedAt: 42,
    };

    expect(status.lowMemoryOverride).toBe(true);
    expect(status.recommendationDeclinedAt).toBe(42);
  });

  test('signal payload is exactly the policy input shape', () => {
    const signals: PassiveSystemSignals = { browserMemoryGb: 8, webGpu: 'available' };
    const response: SystemSignalsResponse = { type: 'SYSTEM_SIGNALS', payload: signals };

    expect(response.payload).toEqual(signals);
  });
});

describe('CompanySecretEntityType', () => {
  test('is a subset of the canonical EntityType taxonomy', () => {
    expect(COMPANY_SECRET_ENTITY_TYPES).toEqual([
      'PROJECT_CODE',
      'TICKET_ID',
      'INTERNAL_REF',
      'CUSTOM_SECRET',
    ]);
    for (const type of COMPANY_SECRET_ENTITY_TYPES) {
      expect(ENTITY_TYPES).toContain(type);
      expect(isCompanySecretEntityType(type)).toBe(true);
    }
  });

  test('rejects taxonomy values tenant rules may not target', () => {
    expect(isCompanySecretEntityType('PERSON')).toBe(false);
    expect(isCompanySecretEntityType('EMAIL')).toBe(false);
    expect(isCompanySecretEntityType(7)).toBe(false);
    expect(isCompanySecretEntityType(undefined)).toBe(false);
  });
});

describe('normalizeCompanyRulesUpdateReport', () => {
  test('accepts a well-formed report', () => {
    expect(normalizeCompanyRulesUpdateReport({ accepted: 1, rejected: [] })).not.toBeNull();
    expect(
      normalizeCompanyRulesUpdateReport({
        accepted: 0,
        rejected: [{ index: 0, pattern: 'BLUE-\\d+', reason: 'invalid regex' }],
        error: 'partial',
      }),
    ).not.toBeNull();
  });

  test('rejects malformed counts, rejected entries, and non-objects', () => {
    expect(normalizeCompanyRulesUpdateReport(null)).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ rejected: [] })).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ accepted: -1, rejected: [] })).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ accepted: 1.5, rejected: [] })).toBeNull();
    expect(
      normalizeCompanyRulesUpdateReport({
        accepted: 1,
        rejected: [{ index: -1, pattern: 'x', reason: 'r' }],
      }),
    ).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ accepted: 1, rejected: [null] })).toBeNull();
    expect(normalizeCompanyRulesUpdateReport({ accepted: 1, rejected: [], error: 3 })).toBeNull();
  });

  test('keeps a rejected rule whose reason is not in the vocabulary as unknown', () => {
    const report = normalizeCompanyRulesUpdateReport({
      accepted: 0,
      rejected: [{ index: 2, pattern: 'BLUE-\\d+', reason: 'quota exceeded' }],
    });

    expect(report).toEqual({
      accepted: 0,
      rejected: [{ index: 2, pattern: 'BLUE-\\d+', reason: 'unknown' }],
    });
  });

  test('isCompanyRuleRejectionReason accepts the pipeline reasons and the fallback', () => {
    expect(isCompanyRuleRejectionReason('unsupported entity type')).toBe(true);
    expect(isCompanyRuleRejectionReason('invalid regex')).toBe(true);
    expect(isCompanyRuleRejectionReason('unknown')).toBe(true);
    expect(isCompanyRuleRejectionReason('quota exceeded')).toBe(false);
    expect(isCompanyRuleRejectionReason(7)).toBe(false);
  });
});

describe('isNerStatus', () => {
  test('accepts a well-formed status payload', () => {
    expect(isNerStatus({ mode: 'transformers', state: 'ready', modelLabel: 'BardsAI' })).toBe(true);
    expect(isNerStatus({ mode: 'off', state: 'idle' })).toBe(true);
    expect(
      isNerStatus({
        mode: 'transformers',
        state: 'ready',
        model: 'bardsai',
        device: 'wasm',
        timings: {
          totalMs: 1200,
          loadMs: 900,
          inferenceMs: 28,
          chunkCount: 2,
          textBytes: 480,
          wasCold: true,
        },
      }),
    ).toBe(true);
  });

  test('rejects unknown modes, unknown states, and non-objects', () => {
    expect(isNerStatus({ mode: 'mystery', state: 'ready' })).toBe(false);
    expect(isNerStatus({ mode: 'off', state: 'mystery' })).toBe(false);
    expect(isNerStatus({ state: 'ready' })).toBe(false);
    expect(isNerStatus(null)).toBe(false);
    expect(isNerStatus('transformers')).toBe(false);
  });

  test('rejects model, device, and timing values outside their closed shapes', () => {
    expect(isNerStatus({ mode: 'transformers', state: 'ready', model: 'not-a-model' })).toBe(false);
    expect(isNerStatus({ mode: 'transformers', state: 'ready', device: 'webgl' })).toBe(false);
    expect(isNerStatus({ mode: 'transformers', state: 'ready', timings: 'fresh' })).toBe(false);
    expect(
      isNerStatus({ mode: 'transformers', state: 'ready', timings: { totalMs: 'fast' } }),
    ).toBe(false);
    expect(
      isNerStatus({
        mode: 'transformers',
        state: 'ready',
        timings: { totalMs: 1, inferenceMs: '2' },
      }),
    ).toBe(false);
    expect(
      isNerStatus({
        mode: 'transformers',
        state: 'ready',
        timings: { totalMs: 1, wasCold: 'yes' },
      }),
    ).toBe(false);
  });
});
