/**
 * @jest-environment jsdom
 */

import type {
  ConfirmPasteDeps,
  ExplicitCancelDeps,
} from '../../../src/content/session/content-session-decisions';
import { CHIP_FADE_MS, NO_PII_INDICATOR_MS } from '../../../src/content/constants';
import type { CancelDecisionDialogResult } from '../../../src/content/ui/cancel-decision-dialog';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';

let confirmReviewSelection: (typeof import('../../../src/content/session/content-session-decisions'))['confirmReviewSelection'];
let resolveExplicitScanCancel: (typeof import('../../../src/content/session/content-session-decisions'))['resolveExplicitScanCancel'];

beforeAll(async () => {
  ({ confirmReviewSelection, resolveExplicitScanCancel } =
    await import('../../../src/content/session/content-session-decisions'));
});

const span = (text: string, start = 0, entityType: PiiSpan['entity_type'] = 'PERSON'): PiiSpan => ({
  start,
  end: start + text.length,
  entity_type: entityType,
  score: 0.99,
  text,
  source: 'regex',
});

function makeConfirmDeps(overrides: Partial<ConfirmPasteDeps> = {}): ConfirmPasteDeps {
  return {
    insertText: jest.fn(),
    showIndicator: jest.fn(),
    anonymizePaste: jest.fn(() => ({ text: '[VAULT]', replacements: ['[VAULT]'] })),
    anonymizeWithEntityMap: jest.fn(() => ({
      text: 'Hi [PERSON_1]!',
      replacements: ['[PERSON_1]'],
    })),
    noteEmittedReplacements: jest.fn(),
    refreshScopeSurface: jest.fn(),
    persistEmittedReplacements: jest.fn(async () => undefined),
    warn: jest.fn(),
    ...overrides,
  };
}

const vaultOn = {
  identityVaultEnabled: true,
  defaultReplacementMode: 'synthetic',
  debug: false,
} as const;

describe('confirmReviewSelection', () => {
  test('vault path anonymizes, pastes, records, and files the emitted tokens', () => {
    const deps = makeConfirmDeps();
    const spans = [span('Jane Doe'), span('ACME', 9, 'ORGANIZATION')];

    confirmReviewSelection('Jane Doe at ACME', spans, vaultOn, undefined, deps);

    expect(deps.anonymizePaste).toHaveBeenCalledWith('Jane Doe at ACME', spans, 'synthetic');
    expect(deps.insertText).toHaveBeenCalledWith('[VAULT]');
    expect(deps.noteEmittedReplacements).toHaveBeenCalledWith(['[VAULT]']);
    expect(deps.refreshScopeSurface).toHaveBeenCalledTimes(1);
    expect(deps.persistEmittedReplacements).toHaveBeenCalledTimes(1);
    expect(deps.showIndicator).toHaveBeenCalledWith('\u{1F512} 2 item(s) replaced', CHIP_FADE_MS);
    expect(deps.anonymizeWithEntityMap).not.toHaveBeenCalled();
  });

  test('vault-off path anonymizes through the session entity map and adopts the result', () => {
    const deps = makeConfirmDeps();

    confirmReviewSelection(
      'Hi Jane Doe!',
      [span('Jane Doe', 3)],
      { ...vaultOn, identityVaultEnabled: false },
      undefined,
      deps,
    );

    expect(deps.anonymizePaste).not.toHaveBeenCalled();
    expect(deps.anonymizeWithEntityMap).toHaveBeenCalledWith('Hi Jane Doe!', [span('Jane Doe', 3)]);
    expect(deps.insertText).toHaveBeenCalledWith('Hi [PERSON_1]!');
    expect(deps.noteEmittedReplacements).toHaveBeenCalledWith(['[PERSON_1]']);
    expect(deps.refreshScopeSurface).toHaveBeenCalledTimes(1);
    expect(deps.persistEmittedReplacements).toHaveBeenCalledTimes(1);
  });

  test('records the applied replacements, not tokens found inside the rendered text', () => {
    // A replacement can occur inside another one (a synthetic name inside a
    // synthetic email). The applied list is the only proof of what this pass
    // emitted; the rendered text is not.
    const deps = makeConfirmDeps({
      anonymizePaste: jest.fn(() => ({
        text: 'Email jane@example.com',
        replacements: ['jane@example.com'],
      })),
    });

    confirmReviewSelection('Email Jane Doe', [span('Jane Doe', 6)], vaultOn, undefined, deps);

    expect(deps.insertText).toHaveBeenCalledWith('Email jane@example.com');
    expect(deps.noteEmittedReplacements).toHaveBeenCalledWith(['jane@example.com']);
  });

  test('an empty approved selection pastes the original and persists nothing', () => {
    const deps = makeConfirmDeps();

    confirmReviewSelection('Jane Doe', [], vaultOn, undefined, deps);

    expect(deps.insertText).toHaveBeenCalledWith('Jane Doe');
    expect(deps.insertText).toHaveBeenCalledTimes(1);
    expect(deps.anonymizePaste).not.toHaveBeenCalled();
    expect(deps.noteEmittedReplacements).not.toHaveBeenCalled();
    expect(deps.persistEmittedReplacements).not.toHaveBeenCalled();
    expect(deps.showIndicator).not.toHaveBeenCalled();
  });

  test('a failed token filing is reported without undoing the paste', async () => {
    const filingError = new Error('storage quota exceeded');
    const deps = makeConfirmDeps({
      persistEmittedReplacements: jest.fn(async () => {
        throw filingError;
      }),
    });

    confirmReviewSelection('Jane Doe', [span('Jane Doe')], vaultOn, undefined, deps);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(deps.insertText).toHaveBeenCalledWith('[VAULT]');
    expect(deps.warn).toHaveBeenCalledWith('token filing failed', filingError);
  });

  test('debug mode logs the detection timing', () => {
    const log = jest.spyOn(console, 'debug').mockImplementation(() => undefined);
    try {
      const deps = makeConfirmDeps();

      confirmReviewSelection(
        'Jane Doe',
        [span('Jane Doe')],
        { ...vaultOn, debug: true },
        { totalMs: 42 },
        deps,
      );

      expect(log).toHaveBeenCalledWith('[PG:content] Detection: 42ms, anonymized 1 spans');
    } finally {
      log.mockRestore();
    }
  });
});

function dialogResult(
  overrides: Partial<CancelDecisionDialogResult> = {},
): CancelDecisionDialogResult {
  return { decision: 'drop', remember: false, dismissed: false, ...overrides };
}

function makeCancelDeps(overrides: Partial<ExplicitCancelDeps> = {}): ExplicitCancelDeps {
  return {
    showDecision: jest.fn(async () => dialogResult()),
    saveBehavior: jest.fn(async () => true),
    rememberBehavior: jest.fn(),
    showIndicator: jest.fn(),
    ...overrides,
  };
}

describe('resolveExplicitScanCancel', () => {
  test('a remembered paste-original behavior pastes without asking', async () => {
    const deps = makeCancelDeps();

    await expect(resolveExplicitScanCancel('paste-original', 'dark', deps)).resolves.toBe(
      'paste-original',
    );

    expect(deps.showDecision).not.toHaveBeenCalled();
    expect(deps.showIndicator).toHaveBeenCalledWith(
      '\u26A0 Pasted without checking',
      NO_PII_INDICATOR_MS,
    );
  });

  test('a remembered drop behavior drops without asking', async () => {
    const deps = makeCancelDeps();

    await expect(resolveExplicitScanCancel('drop', 'dark', deps)).resolves.toBe('drop');

    expect(deps.showDecision).not.toHaveBeenCalled();
    expect(deps.showIndicator).toHaveBeenCalledWith(
      'Detection canceled \u2014 nothing pasted',
      NO_PII_INDICATOR_MS,
    );
  });

  test('ask honors a remembered paste-original decision', async () => {
    const deps = makeCancelDeps({
      showDecision: jest.fn(async () =>
        dialogResult({ decision: 'paste-original', remember: true }),
      ),
    });

    await expect(resolveExplicitScanCancel('ask', 'light', deps)).resolves.toBe('paste-original');

    expect(deps.showDecision).toHaveBeenCalledWith('light');
    expect(deps.saveBehavior).toHaveBeenCalledWith('paste-original');
    expect(deps.rememberBehavior).toHaveBeenCalledWith('paste-original');
    expect(deps.showIndicator).toHaveBeenCalledWith(
      '\u26A0 Pasted without checking',
      NO_PII_INDICATOR_MS,
    );
  });

  test('ask persists a remembered drop decision', async () => {
    const deps = makeCancelDeps({
      showDecision: jest.fn(async () => dialogResult({ decision: 'drop', remember: true })),
    });

    await expect(resolveExplicitScanCancel('ask', 'dark', deps)).resolves.toBe('drop');

    expect(deps.saveBehavior).toHaveBeenCalledWith('drop');
    expect(deps.rememberBehavior).toHaveBeenCalledWith('drop');
    expect(deps.showIndicator).toHaveBeenCalledWith(
      'Detection canceled \u2014 nothing pasted',
      NO_PII_INDICATOR_MS,
    );
  });

  test('a failed save does not pretend the answer was remembered', async () => {
    const deps = makeCancelDeps({
      showDecision: jest.fn(async () => dialogResult({ decision: 'drop', remember: true })),
      saveBehavior: jest.fn(async () => false),
    });

    await expect(resolveExplicitScanCancel('ask', 'dark', deps)).resolves.toBe('drop');

    expect(deps.saveBehavior).toHaveBeenCalledWith('drop');
    expect(deps.rememberBehavior).not.toHaveBeenCalled();
  });

  test('ask without the remember checkbox does not persist an answer', async () => {
    const deps = makeCancelDeps({
      showDecision: jest.fn(async () => dialogResult({ decision: 'drop', remember: false })),
    });

    await expect(resolveExplicitScanCancel('ask', 'dark', deps)).resolves.toBe('drop');

    expect(deps.saveBehavior).not.toHaveBeenCalled();
    expect(deps.rememberBehavior).not.toHaveBeenCalled();
  });

  test('dismissing the dialog never remembers its drop default', async () => {
    const deps = makeCancelDeps({
      showDecision: jest.fn(async () =>
        dialogResult({ decision: 'drop', remember: true, dismissed: true }),
      ),
    });

    await expect(resolveExplicitScanCancel('ask', 'dark', deps)).resolves.toBe('drop');

    expect(deps.saveBehavior).not.toHaveBeenCalled();
    expect(deps.rememberBehavior).not.toHaveBeenCalled();
  });
});
