/**
 * @jest-environment jsdom
 */

import { get, writable } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/protocol/constants';
import type { NerStatus, PiiSpan } from '../../src/shared/protocol/message-types';
import {
  defaultSelfTestInput,
  formatSelfTestReport,
  runSelfTest,
  type SelfTestDeps,
} from '../../src/popup/popup-self-test';

const SETTINGS_KEY = 'pg_settings';
const INPUT = 'Jane Doe, jane@example.com';

function installChrome(reply: unknown | ((message: { type?: string }) => unknown)): void {
  const storageGet = chrome.storage.local.get as jest.Mock;
  storageGet.mockImplementation(async (key: string) =>
    key === SETTINGS_KEY ? { [SETTINGS_KEY]: DEFAULT_SETTINGS } : {},
  );
  const sendMessage = chrome.runtime.sendMessage as jest.Mock;
  if (typeof reply === 'function') {
    sendMessage.mockImplementation(async (message: { type?: string }) => reply(message));
  } else {
    sendMessage.mockResolvedValue(reply);
  }
}

const span = (text: string, start = 0): PiiSpan => ({
  start,
  end: start + text.length,
  entity_type: 'PERSON',
  score: 0.987,
  text,
  source: 'regex',
  nerRawLabel: 'B-PER',
});

function nerStatus(overrides: Partial<NerStatus> = {}): NerStatus {
  return {
    mode: 'transformers',
    state: 'ready',
    device: 'wasm',
    modelLabel: 'AI4Privacy/ai4privacy',
    ...overrides,
  };
}

function piiReply(spans: PiiSpan[] = [], timings?: { totalMs: number; nerMs?: number }) {
  // A real reply carries the status the run produced; tests that exercise a
  // reply without one build it inline.
  return { type: 'PII_RESULT', payload: { spans, timings, nerStatus: nerStatus() } };
}

function makeDeps(overrides: Partial<SelfTestDeps> = {}): {
  deps: SelfTestDeps;
  input: ReturnType<typeof writable<string>>;
  isRunning: ReturnType<typeof writable<boolean>>;
  selfTestResult: ReturnType<typeof writable<string>>;
} {
  const input = writable(INPUT);
  const isRunning = writable(false);
  const selfTestResult = writable('');
  const deps: SelfTestDeps = {
    testSample: input,
    isRunning,
    selfTestResult,
    beginDetection: jest.fn(),
    applySettings: jest.fn(),
    detectionConfig: jest.fn(() => ({ ner_provider: 'transformers', ner_model: 'ai4privacy' })),
    applyNerStatus: jest.fn(),
    describeNer: jest.fn(() => 'AI4Privacy: NER ready'),
    refreshStats: jest.fn(async () => undefined),
    ...overrides,
  };
  return { deps, input, isRunning, selfTestResult };
}

beforeEach(() => {
  jest.clearAllMocks();
  installChrome(piiReply([], { totalMs: 12 }));
});

describe('runSelfTest', () => {
  test('runs the sample through detection and renders the report', async () => {
    installChrome(piiReply([span('Jane Doe')], { totalMs: 12, nerMs: 4 }));
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    expect(deps.beginDetection).toHaveBeenCalledTimes(1);
    expect(deps.applySettings).toHaveBeenCalledWith(DEFAULT_SETTINGS);
    expect(deps.detectionConfig).toHaveBeenCalledTimes(1);
    expect(deps.applyNerStatus).toHaveBeenCalledTimes(1);
    // The reply carried the status, so the run is the only round trip.
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
    expect(get(deps.isRunning)).toBe(false);
    expect(deps.refreshStats).toHaveBeenCalledTimes(1);
    const report = get(selfTestResult);
    expect(report.startsWith('AI4Privacy: NER ready\n\n')).toBe(true);
    expect(report).toContain('Found 1 PII span(s) in 12ms (NER 4ms)');
    expect(report).toContain('"Jane Doe"');
    expect(report).toContain('Raw label: B-PER');
  });

  test('reports a background failure without rendering a report', async () => {
    installChrome({ ok: false, error: 'engine unavailable' });
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    expect(get(selfTestResult)).toBe('Error: engine unavailable');
    expect(deps.applyNerStatus).not.toHaveBeenCalled();
    expect(get(deps.isRunning)).toBe(false);
    expect(deps.refreshStats).toHaveBeenCalledTimes(1);
  });

  test('reports a canceled detection reply as an error', async () => {
    installChrome({ type: 'DETECTION_CANCELED' });
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    expect(get(selfTestResult)).toBe('Error: Detection canceled');
  });

  test('reports an errored PII_RESULT instead of reading it as no PII', async () => {
    installChrome({ type: 'PII_RESULT', error: 'pipeline crashed', payload: { spans: [] } });
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    expect(get(selfTestResult)).toBe('Error: pipeline crashed');
  });

  test('reports a thrown failure and still clears the running flag', async () => {
    installChrome(() => {
      throw new Error('boom');
    });
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    expect(get(selfTestResult)).toBe('Error: boom');
    expect(get(deps.isRunning)).toBe(false);
    expect(deps.refreshStats).toHaveBeenCalledTimes(1);
  });

  test('reports a degraded run instead of a clean no-PII scan', async () => {
    installChrome({
      type: 'PII_RESULT',
      payload: {
        spans: [],
        nerFailure: { state: 'unavailable', message: 'Missing transformer NER assets' },
      },
    });
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    const report = get(selfTestResult);
    expect(report).toContain('\u26A0 Local AI unavailable — pattern detection only');
    expect(report).toContain('Pattern detection found nothing.');
    expect(report).not.toContain('No obvious PII detected');
  });

  test('omits the NER line when the reply carries no runtime status', async () => {
    installChrome({ type: 'PII_RESULT', payload: { spans: [], timings: { totalMs: 12 } } });
    const { deps, selfTestResult } = makeDeps();

    await runSelfTest(deps);

    expect(deps.applyNerStatus).not.toHaveBeenCalled();
    expect(get(selfTestResult)).toBe(
      'No obvious PII detected in 12ms. Review before sending — detection can miss things.',
    );
    // No follow-up status read: the run is the only round trip either way.
    expect(chrome.runtime.sendMessage).toHaveBeenCalledTimes(1);
  });

  test('does nothing for blank input', async () => {
    const { deps, input } = makeDeps();
    input.set('   ');

    await runSelfTest(deps);

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(deps.beginDetection).not.toHaveBeenCalled();
  });

  test('does not start a second run while one is in flight', async () => {
    const { deps, isRunning } = makeDeps();
    isRunning.set(true);

    await runSelfTest(deps);

    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
    expect(get(isRunning)).toBe(true);
  });
});

describe('formatSelfTestReport', () => {
  test('renders a no-PII report with timing', () => {
    expect(formatSelfTestReport([], { totalMs: 12, nerMs: 4 }, '')).toBe(
      'No obvious PII detected in 12ms (NER 4ms). Review before sending — detection can miss things.',
    );
  });

  test('renders every span field the review UI relies on', () => {
    const report = formatSelfTestReport([span('Jane Doe', 3)], { totalMs: 12 }, '');

    expect(report).toContain('Found 1 PII span(s) in 12ms:');
    expect(report).toContain('  "Jane Doe"');
    expect(report).toContain('    Type: PERSON');
    expect(report).toContain('    Score: 98.7%');
    expect(report).toContain('    Position: 3-11');
    expect(report).toContain('    Source: regex');
    expect(report).toContain('    Raw label: B-PER');
  });

  test('prefixes the NER diagnostic line when present', () => {
    const report = formatSelfTestReport([], undefined, 'NER ready');

    expect(report.startsWith('NER ready\n\nNo obvious PII detected.')).toBe(true);
  });

  test('puts the degraded warning ahead of an empty result', () => {
    const report = formatSelfTestReport([], { totalMs: 12 }, '', {
      state: 'unavailable',
    });

    expect(report).toBe(
      '\u26A0 Local AI unavailable — pattern detection only\n\n' +
        'Pattern detection found nothing in 12ms. Review before sending — detection can miss things.',
    );
  });

  test('still names the failure when pattern detection found spans', () => {
    const report = formatSelfTestReport([span('Jane Doe', 3)], { totalMs: 12 }, '', {
      state: 'failed',
    });

    expect(report.startsWith('\u26A0 Local AI failed — pattern detection only\n\n')).toBe(true);
    expect(report).toContain('Found 1 PII span(s) in 12ms:');
  });
});

describe('defaultSelfTestInput', () => {
  test('is stable across calls and reads like a sentence', () => {
    const first = defaultSelfTestInput();

    expect(first).toBe(defaultSelfTestInput());
    expect(first).toMatch(/^Hi, I'm .+ \(.+@.+\)\. My card is .+\.$/);
  });
});
