import {
  BENCHMARK_ENTITY_TYPES,
  BENCHMARK_LANGUAGES,
  lengthBucketForText,
  type BenchmarkEntityType,
  type BenchmarkExample,
  type BenchmarkGoldSpan,
  type BenchmarkLanguage,
} from '../contracts';
import { stringIndexToByteOffset } from '../../src/shared/text-offsets';

export const OPENPII_DATASET_ID = 'ai4privacy/pii-masking-openpii-1m';
export const OPENPII_DATASET_URL = `https://huggingface.co/datasets/${OPENPII_DATASET_ID}`;
export const OPENPII_SUPPORTED_ENTITY_TYPES = [
  'ADDRESS',
  'CREDIT_CARD',
  'DATE',
  'EMAIL',
  'LOCATION',
  'PERSON',
  'PHONE',
  'SSN',
] as const satisfies readonly BenchmarkEntityType[];

const ENTITY_TYPE_SET = new Set<string>(BENCHMARK_ENTITY_TYPES);
const LANGUAGE_SET = new Set<string>(BENCHMARK_LANGUAGES);

interface JsonRecord {
  [key: string]: unknown;
}

interface SourceSpan {
  start?: number;
  end?: number;
  label?: string;
  value?: string;
}

export function openPiiRecordToBenchmarkExample(
  record: JsonRecord,
  fallbackSourceRow = 0
): BenchmarkExample | null {
  const text = firstString(record, ['source_text', 'unmasked_text', 'original_text', 'text']);
  if (!text) return null;

  const language = normalizeLanguage(firstString(record, ['language', 'lang', 'locale']));
  if (!language) return null;

  const sourceRow = firstInteger(record, ['sourceRow', 'source_row']) ?? fallbackSourceRow;
  const recordId = String(firstStringOrNumber(record, ['id', 'uid', 'record_id', 'recordId']) ?? sourceRow);
  const sourceFile = firstString(record, ['sourceFile', 'source_file']);
  const goldSpans = extractGoldSpans(record, text);

  return {
    recordType: 'example',
    id: `openpii-${language}-${recordId}`,
    language,
    lengthBucket: lengthBucketForText(text),
    text,
    goldSpans,
    source: {
      dataset: firstString(record, ['dataset']) ?? OPENPII_DATASET_ID,
      recordId,
      split: firstString(record, ['split']) ?? 'validation',
      uid: firstStringOrNumber(record, ['uid']),
      region: firstString(record, ['region']),
      script: firstString(record, ['script']),
      sourceFile,
      sourceRow,
    },
  };
}

function extractGoldSpans(record: JsonRecord, text: string): BenchmarkGoldSpan[] {
  const spans = normalizeSourceSpans(record);
  return spans
    .map((span) => sourceSpanToGoldSpan(span, text))
    .filter((span): span is BenchmarkGoldSpan => span !== null)
    .sort(
      (left, right) =>
        left.start - right.start ||
        left.end - right.end ||
        left.entity_type.localeCompare(right.entity_type)
    );
}

function normalizeSourceSpans(record: JsonRecord): SourceSpan[] {
  const privacyMask = record.privacy_mask;
  if (Array.isArray(privacyMask)) {
    return privacyMask.map((span) => {
      if (!span || typeof span !== 'object') return {};
      const object = span as JsonRecord;
      return {
        start: firstInteger(object, ['start', 'start_offset']),
        end: firstInteger(object, ['end', 'end_offset']),
        label: firstString(object, ['label', 'entity_type', 'type']),
        value: firstString(object, ['value', 'text']),
      };
    });
  }

  const spanLabels = record.span_labels;
  if (Array.isArray(spanLabels)) {
    return spanLabels.map((span) => {
      if (!Array.isArray(span)) return {};
      return {
        start: typeof span[0] === 'number' ? span[0] : undefined,
        end: typeof span[1] === 'number' ? span[1] : undefined,
        label: typeof span[2] === 'string' ? span[2] : undefined,
        value: typeof span[3] === 'string' ? span[3] : undefined,
      };
    });
  }

  return [];
}

function sourceSpanToGoldSpan(span: SourceSpan, text: string): BenchmarkGoldSpan | null {
  const entityType = mapOpenPiiLabel(span.label);
  if (!entityType) return null;

  const range = resolveSourceRange(text, span);
  if (!range) return null;

  const slicedText = text.slice(range.startIndex, range.endIndex);
  return {
    start: stringIndexToByteOffset(text, range.startIndex),
    end: stringIndexToByteOffset(text, range.endIndex),
    entity_type: entityType,
    text: slicedText,
  };
}

function resolveSourceRange(
  text: string,
  span: SourceSpan
): { startIndex: number; endIndex: number } | null {
  if (
    span.start !== undefined &&
    span.end !== undefined &&
    span.start >= 0 &&
    span.end > span.start &&
    span.end <= text.length
  ) {
    const sliced = text.slice(span.start, span.end);
    if (!span.value || sliced === span.value) return { startIndex: span.start, endIndex: span.end };
  }

  if (!span.value) return null;
  const foundAt = text.indexOf(span.value);
  if (foundAt < 0) return null;
  return { startIndex: foundAt, endIndex: foundAt + span.value.length };
}

function mapOpenPiiLabel(label: string | undefined): BenchmarkEntityType | null {
  if (!label) return null;
  const normalized = label.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (ENTITY_TYPE_SET.has(normalized)) return normalized as BenchmarkEntityType;

  const aliases: Record<string, BenchmarkEntityType> = {
    ACCOUNT_NAME: 'USERNAME',
    AGE: 'MISC',
    BIRTH_DATE: 'DATE',
    BUILDING_NUMBER: 'ADDRESS',
    CITY: 'LOCATION',
    COUNTRY: 'LOCATION',
    CREDIT_CARD_NUMBER: 'CREDIT_CARD',
    CREDITCARDNUMBER: 'CREDIT_CARD',
    DATE_OF_BIRTH: 'DATE',
    DOB: 'DATE',
    DRIVER_LICENSE: 'MISC',
    DRIVER_LICENSE_NUMBER: 'MISC',
    EMAIL_ADDRESS: 'EMAIL',
    FIRST_NAME: 'PERSON',
    FIRSTNAME: 'PERSON',
    FULL_NAME: 'PERSON',
    GENDER: 'MISC',
    GIVEN_NAME: 'PERSON',
    ID_CARD: 'MISC',
    ID_CARD_NUMBER: 'MISC',
    LAST_NAME: 'PERSON',
    LASTNAME: 'PERSON',
    NAME: 'PERSON',
    PASSPORT: 'MISC',
    PASSPORT_NUMBER: 'MISC',
    PHONE_NUMBER: 'PHONE',
    PIN: 'MISC',
    POSTAL_CODE: 'MISC',
    SOCIALNUMBER: 'SSN',
    SOCIAL_SECURITY_NUMBER: 'SSN',
    STATE: 'LOCATION',
    STREET: 'ADDRESS',
    STREET_ADDRESS: 'ADDRESS',
    TAX_ID: 'MISC',
    TAX_IDENTIFICATION_NUMBER: 'MISC',
    ZIP_CODE: 'MISC',
  };

  return aliases[normalized] ?? null;
}

function normalizeLanguage(value: string | undefined): BenchmarkLanguage | null {
  if (!value) return null;
  const normalized = value.toLowerCase().split(/[-_]/)[0];
  if (LANGUAGE_SET.has(normalized)) return normalized as BenchmarkLanguage;
  if (normalized === 'english') return 'en';
  if (normalized === 'german' || normalized === 'deutsch') return 'de';
  return null;
}

function firstString(record: JsonRecord, fields: readonly string[]): string | undefined {
  for (const field of fields) {
    const value = record[field];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}

function firstStringOrNumber(record: JsonRecord, fields: readonly string[]): string | number | undefined {
  for (const field of fields) {
    const value = record[field];
    if ((typeof value === 'string' && value.length > 0) || typeof value === 'number') return value;
  }
  return undefined;
}

function firstInteger(record: JsonRecord, fields: readonly string[]): number | undefined {
  for (const field of fields) {
    const value = record[field];
    if (Number.isInteger(value)) return value as number;
  }
  return undefined;
}
