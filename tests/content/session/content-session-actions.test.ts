/**
 * @jest-environment jsdom
 */

import type { AdaptiveThresholdAdjustments } from '../../../src/shared/detection/feedback';
import type {
  AllowlistActionDeps,
  FeedbackActionDeps,
} from '../../../src/content/session/content-session-actions';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import type { FeedbackEntry, Settings } from '../../../src/shared/protocol/settings-types';

let addTextToAllowlist: (typeof import('../../../src/content/session/content-session-actions'))['addTextToAllowlist'];
let recordReviewFeedback: (typeof import('../../../src/content/session/content-session-actions'))['recordReviewFeedback'];

beforeAll(async () => {
  ({ addTextToAllowlist, recordReviewFeedback } =
    await import('../../../src/content/session/content-session-actions'));
});

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function makeAllowlistDeps(
  initial: Settings,
  overrides: Partial<AllowlistActionDeps> = {},
): { deps: AllowlistActionDeps; current: () => Settings } {
  let settings = initial;
  const deps: AllowlistActionDeps = {
    getSettings: () => settings,
    applySettings: jest.fn((next: Settings) => {
      settings = next;
    }),
    persistAllowlist: jest.fn(async () => ({ ok: true as const, value: undefined })),
    showIndicator: jest.fn(),
    ...overrides,
  };
  return { deps, current: () => settings };
}

const flushAsync = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('addTextToAllowlist', () => {
  test('adds the trimmed value optimistically, then persists it', async () => {
    const { deps, current } = makeAllowlistDeps(makeSettings());

    addTextToAllowlist('  Project Falcon  ', deps);
    await flushAsync();

    expect(deps.persistAllowlist).toHaveBeenCalledTimes(1);
    const [persisted] = (deps.persistAllowlist as jest.Mock).mock.calls[0] as [
      Settings['allowlist'],
    ];
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.pattern).toBe('Project Falcon');
    expect(persisted[0]?.source).toBe('detection');
    // The optimistic apply sticks when the save succeeds.
    expect(current().allowlist).toHaveLength(1);
    expect(deps.showIndicator).not.toHaveBeenCalled();
  });

  test('refuses a value already on the blocklist without touching settings', () => {
    const { deps } = makeAllowlistDeps(
      makeSettings({
        blocklist: [
          {
            pattern: 'acme',
            scope: 'any',
            addedAt: 1,
            source: 'manual',
          },
        ],
      }),
    );

    addTextToAllowlist('ACME', deps);

    expect(deps.applySettings).not.toHaveBeenCalled();
    expect(deps.persistAllowlist).not.toHaveBeenCalled();
    expect(deps.showIndicator).toHaveBeenCalledWith(
      expect.stringContaining('is already on the blocklist'),
      3000,
    );
  });

  test('ignores an empty value', () => {
    const { deps } = makeAllowlistDeps(makeSettings());

    addTextToAllowlist('   ', deps);

    expect(deps.applySettings).not.toHaveBeenCalled();
    expect(deps.persistAllowlist).not.toHaveBeenCalled();
    expect(deps.showIndicator).not.toHaveBeenCalled();
  });

  test('rolls the allowlist back and reports when the save fails', async () => {
    const { deps, current } = makeAllowlistDeps(makeSettings(), {
      persistAllowlist: jest.fn(async () => ({ ok: false as const, error: 'storage unavailable' })),
    });

    addTextToAllowlist('Project Falcon', deps);
    await flushAsync();

    expect(current().allowlist).toEqual([]);
    expect(deps.showIndicator).toHaveBeenCalledWith(
      '\u26A0 Could not save allowlist entry: storage unavailable',
      3000,
    );
  });

  test('rolls back only the allowlist, keeping concurrent settings changes', async () => {
    const { deps, current } = makeAllowlistDeps(makeSettings(), {
      persistAllowlist: jest.fn(async () => ({ ok: false as const, error: 'storage unavailable' })),
    });

    addTextToAllowlist('Project Falcon', deps);
    // A storage event lands while the save is in flight.
    deps.applySettings({ ...deps.getSettings(), globalSensitivityPosition: 0.42 });
    await flushAsync();

    expect(current().allowlist).toEqual([]);
    expect(current().globalSensitivityPosition).toBe(0.42);
  });

  test('rolls the allowlist back when the save rejects', async () => {
    const { deps, current } = makeAllowlistDeps(makeSettings(), {
      persistAllowlist: jest.fn(async () => {
        throw new Error('storage unavailable');
      }),
    });
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    addTextToAllowlist('Project Falcon', deps);
    await flushAsync();

    expect(current().allowlist).toEqual([]);
    expect(deps.showIndicator).toHaveBeenCalledWith(
      '\u26A0 Could not save allowlist entry: storage unavailable',
      3000,
    );
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('allowlist persistence failed'),
      expect.any(Error),
    );
    error.mockRestore();
  });
});

function makeFeedbackDeps(
  settings: Settings,
  overrides: Partial<FeedbackActionDeps> = {},
): { deps: FeedbackActionDeps; adjustments: () => AdaptiveThresholdAdjustments | undefined } {
  let adjustments: AdaptiveThresholdAdjustments | undefined;
  const deps: FeedbackActionDeps = {
    getSettings: () => settings,
    logFeedback: jest.fn(async () => undefined),
    computeAdaptiveThresholdAdjustments: jest.fn(async () => ({ PERSON: 0.2 })),
    setAdaptiveAdjustments: jest.fn((next: AdaptiveThresholdAdjustments) => {
      adjustments = next;
    }),
    ...overrides,
  };
  return { deps, adjustments: () => adjustments };
}

const feedbackEntry: FeedbackEntry = {
  text: 'Jane Doe',
  detectedType: 'PERSON',
  correctedType: 'PERSON',
  context: '',
  timestamp: 1,
};

describe('recordReviewFeedback', () => {
  test('files the feedback and installs recomputed adjustments', async () => {
    const settings = makeSettings();
    const { deps, adjustments } = makeFeedbackDeps(settings);

    recordReviewFeedback(feedbackEntry, deps);
    await flushAsync();

    expect(deps.logFeedback).toHaveBeenCalledWith(feedbackEntry);
    expect(deps.computeAdaptiveThresholdAdjustments).toHaveBeenCalledWith();
    expect(adjustments()).toEqual({ PERSON: 0.2 });
  });

  test('recomputes only after the feedback log write settles', async () => {
    let resolveLog: () => void = () => undefined;
    const { deps, adjustments } = makeFeedbackDeps(makeSettings(), {
      logFeedback: jest.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveLog = resolve;
          }),
      ),
    });

    recordReviewFeedback(feedbackEntry, deps);
    await flushAsync();

    expect(deps.computeAdaptiveThresholdAdjustments).not.toHaveBeenCalled();
    expect(adjustments()).toBeUndefined();

    resolveLog();
    await flushAsync();

    expect(deps.computeAdaptiveThresholdAdjustments).toHaveBeenCalledTimes(1);
    expect(adjustments()).toEqual({ PERSON: 0.2 });
  });

  test('still recomputes adjustments when logging fails', async () => {
    const { deps, adjustments } = makeFeedbackDeps(makeSettings(), {
      logFeedback: jest.fn(async () => {
        throw new Error('storage unavailable');
      }),
    });

    recordReviewFeedback(feedbackEntry, deps);
    await flushAsync();

    expect(adjustments()).toEqual({ PERSON: 0.2 });
  });
});
