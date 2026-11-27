import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { createTestModel } from '../../src/popup/models/test-model';

jest.mock('../../src/shared/storage', () => ({
  loadSettings: jest.fn(async () => ({ ...require('../../src/shared/constants').DEFAULT_SETTINGS })),
  clearFeedback: jest.fn(async () => undefined),
}));

const { clearFeedback } = jest.requireMock('../../src/shared/storage');

function setup() {
  const settings = { ...DEFAULT_SETTINGS };
  const refreshStats = jest.fn(async () => undefined);
  const applySettings = jest.fn();
  const fetchNerStatus = jest.fn(async () => ({
    mode: 'transformers' as const,
    state: 'ready' as const,
    modelLabel: 'BardsAI',
  }));
  const renderNerStatus = jest.fn();
  const nerStatus = { set: jest.fn() } as any;
  const cpuFallback = { set: jest.fn() } as any;
  const kit = createTestModel({
    getSettings: () => settings,
    getNerModel: () => 'bardsai',
    applySettings,
    refreshStats,
    fetchNerStatus,
    renderNerStatus,
    nerStatus,
    cpuFallback,
  });
  (globalThis as any).chrome = {
    runtime: {
      sendMessage: jest.fn(async () => ({
        type: 'PII_RESULT',
        payload: {
          spans: [{ start: 0, end: 4, entity_type: 'PERSON', text: 'Dana', score: 0.9 }],
          timings: { totalMs: 5 },
        },
      })),
    },
  };
  return { kit, applySettings, refreshStats, fetchNerStatus, renderNerStatus };
}

describe('popup test model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('runs detection and formats the result', async () => {
    const h = setup();
    await h.kit.model.runDetection();

    expect(h.applySettings).toHaveBeenCalled();
    expect(h.fetchNerStatus).toHaveBeenCalled();
    expect(h.renderNerStatus).toHaveBeenCalled();
    expect(get(h.kit.model.resultText)).toContain('Found 1 PII span');
    expect(get(h.kit.model.runCount)).toBe(1);
    expect(h.refreshStats).toHaveBeenCalled();
  });

  test('clears feedback and refreshes stats', async () => {
    const h = setup();
    await h.kit.model.clearFeedback();

    expect(clearFeedback).toHaveBeenCalled();
    expect(h.refreshStats).toHaveBeenCalled();
  });

  test('sets feedback counts through the kit', () => {
    const h = setup();
    h.kit.setFeedbackCounts({ confirmed: 1, ignored: 2, pending: 3 });
    expect(get(h.kit.model.feedbackCounts)).toEqual({ confirmed: 1, ignored: 2, pending: 3 });
  });
});
