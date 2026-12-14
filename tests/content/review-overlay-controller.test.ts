import { createReviewOverlayController } from '../../src/content/review-overlay-controller';
import { cellKey } from '../../src/ui/overlay/overlay-table';
import type { CellScanResult, PiiSpan, Settings } from '../../src/shared/message-types';
import type { ParsedTable } from '../../src/content/structured/table-parser';

type ApprovedCell = { row: number; col: number; entityType: string; text: string };

type OverlayCallbacks = {
  onConfirm: (spans: PiiSpan[], cells?: ApprovedCell[]) => void;
  onPasteOriginal: () => void;
  onCancel: () => void;
};

const overlayCalls: OverlayCallbacks[] = [];
const showOverlay = jest.fn();

jest.mock('../../src/ui/overlay/overlay', () => ({
  ReviewOverlay: jest.fn((_text, _spans, callbacks: OverlayCallbacks) => {
    overlayCalls.push(callbacks);
    return { show: showOverlay };
  }),
}));
jest.mock('../../src/content/review-spans', () => ({
  prepareReviewSpans: (_text: string, spans: PiiSpan[]) => spans,
}));
jest.mock('../../src/content/page-indicator', () => ({ showIndicator: jest.fn() }));
jest.mock('../../src/content/preview-resolver', () => ({
  makePreviewResolverFactory: jest.fn(() => () => ({ matches: [], resolve: () => [] })),
}));
jest.mock('../../src/shared/anonymizer', () => ({
  anonymize: jest.fn(),
  anonymizeWithVault: jest.fn(),
}));
jest.mock('../../src/shared/storage', () => ({
  logFeedback: jest.fn(),
  saveSettings: jest.fn(),
}));
jest.mock('../../src/shared/identity-vault', () => ({
  saveIdentityVault: jest.fn(() => Promise.resolve()),
  VaultLockedError: class VaultLockedError extends Error {},
}));
jest.mock('../../src/shared/feedback', () => ({
  computeAdaptiveThresholds: jest.fn(() => Promise.resolve({})),
}));
jest.mock('../../src/content/runtime-messaging', () => ({
  sendRuntimeMessageBestEffort: jest.fn(),
}));

const { anonymize, anonymizeWithVault } = jest.requireMock('../../src/shared/anonymizer');
const { saveIdentityVault } = jest.requireMock('../../src/shared/identity-vault');

function makeEntityMap(): {
  add: (span: PiiSpan) => string;
  entries: () => Array<[string, string]>;
} {
  const added = new Map<string, string>();
  const counters = new Map<string, number>();
  return {
    add: (span: PiiSpan) => {
      const existing = added.get(span.text);
      if (existing) return existing;
      const index = (counters.get(span.entity_type) ?? 0) + 1;
      counters.set(span.entity_type, index);
      const placeholder = `[${span.entity_type}_${index}]`;
      added.set(span.text, placeholder);
      return placeholder;
    },
    entries: () => [
      ['[NAME_1]', 'John'],
      ...Array.from(added.entries()).map(([text, placeholder]) => [placeholder, text] as [string, string]),
    ],
  };
}

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    identityVaultEnabled: false,
    defaultReplacementMode: 'placeholder',
    debug: false,
    theme: 'dark',
    minConfidence: 0.5,
    allowlist: [],
    blocklist: [],
    ...overrides,
  } as unknown as Settings;
}

function makeController(
  settings: Settings,
): {
  controller: ReturnType<typeof createReviewOverlayController>;
  placeholders: Set<string>;
  emitted: jest.Mock;
  pastedAnonymized: jest.Mock;
  pastedOriginal: jest.Mock;
} {
  const placeholders = new Set<string>();
  const emitted = jest.fn();
  const pastedAnonymized = jest.fn();
  const pastedOriginal = jest.fn(async () => true);
  let entityMap = makeEntityMap();
  return {
    controller: createReviewOverlayController({
      getSettings: () => settings,
      setSettings: jest.fn(),
      getAdaptiveThresholds: () => ({}),
      setAdaptiveThresholds: jest.fn(),
      getEntityMap: () => entityMap as never,
      setEntityMap: (map) => { entityMap = map as never; },
      getIdentityVault: () => ({ records: [] } as never),
      setIdentityVault: jest.fn(),
      getIdentityVaultLocked: () => false,
      setIdentityVaultLocked: jest.fn(),
      getSessionPlaceholders: () => placeholders,
      pasteOriginal: pastedOriginal,
      pasteOriginalDirect: pastedOriginal,
      pasteAnonymized: pastedAnonymized,
      onTokensEmitted: emitted,
      onCancel: jest.fn(async () => 'paste-original'),
    }),
    placeholders,
    emitted,
    pastedAnonymized,
    pastedOriginal,
  };
}

const span: PiiSpan = { start: 0, end: 4, entity_type: 'PERSON', text: 'John', score: 0.9 } as PiiSpan;

const TSV_TABLE: ParsedTable = {
  kind: 'table',
  rows: 2,
  cols: 2,
  totalChars: 20,
  status: 'complete',
  merges: [],
  cells: [
    { row: 0, col: 0, text: 'alpha', status: 'complete' },
    { row: 0, col: 1, text: 'beta', status: 'complete' },
    { row: 1, col: 0, text: 'gamma', status: 'complete' },
    { row: 1, col: 1, text: 'delta', status: 'complete' },
  ],
};

describe('createReviewOverlayController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    overlayCalls.length = 0;
  });

  it('anonymizes, pastes, records emitted placeholders without the vault', () => {
    const settings = makeSettings();
    anonymize.mockReturnValue({ text: 'Hi [NAME_1]', entityMap: makeEntityMap() });
    const { controller, placeholders, emitted, pastedAnonymized } = makeController(settings);

    controller.show('Hi John', [span]);
    overlayCalls[0].onConfirm([span]);

    expect(anonymize).toHaveBeenCalledWith('Hi John', [span], expect.anything());
    expect(pastedAnonymized).toHaveBeenCalledWith('Hi [NAME_1]');
    expect(placeholders.has('[NAME_1]')).toBe(true);
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(showOverlay).toHaveBeenCalled();
  });

  it('uses and persists the vault when cross-session memory is on', () => {
    const settings = makeSettings({ identityVaultEnabled: true });
    const vaultData = { records: [{ placeholder: '[NAME_1]' }] };
    anonymizeWithVault.mockReturnValue({
      text: 'Hi [NAME_1]',
      entityMap: makeEntityMap(),
      vaultData,
    });
    const { controller, pastedAnonymized } = makeController(settings);

    controller.show('Hi John', [span]);
    overlayCalls[0].onConfirm([span]);

    expect(anonymizeWithVault).toHaveBeenCalled();
    expect(saveIdentityVault).toHaveBeenCalledWith(vaultData);
    expect(pastedAnonymized).toHaveBeenCalledWith('Hi [NAME_1]');
  });

  it('pastes the original when filtering leaves no spans', () => {
    const { controller, pastedOriginal } = makeController(makeSettings());

    controller.show('Hi John', []);

    expect(pastedOriginal).toHaveBeenCalledWith('Hi John', 'review-empty-confirm');
    expect(showOverlay).not.toHaveBeenCalled();
  });

  it('pastes the original directly after the cancel path already enforced policy', async () => {
    const { controller, pastedOriginal } = makeController(makeSettings());

    controller.show('Hi John', [span]);
    overlayCalls[0].onCancel();
    await Promise.resolve();
    await Promise.resolve();

    expect(pastedOriginal).toHaveBeenCalledWith('Hi John');
  });

  it('wires the cell scan into the table review and pastes redacted TSV on cell confirm', () => {
    const table: ParsedTable = {
      kind: 'table',
      rows: 2,
      cols: 2,
      totalChars: 34,
      status: 'complete',
      merges: [],
      cells: [
        { row: 0, col: 0, text: 'Ada Lovelace', status: 'complete' },
        { row: 0, col: 1, text: 'ada@example.test', status: 'complete' },
        { row: 1, col: 0, text: 'Berlin', status: 'complete' },
        { row: 1, col: 1, text: 'Q3', status: 'complete' },
      ],
    };
    const cells: CellScanResult[] = [
      {
        index: 0,
        status: 'complete',
        spans: [{ start: 0, end: 3, entity_type: 'PERSON', score: 0.9, text: 'Ada', source: 'regex' }],
      },
      {
        index: 1,
        status: 'complete',
        spans: [
          {
            start: 0,
            end: 16,
            entity_type: 'EMAIL',
            score: 0.9,
            text: 'ada@example.test',
            source: 'regex',
          },
        ],
      },
      { index: 2, status: 'complete', spans: [] },
      { index: 3, status: 'complete', spans: [] },
    ];
    const { controller, pastedAnonymized } = makeController(makeSettings());

    controller.showTable(table, cells, true);

    const ReviewOverlayMock = jest.requireMock('../../src/ui/overlay/overlay').ReviewOverlay;
    expect(ReviewOverlayMock.mock.calls[0][8]).toEqual({
      table,
      cellSpanIndices: { [cellKey(0, 0)]: [0], [cellKey(0, 1)]: [1] },
    });

    overlayCalls[0].onConfirm([], [
      { row: 0, col: 0, entityType: 'PERSON', text: 'Ada Lovelace' },
      { row: 0, col: 1, entityType: 'EMAIL', text: 'ada@example.test' },
    ]);

    expect(pastedAnonymized).toHaveBeenCalledWith('[PERSON_1]\t[EMAIL_1]\nBerlin\tQ3');
  });

  it('pastes the clean table as TSV without an overlay', () => {
    const clean: CellScanResult[] = TSV_TABLE.cells.map((cell) => ({
      index: cell.row * TSV_TABLE.cols + cell.col,
      status: 'complete',
      spans: [],
    }));
    const { controller, pastedOriginal } = makeController(makeSettings());

    controller.showTable(TSV_TABLE, clean, true);

    expect(showOverlay).not.toHaveBeenCalled();
    expect(pastedOriginal).toHaveBeenCalledWith(
      'alpha\tbeta\ngamma\tdelta',
      'review-empty-confirm',
    );
  });

  it('never presents an incompletely scanned table as clean', () => {
    const partial: CellScanResult[] = TSV_TABLE.cells.map((cell) => ({
      index: cell.row * TSV_TABLE.cols + cell.col,
      status: 'skipped',
      spans: [],
    }));
    const { controller, pastedOriginal } = makeController(makeSettings());

    controller.showTable(TSV_TABLE, partial, false);

    expect(pastedOriginal).not.toHaveBeenCalled();
    expect(showOverlay).toHaveBeenCalled();

    overlayCalls[0].onConfirm([]);
    expect(pastedOriginal).toHaveBeenCalledWith(
      'alpha\tbeta\ngamma\tdelta',
      'review-empty-confirm',
    );
  });

  it('pastes the original table as TSV after the cancel path allowed it', async () => {
    const partial: CellScanResult[] = TSV_TABLE.cells.map((cell) => ({
      index: cell.row * TSV_TABLE.cols + cell.col,
      status: 'skipped',
      spans: [],
    }));
    const { controller, pastedOriginal } = makeController(makeSettings());

    controller.showTable(TSV_TABLE, partial, false);
    overlayCalls[0].onCancel();
    await Promise.resolve();
    await Promise.resolve();

    expect(pastedOriginal).toHaveBeenCalledWith('alpha\tbeta\ngamma\tdelta');
  });
});
