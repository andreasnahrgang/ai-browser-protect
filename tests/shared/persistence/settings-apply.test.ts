import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import { DEFAULT_NER_MODEL } from '../../../src/shared/protocol/ner-catalog';
import type { Settings } from '../../../src/shared/protocol/settings-types';
import type { TaggedLogger } from '../../../src/shared/logging';

const mockSaveSettingsAndReload = jest.fn();

jest.mock('../../../src/shared/persistence/storage', () => ({
  saveSettingsAndReload: (...args: unknown[]) => mockSaveSettingsAndReload(...args),
}));

let PageSettingsWriter: (typeof import('../../../src/shared/persistence/settings-apply'))['PageSettingsWriter'];

beforeAll(async () => {
  ({ PageSettingsWriter } = await import('../../../src/shared/persistence/settings-apply'));
});

function makeLogger(): TaggedLogger {
  return { debug: jest.fn(), log: jest.fn(), warn: jest.fn(), error: jest.fn() };
}

function makeWriter(overrides: { afterSave?: () => Promise<void> } = {}): {
  writer: InstanceType<typeof PageSettingsWriter>;
  logger: TaggedLogger;
  apply: jest.Mock;
  setSaveError: jest.Mock;
  afterSave: jest.Mock;
} {
  const logger = makeLogger();
  const apply = jest.fn();
  const setSaveError = jest.fn();
  const afterSave = jest.fn(async () => undefined);
  const writer = new PageSettingsWriter({
    logger,
    apply,
    setSaveError,
    afterSave: overrides.afterSave ?? afterSave,
  });
  return { writer, logger, apply, setSaveError, afterSave };
}

const stored: Settings = { ...DEFAULT_SETTINGS, debug: true };

beforeEach(() => {
  mockSaveSettingsAndReload.mockReset();
});

describe('PageSettingsWriter.save', () => {
  test('applies the stored record the save read back', async () => {
    mockSaveSettingsAndReload.mockResolvedValue({ ok: true, value: stored });
    const { writer, apply } = makeWriter();

    await expect(writer.save({ debug: true })).resolves.toEqual({ ok: true, value: stored });

    expect(mockSaveSettingsAndReload).toHaveBeenCalledWith({ debug: true });
    expect(apply).toHaveBeenCalledWith(stored);
  });

  test('returns a failed save without applying it', async () => {
    mockSaveSettingsAndReload.mockResolvedValue({ ok: false, error: 'quota exceeded' });
    const { writer, logger, apply } = makeWriter();

    await expect(writer.save({ debug: true })).resolves.toEqual({
      ok: false,
      error: 'quota exceeded',
    });

    expect(apply).not.toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalledWith('settings save failed:', 'quota exceeded');
  });
});

describe('PageSettingsWriter.commit', () => {
  test('clears the banner and runs the post-save hook', async () => {
    mockSaveSettingsAndReload.mockResolvedValue({ ok: true, value: stored });
    const { writer, setSaveError, afterSave } = makeWriter();

    await expect(writer.commit({ debug: true })).resolves.toEqual({ ok: true, value: undefined });

    expect(setSaveError).toHaveBeenCalledWith(null);
    expect(afterSave).toHaveBeenCalledTimes(1);
  });

  test('publishes the failure and skips the post-save hook', async () => {
    mockSaveSettingsAndReload.mockResolvedValue({ ok: false, error: 'quota exceeded' });
    const { writer, setSaveError, afterSave } = makeWriter();

    await expect(writer.commit({ debug: true })).resolves.toEqual({
      ok: false,
      error: 'quota exceeded',
    });

    expect(setSaveError).toHaveBeenCalledWith('quota exceeded');
    expect(afterSave).not.toHaveBeenCalled();
  });
});

describe('PageSettingsWriter.commitNerModelChoice', () => {
  test('saves the parsed model patch before reloading the runtime', async () => {
    mockSaveSettingsAndReload.mockResolvedValue({ ok: true, value: stored });
    const { writer } = makeWriter();
    const reloadModel = jest.fn(async () => undefined);

    await expect(writer.commitNerModelChoice('unknown-model', reloadModel)).resolves.toEqual({
      ok: true,
      value: undefined,
    });

    expect(mockSaveSettingsAndReload).toHaveBeenCalledWith({ nerModel: DEFAULT_NER_MODEL });
    expect(reloadModel).toHaveBeenCalledTimes(1);
  });

  test('does not reload a model whose selection failed to persist', async () => {
    mockSaveSettingsAndReload.mockResolvedValue({ ok: false, error: 'quota exceeded' });
    const { writer } = makeWriter();
    const reloadModel = jest.fn(async () => undefined);

    await expect(writer.commitNerModelChoice('unknown-model', reloadModel)).resolves.toEqual({
      ok: false,
      error: 'quota exceeded',
    });

    expect(reloadModel).not.toHaveBeenCalled();
  });
});
