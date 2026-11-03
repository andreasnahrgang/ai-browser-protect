import type { FeedbackEntry } from '../../../src/shared/protocol/settings-types';

import type { EntityType } from '../../../src/shared/protocol/entity-types';

const mockLoadFeedbackLog = jest.fn<Promise<FeedbackEntry[]>, []>();
jest.mock('../../../src/shared/persistence/storage', () => ({
  loadFeedbackLog: () => mockLoadFeedbackLog(),
}));

import {
  applyAdaptiveAdjustment,
  computeAdaptiveThresholdAdjustments,
} from '../../../src/shared/detection/feedback';

function feedback(overrides: Partial<FeedbackEntry>): FeedbackEntry {
  return {
    text: 'Ada',
    detectedType: null,
    correctedType: 'PERSON',
    context: '',
    timestamp: 1,
    ...overrides,
  };
}

const dismissed = (type: EntityType): FeedbackEntry =>
  feedback({ detectedType: type, correctedType: 'NOT_PII' });
const added = (type: EntityType): FeedbackEntry =>
  feedback({ detectedType: null, correctedType: type });

describe('computeAdaptiveThresholdAdjustments', () => {
  beforeEach(() => {
    mockLoadFeedbackLog.mockReset();
  });

  test('an empty feedback log yields no adjustments', async () => {
    mockLoadFeedbackLog.mockResolvedValue([]);

    await expect(computeAdaptiveThresholdAdjustments()).resolves.toEqual({});
  });

  test('dismissal-heavy feedback raises the threshold for that type', async () => {
    mockLoadFeedbackLog.mockResolvedValue([dismissed('PERSON'), dismissed('PERSON')]);

    await expect(computeAdaptiveThresholdAdjustments()).resolves.toEqual({ PERSON: 0.2 });
  });

  test('addition-heavy feedback lowers the threshold for that type', async () => {
    mockLoadFeedbackLog.mockResolvedValue([added('EMAIL'), added('EMAIL')]);

    await expect(computeAdaptiveThresholdAdjustments()).resolves.toEqual({ EMAIL: -0.2 });
  });

  test('balanced feedback leaves the adjustment at zero', async () => {
    mockLoadFeedbackLog.mockResolvedValue([dismissed('PHONE'), added('PHONE')]);

    await expect(computeAdaptiveThresholdAdjustments()).resolves.toEqual({ PHONE: 0 });
  });

  test('retypes are ignored: only dismissals and additions move a threshold', async () => {
    mockLoadFeedbackLog.mockResolvedValue([
      feedback({ detectedType: 'PERSON', correctedType: 'EMAIL' }),
      feedback({ detectedType: null, correctedType: 'NOT_PII' }),
    ]);

    await expect(computeAdaptiveThresholdAdjustments()).resolves.toEqual({});
  });
});

describe('applyAdaptiveAdjustment', () => {
  test('returns the base threshold when there is no adjustment', () => {
    expect(applyAdaptiveAdjustment(0.5, undefined)).toBe(0.5);
    expect(applyAdaptiveAdjustment(0.5, 0)).toBe(0.5);
  });

  test('moves the base threshold by the adjustment', () => {
    expect(applyAdaptiveAdjustment(0.5, 0.2)).toBeCloseTo(0.7);
    expect(applyAdaptiveAdjustment(0.5, -0.2)).toBeCloseTo(0.3);
  });

  test('clamps the combined threshold to the supported range', () => {
    expect(applyAdaptiveAdjustment(0.9, 0.2)).toBe(0.99);
    expect(applyAdaptiveAdjustment(0.2, -0.2)).toBe(0.1);
  });
});
