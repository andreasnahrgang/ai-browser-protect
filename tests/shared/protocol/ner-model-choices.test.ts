import {
  ACTIVE_NER_MODELS,
  DEFAULT_NER_MODEL,
  NER_MODELS,
  isCatalogNerModelKey,
  isNerWebGpuDtype,
  nerModelChoices,
  nerModelChoiceValue,
  nerModelShortLabel,
  parseNerModelChoice,
  runtimeNerModelKey,
  type ActiveNerModelDefinition,
} from '../../../src/shared/protocol/ner-catalog';
import type { CatalogNerModelKey } from '../../../src/shared/protocol/settings-types';

describe('merged model + precision picker choices', () => {
  test('lists the active q4f16-only model once under its plain label', () => {
    const bardsai = ACTIVE_NER_MODELS[0];
    const choices = nerModelChoices([bardsai]);

    expect(choices).toEqual([
      { value: 'bardsai', key: 'bardsai', dtype: null, label: bardsai.label },
    ]);
  });

  test('lists a model without dtype options once under its plain label', () => {
    const noPrecision: ActiveNerModelDefinition = {
      key: 'bardsai',
      label: 'No-precision model',
      shortLabel: 'No-precision',
      modelId: 'test/no-precision',
      assetBasePath: 'models/ner/no-precision',
      requiredAssets: [],
    };

    expect(nerModelChoices([noPrecision])).toEqual([
      { value: 'bardsai', key: 'bardsai', dtype: null, label: 'No-precision model' },
    ]);
  });

  test('defaults to the active model list shared by popup and options page', () => {
    const keys = new Set(nerModelChoices().map((choice) => choice.key));

    expect([...keys]).toEqual(ACTIVE_NER_MODELS.map((model) => model.key));
  });

  test('derives the select value from persisted model and dtype settings', () => {
    expect(nerModelChoiceValue('bardsai', 'q4f16')).toBe('bardsai');
    expect(nerModelChoiceValue('bardsai', undefined)).toBe('bardsai');
  });

  test('round-trips every choice value back to a persisted model', () => {
    for (const choice of nerModelChoices(ACTIVE_NER_MODELS)) {
      const parsed = parseNerModelChoice(choice.value);
      expect(parsed.nerModel).toBe(runtimeNerModelKey(choice.key));
      expect(parsed.nerWebGpuDtype).toBe(choice.dtype ?? undefined);
    }
  });

  test('ignores an unknown dtype suffix instead of persisting it', () => {
    expect(parseNerModelChoice('bardsai@q8')).toEqual({ nerModel: 'bardsai' });
  });

  test('resolves a select value the catalog does not define to the default model', () => {
    expect(parseNerModelChoice('anything')).toEqual({ nerModel: DEFAULT_NER_MODEL });
    expect(parseNerModelChoice('')).toEqual({ nerModel: DEFAULT_NER_MODEL });
    expect(parseNerModelChoice('anything@q4f16')).toEqual({ nerModel: DEFAULT_NER_MODEL });
  });

  test('keeps a dtype only for the active model that offers it', () => {
    expect(parseNerModelChoice(`${DEFAULT_NER_MODEL}@q4f16`)).toEqual({
      nerModel: DEFAULT_NER_MODEL,
      nerWebGpuDtype: 'q4f16',
    });
    expect(parseNerModelChoice('ai4privacy@q4f16')).toEqual({ nerModel: DEFAULT_NER_MODEL });
  });

  test('the runtime guards reject values outside the catalog and dtype list', () => {
    expect(isCatalogNerModelKey(DEFAULT_NER_MODEL)).toBe(true);
    expect(isCatalogNerModelKey('anything')).toBe(false);
    expect(isCatalogNerModelKey(7)).toBe(false);
    expect(isNerWebGpuDtype('q4f16')).toBe(true);
    expect(isNerWebGpuDtype('fp16')).toBe(false);
    expect(isNerWebGpuDtype(undefined)).toBe(false);
    expect(NER_MODELS.map((model) => model.key)).toContain(DEFAULT_NER_MODEL);
  });
});

describe('nerModelShortLabel', () => {
  test('every catalog model declares its own compact name', () => {
    for (const model of NER_MODELS) {
      expect(nerModelShortLabel(model.key, model.label)).toBe(model.shortLabel);
      expect(model.shortLabel.length).toBeLessThan(model.label.length);
    }
  });

  test('a key the catalog does not define keeps the label the runtime reported', () => {
    // A reply that skipped `isNerStatus` can name a key the catalog has dropped.
    const retired = 'retired-model' as unknown as CatalogNerModelKey;

    expect(nerModelShortLabel(retired, 'Some Other Model')).toBe('Some Other Model');
    expect(nerModelShortLabel(undefined, 'Some Other Model')).toBe('Some Other Model');
  });
});
