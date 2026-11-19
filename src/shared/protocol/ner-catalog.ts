/**
 * Privacy Guardrail — NER model catalog
 *
 * The bundled ONNX model definitions, their runtime loading rules, and the
 * model/precision picker shared by the popup and options page. Settings
 * defaults live in `constants.ts`; this module holds only model concerns so
 * the catalog can be imported without pulling in the whole settings surface.
 */

import {
  CATALOG_NER_MODEL_KEYS,
  NER_MODEL_KEYS,
  NER_WEBGPU_DTYPES,
  type CatalogNerModelKey,
  type NerModelKey,
  type NerWebGpuDtype,
  type Settings,
} from './settings-types';
import { isRecord } from './primitive-guards';

import nerModelCatalog from '../ner-model-catalog.json';

export type NerDtype = 'q8' | 'fp16' | 'q4f16';

/** WebGPU precision used when the user expressed no preference. */
export const DEFAULT_NER_WEBGPU_DTYPE: NerWebGpuDtype = 'q4f16';

/**
 * External-data companion file for an ONNX artifact whose weights live outside
 * the protobuf. `path` must match the `location` recorded inside the .onnx
 * graph; `data` is the asset path relative to the model directory, fetched at
 * session creation and handed to ONNX Runtime.
 */
export interface NerExternalDataAsset {
  path: string;
  data: string;
}

/** Maps a dtype to the Transformers.js model file suffix it loads. */
export const NER_DTYPE_FILE_SUFFIX: Readonly<Record<NerDtype, string>> = {
  q8: '_quantized',
  fp16: '_fp16',
  q4f16: '_q4f16',
};

/** A curated ONNX artifact for one WebGPU dtype choice. */
export interface NerWebGpuArtifact {
  requiredAssets: readonly string[];
  /** External weight files accompanying the artifact, if any. */
  externalData?: readonly NerExternalDataAsset[];
}

export interface NerModelDefinition {
  key: CatalogNerModelKey;
  label: string;
  /** The provider name alone, for the compact places the full label will not fit. */
  shortLabel: string;
  modelId: string;
  assetBasePath: string;
  requiredAssets: readonly string[];
  /** ONNX dtype used for the browser CPU/WASM path. Defaults to q8 for older models. */
  wasmDtype?: NerDtype;
  /** Default WebGPU dtype when the user expressed no preference. */
  webGpuDtype?: NerDtype;
  /** Curated non-q8 artifacts, keyed by dtype. */
  webGpuArtifacts?: Partial<Readonly<Record<NerDtype, NerWebGpuArtifact>>>;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isNerDtype(value: unknown): value is NerDtype {
  return typeof value === 'string' && Object.hasOwn(NER_DTYPE_FILE_SUFFIX, value);
}

function isNerWebGpuArtifact(value: unknown): boolean {
  if (!isRecord(value) || !isStringArray(value.requiredAssets)) return false;
  if (value.externalData === undefined) return true;
  return (
    Array.isArray(value.externalData) &&
    value.externalData.every(
      (asset) =>
        isRecord(asset) && typeof asset.path === 'string' && typeof asset.data === 'string',
    )
  );
}

const REQUIRED_MODEL_STRING_FIELDS = [
  'key',
  'label',
  'shortLabel',
  'modelId',
  'assetBasePath',
] as const;

/**
 * Membership test against the keys the catalog may define. Using the catalog
 * itself here would be circular: this runs while the catalog is being built,
 * and it must reject a key the shipped label maps cannot handle.
 */
function isListedCatalogNerModelKey(value: unknown): value is CatalogNerModelKey {
  return typeof value === 'string' && (CATALOG_NER_MODEL_KEYS as readonly string[]).includes(value);
}

function hasRequiredModelFields(value: Record<string, unknown>): boolean {
  return (
    REQUIRED_MODEL_STRING_FIELDS.every((field) => typeof value[field] === 'string') &&
    isListedCatalogNerModelKey(value.key) &&
    isStringArray(value.requiredAssets)
  );
}

function hasValidWebGpuArtifacts(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return Object.entries(value).every(
    ([dtype, artifact]) => isNerDtype(dtype) && isNerWebGpuArtifact(artifact),
  );
}

/**
 * Structural check for one catalog entry. The JSON import types its literals
 * but cannot prove the shape at runtime; this ties the bundled asset to
 * {@link NerModelDefinition} before the rest of the extension trusts it.
 */
function isNerModelDefinition(value: unknown): value is NerModelDefinition {
  if (!isRecord(value)) return false;
  if (!hasRequiredModelFields(value)) return false;
  if (value.wasmDtype !== undefined && !isNerDtype(value.wasmDtype)) return false;
  if (value.webGpuDtype !== undefined && !isNerDtype(value.webGpuDtype)) return false;
  if (value.webGpuArtifacts !== undefined && !hasValidWebGpuArtifacts(value.webGpuArtifacts)) {
    return false;
  }
  return true;
}

function readNerModels(): readonly NerModelDefinition[] {
  if (nerModelCatalog.models.length === 0) {
    throw new Error('ner-model-catalog.json must define at least one NER model.');
  }

  const models: NerModelDefinition[] = [];
  nerModelCatalog.models.forEach((model, index) => {
    if (!isNerModelDefinition(model)) {
      throw new Error(`ner-model-catalog.json has a malformed model definition at index ${index}.`);
    }
    models.push(model);
  });

  if (new Set(models.map((model) => model.key)).size !== models.length) {
    throw new Error('ner-model-catalog.json repeats a model key.');
  }
  return models;
}

/**
 * The NER model catalog itself lives in `ner-model-catalog.json` — the one
 * file the runtime, `scripts/release/extension-packaging.js`, and release
 * tooling all read. This export adds the static typing; `_comment` metadata
 * keys are structural noise from the JSON and do not surface here.
 */
export const NER_MODELS: readonly NerModelDefinition[] = readNerModels();

/** True when `value` names a model the bundled catalog defines. */
export function isCatalogNerModelKey(value: unknown): value is CatalogNerModelKey {
  return typeof value === 'string' && NER_MODELS.some((model) => model.key === value);
}

/** True when `value` is a model the picker and runtime can actually select. */
export function isActiveNerModelKey(value: unknown): value is NerModelKey {
  return typeof value === 'string' && (NER_MODEL_KEYS as readonly string[]).includes(value);
}

const CATALOG_DEFAULT_MODEL: unknown = nerModelCatalog.defaultNerModel;
if (!isCatalogNerModelKey(CATALOG_DEFAULT_MODEL) || !isActiveNerModelKey(CATALOG_DEFAULT_MODEL)) {
  throw new Error(
    `ner-model-catalog.json defaultNerModel "${String(CATALOG_DEFAULT_MODEL)}" is not a selectable catalog model key.`,
  );
}

export const DEFAULT_NER_MODEL: NerModelKey = CATALOG_DEFAULT_MODEL;

const DEFAULT_NER_MODEL_DEFINITION = NER_MODELS.find(
  (model) => model.key === DEFAULT_NER_MODEL,
) as NerModelDefinition;

/** A catalog definition whose key the picker can select. */
export type ActiveNerModelDefinition = NerModelDefinition & { key: NerModelKey };

export const ACTIVE_NER_MODELS: readonly ActiveNerModelDefinition[] = NER_MODELS.filter(
  (model): model is ActiveNerModelDefinition => isActiveNerModelKey(model.key),
);

/** Resolve any catalog key (stored or inbound) to the model the runtime selects. */
export function runtimeNerModelKey(key: CatalogNerModelKey | undefined): NerModelKey {
  return key && isActiveNerModelKey(key) ? key : DEFAULT_NER_MODEL;
}

/**
 * The catalog definition for a key, falling back to the active model — never
 * to the first catalog entry, which may be an inactive prototype.
 */
export function nerModelDefinitionFor(key: CatalogNerModelKey): NerModelDefinition {
  return NER_MODELS.find((model) => model.key === key) ?? DEFAULT_NER_MODEL_DEFINITION;
}

/**
 * The short name for a status the runtime reported. The catalog owns the
 * compact form so the UI never keeps a provider list that drifts when a model
 * is added or renamed; a status whose key the catalog does not have — which a
 * validated status cannot produce, but a raw reply can — keeps its own label
 * rather than borrowing another model's name.
 */
export function nerModelShortLabel(
  key: CatalogNerModelKey | undefined,
  reportedLabel: string,
): string {
  const definition = key === undefined ? undefined : NER_MODELS.find((model) => model.key === key);
  return definition?.shortLabel ?? reportedLabel;
}

/** One entry in the merged model + GPU precision picker. */
export interface NerModelChoice {
  /** Composite select value: `key` or `key@dtype`. */
  value: string;
  key: NerModelKey;
  /** WebGPU dtype this entry selects; null when the model offers no choice. */
  dtype: NerWebGpuDtype | null;
  label: string;
}

function webGpuDtypeChoicesFor(model: NerModelDefinition): readonly NerWebGpuDtype[] {
  return NER_WEBGPU_DTYPES.filter((dtype) => model.webGpuArtifacts?.[dtype]);
}

/**
 * Flattens models into picker entries shared by the popup and the options
 * page. A model with multiple curated WebGPU artifacts appears once per
 * dtype, labelled "Label (dtype)".
 */
export function nerModelChoices(
  models: readonly ActiveNerModelDefinition[] = ACTIVE_NER_MODELS,
): NerModelChoice[] {
  return models.flatMap((model): NerModelChoice[] => {
    const dtypes = webGpuDtypeChoicesFor(model);
    if (dtypes.length < 2) {
      return [{ value: model.key, key: model.key, dtype: null, label: model.label }];
    }
    return dtypes.map((dtype) => ({
      value: `${model.key}@${dtype}`,
      key: model.key,
      dtype,
      label: `${model.label} (${dtype})`,
    }));
  });
}

/** Select value matching the persisted model + dtype settings. */
export function nerModelChoiceValue(
  key: NerModelKey,
  dtype: NerWebGpuDtype | undefined,
  models: readonly ActiveNerModelDefinition[] = ACTIVE_NER_MODELS,
): string {
  const choices = nerModelChoices(models);
  const wanted = dtype ?? DEFAULT_NER_WEBGPU_DTYPE;
  const match = choices.find(
    (choice) => choice.key === key && (choice.dtype === null || choice.dtype === wanted),
  );
  return (match ?? choices.find((choice) => choice.key === key) ?? choices[0]).value;
}

/** True when `value` is one of the WebGPU precisions the picker offers. */
export function isNerWebGpuDtype(value: unknown): value is NerWebGpuDtype {
  return typeof value === 'string' && (NER_WEBGPU_DTYPES as readonly string[]).includes(value);
}

/**
 * Inverse of {@link nerModelChoiceValue}: settings patch for a select value.
 *
 * The value is DOM input, so it is validated rather than asserted: an unknown
 * model resolves to {@link DEFAULT_NER_MODEL}, an inactive model resolves the
 * same way {@link runtimeNerModelKey} does, and a dtype is only carried when
 * the model itself is the active one that offers it.
 */
export function parseNerModelChoice(value: string): {
  nerModel: NerModelKey;
  nerWebGpuDtype?: NerWebGpuDtype;
} {
  const [key, dtype] = value.split('@');
  const nerModel = runtimeNerModelKey(isCatalogNerModelKey(key) ? key : undefined);
  return key === nerModel && isNerWebGpuDtype(dtype)
    ? { nerModel, nerWebGpuDtype: dtype }
    : { nerModel };
}

/**
 * The settings patch a picker value persists. Both page models must send the
 * same fields for the same user choice, so the patch shape is derived from the
 * parser rather than rebuilt per surface.
 */
export function nerModelChoicePatch(value: string): Partial<Settings> {
  const parsed = parseNerModelChoice(value);
  const patch: Partial<Settings> = { nerModel: parsed.nerModel };
  if (parsed.nerWebGpuDtype) patch.nerWebGpuDtype = parsed.nerWebGpuDtype;
  return patch;
}
