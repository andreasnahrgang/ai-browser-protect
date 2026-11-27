import { createReviewOverlayController } from '../../src/content/review-overlay-controller';
import type { PiiSpan, Settings } from '../../src/shared/message-types';

type OverlayCallbacks = {
  onConfirm: (spans: PiiSpan[]) => void;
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

function makeEntityMap(): { entries: () => Array<[string, string]> } {
  return { entries: () => [['[NAME_1]', 'John']] };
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
});
