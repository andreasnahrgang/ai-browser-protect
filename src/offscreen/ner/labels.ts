import { DEFAULT_NER_MODEL } from '../../shared/constants';
import type { EntityType, NerModelKey, PiiSpan } from '../../shared/message-types';

export {
  mapAi4PrivacyLabelToEntityType,
  mapBardsAiLabelToEntityType,
  mapHikmaAiLabelToEntityType,
  mapTransformerLabelToEntityType,
} from './label-maps';

// Distilbert-uncased + AI4Privacy emits softer scores than typical NER models
// (e.g., a clear "Acme Corp" landed at 0.46 in real test traffic). Privacy
// guardrails must err toward over-detection — false positives become a user
// dismiss action in the overlay, false negatives leak PII. So we set
// thresholds well below the model's "high-confidence" band, keeping MISC
// conservative per the PRD to limit noise from broad/unsupported labels.
//
// Rust's `ner_min_confidence` in `crate/src/pipeline.rs` is the authoritative
// final filter and must be no stricter than these model-specific TS gates. The
// TS gate keeps noise off the WASM boundary.
export const NER_THRESHOLD_BY_ENTITY_TYPE: Readonly<Record<EntityType, number>> = {
  // High-value NER-only types — over-detect, but never below the global
  // `min_confidence=0.5` baseline (PRD user story 17 — NER must be at least
  // as strict as regex).
  PERSON: 0.55,
  ORGANIZATION: 0.50,
  LOCATION: 0.55,
  ADDRESS: 0.55,
  URL: 0.60,
  USERNAME: 0.60,
  PASSWORD: 0.60,
  BANK_ACCOUNT: 0.50,
  // Structured types also covered by regex/checksum recognizers, which take
  // precedence on overlap. NER acts as a backup for obfuscated formats.
  EMAIL: 0.80,
  PHONE: 0.80,
  CREDIT_CARD: 0.80,
  SSN: 0.80,
  IBAN: 0.80,
  IP_ADDRESS: 0.80,
  DATE: 0.80,
  // Company secrets — NER doesn't detect these, but thresholds needed for type completeness
  PROJECT_CODE: 0.99,
  TICKET_ID: 0.99,
  INTERNAL_REF: 0.99,
  CUSTOM_SECRET: 0.99,
  // MISC catches AI4Privacy labels we don't have a dedicated bucket for —
  // keep conservative to avoid distracting users with weak guesses.
  MISC: 0.90,
};

const BARDSAI_NER_THRESHOLD_BY_ENTITY_TYPE: Readonly<Record<EntityType, number>> = {
  PERSON: 0.55,
  ORGANIZATION: 0.50,
  LOCATION: 0.55,
  ADDRESS: 0.55,
  URL: 0.60,
  USERNAME: 0.60,
  PASSWORD: 0.60,
  BANK_ACCOUNT: 0.50,
  EMAIL: 0.80,
  PHONE: 0.80,
  CREDIT_CARD: 0.80,
  SSN: 0.80,
  IBAN: 0.80,
  IP_ADDRESS: 0.80,
  DATE: 0.80,
  // Company secrets — NER doesn't detect these, but thresholds needed for type completeness
  PROJECT_CODE: 0.99,
  TICKET_ID: 0.99,
  INTERNAL_REF: 0.99,
  CUSTOM_SECRET: 0.99,
  // BardsAI has explicit sensitive-data labels that the app currently
  // collapses to MISC. Keep recall higher for those categories.
  MISC: 0.70,
};

const NER_THRESHOLDS_BY_MODEL: Readonly<Record<NerModelKey, Readonly<Record<EntityType, number>>>> = {
  ai4privacy: NER_THRESHOLD_BY_ENTITY_TYPE,
  bardsai: BARDSAI_NER_THRESHOLD_BY_ENTITY_TYPE,
  // HikmaAI shares AI4Privacy's distilbert-base-uncased base, so reuse the
  // same threshold table until benchmark numbers justify tuning.
  hikmaai: NER_THRESHOLD_BY_ENTITY_TYPE,
};

export function nerThresholdForEntityType(
  entityType: EntityType,
  modelKey: NerModelKey = DEFAULT_NER_MODEL
): number {
  return NER_THRESHOLDS_BY_MODEL[modelKey][entityType];
}

export function passesNerThreshold(
  span: Pick<PiiSpan, 'entity_type' | 'score'>,
  modelKey: NerModelKey = DEFAULT_NER_MODEL
): boolean {
  return span.score >= nerThresholdForEntityType(span.entity_type, modelKey);
}

export function applyNerThresholdPolicy(
  spans: PiiSpan[],
  modelKey: NerModelKey = DEFAULT_NER_MODEL
): PiiSpan[] {
  return spans.filter((span) => passesNerThreshold(span, modelKey));
}
