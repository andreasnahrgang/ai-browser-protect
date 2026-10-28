import {
  DEFAULT_NER_MODEL,
} from '../shared/constants';
import type { EntityType, NerModelKey, PiiSpan } from '../shared/message-types';

/** Threshold tables and transformer label->EntityType maps, per model. */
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

export const NER_THRESHOLDS_BY_MODEL: Readonly<Record<NerModelKey, Readonly<Record<EntityType, number>>>> = {
  ai4privacy: NER_THRESHOLD_BY_ENTITY_TYPE,
  bardsai: BARDSAI_NER_THRESHOLD_BY_ENTITY_TYPE,
  // HikmaAI shares AI4Privacy's distilbert-base-uncased base, so reuse the
  // same threshold table until benchmark numbers justify tuning.
  hikmaai: NER_THRESHOLD_BY_ENTITY_TYPE,
};

const AI4PRIVACY_LABEL_MAP: Readonly<Record<string, EntityType>> = {
  PER: 'PERSON',
  PERSON: 'PERSON',
  NAME: 'PERSON',
  FULL_NAME: 'PERSON',
  FIRSTNAME: 'PERSON',
  FIRST_NAME: 'PERSON',
  GIVEN_NAME: 'PERSON',
  LASTNAME: 'PERSON',
  LAST_NAME: 'PERSON',
  FAMILY_NAME: 'PERSON',
  MIDDLENAME: 'PERSON',
  MIDDLE_NAME: 'PERSON',

  ORG: 'ORGANIZATION',
  ORGANIZATION: 'ORGANIZATION',
  ORGANISATION: 'ORGANIZATION',
  COMPANY: 'ORGANIZATION',
  COMPANY_NAME: 'ORGANIZATION',
  COMPANYNAME: 'ORGANIZATION',
  BUSINESS: 'ORGANIZATION',

  LOC: 'LOCATION',
  LOCATION: 'LOCATION',
  GPE: 'LOCATION',
  CITY: 'LOCATION',
  COUNTRY: 'LOCATION',
  STATE: 'LOCATION',
  COUNTY: 'LOCATION',
  REGION: 'LOCATION',

  ADDRESS: 'ADDRESS',
  STREET: 'ADDRESS',
  STREET_ADDRESS: 'ADDRESS',
  STREETADDRESS: 'ADDRESS',
  POSTAL_ADDRESS: 'ADDRESS',
  POSTCODE: 'ADDRESS',
  POSTAL_CODE: 'ADDRESS',
  ZIP: 'ADDRESS',
  ZIPCODE: 'ADDRESS',
  ZIP_CODE: 'ADDRESS',

  URL: 'URL',
  URI: 'URL',
  WEBSITE: 'URL',
  WEB_URL: 'URL',

  USERNAME: 'USERNAME',
  USER_NAME: 'USERNAME',
  HANDLE: 'USERNAME',
  LOGIN: 'USERNAME',

  PASSWORD: 'PASSWORD',
  PASSWD: 'PASSWORD',
  PASSCODE: 'PASSWORD',
  PIN: 'PASSWORD',

  BANK_ACCOUNT: 'BANK_ACCOUNT',
  BANKACCOUNT: 'BANK_ACCOUNT',
  ACCOUNT_NUMBER: 'BANK_ACCOUNT',
  ACCOUNTNUMBER: 'BANK_ACCOUNT',
  BANK_ACCOUNT_NUMBER: 'BANK_ACCOUNT',

  EMAIL: 'EMAIL',
  EMAIL_ADDRESS: 'EMAIL',
  MAIL: 'EMAIL',

  PHONE: 'PHONE',
  PHONE_NUMBER: 'PHONE',
  PHONENUMBER: 'PHONE',
  TELEPHONE: 'PHONE',
  MOBILE: 'PHONE',

  CREDIT_CARD: 'CREDIT_CARD',
  CREDITCARD: 'CREDIT_CARD',
  CREDIT_CARD_NUMBER: 'CREDIT_CARD',
  CREDITCARDNUMBER: 'CREDIT_CARD',

  SSN: 'SSN',
  SOCIAL_SECURITY_NUMBER: 'SSN',
  SOCIALSECURITYNUMBER: 'SSN',

  IBAN: 'IBAN',
  IBAN_CODE: 'IBAN',

  IP: 'IP_ADDRESS',
  IP_ADDRESS: 'IP_ADDRESS',
  IPV4: 'IP_ADDRESS',
  IPV6: 'IP_ADDRESS',

  DATE: 'DATE',
  DOB: 'DATE',
  DATE_OF_BIRTH: 'DATE',
  BIRTHDATE: 'DATE',

  MISC: 'MISC',
  PASSPORT: 'MISC',
  PASSPORT_NUMBER: 'MISC',
  DRIVER_LICENSE: 'MISC',
  DRIVERS_LICENSE: 'MISC',
  NATIONAL_ID: 'MISC',
  ID_CARD: 'MISC',
};

const BARDSAI_LABEL_MAP: Readonly<Record<string, EntityType>> = {
  ACCOUNT_IDENTIFIER: 'USERNAME',
  AUTH_SECRET: 'PASSWORD',
  BANK_ACCOUNT_IDENTIFIER: 'BANK_ACCOUNT',
  BIOMETRIC_DATA: 'MISC',
  CONTACT_HANDLE: 'USERNAME',
  CRIMINAL_OFFENCE_DATA: 'MISC',
  DATE_OF_BIRTH: 'DATE',
  DEVICE_IDENTIFIER: 'MISC',
  DOCUMENT_IDENTIFIER: 'MISC',
  DOCUMENT_REFERENCE: 'MISC',
  EMAIL_ADDRESS: 'EMAIL',
  ETHNIC_ORIGIN: 'MISC',
  FINANCIAL_AMOUNT: 'MISC',
  GEO_LOCATION: 'LOCATION',
  HEALTH_DATA: 'MISC',
  IDENTIFYING_LINK: 'URL',
  IP_ADDRESS: 'IP_ADDRESS',
  LOCATION: 'LOCATION',
  ORGANIZATION_IDENTIFIER: 'ORGANIZATION',
  ORGANIZATION_NAME: 'ORGANIZATION',
  PAYMENT_CARD: 'CREDIT_CARD',
  PAYMENT_CARD_SECURITY: 'CREDIT_CARD',
  PERSON_ALIAS: 'PERSON',
  PERSON_ATTRIBUTE: 'MISC',
  PERSON_IDENTIFIER: 'MISC',
  PERSON_NAME: 'PERSON',
  PERSON_ROLE_OR_TITLE: 'MISC',
  PHONE_NUMBER: 'PHONE',
  POLITICAL_OPINION: 'MISC',
  POSTAL_ADDRESS: 'ADDRESS',
  PROPER_NAME: 'MISC',
  RELIGION_OR_BELIEF: 'MISC',
  SEXUAL_ORIENTATION: 'MISC',
  TRADE_UNION_MEMBERSHIP: 'MISC',
  VEHICLE_IDENTIFIER: 'MISC',
};

const HIKMAAI_LABEL_MAP: Readonly<Record<string, EntityType>> = {
  GIVENNAME: 'PERSON',
  SURNAME: 'PERSON',
  DATEOFBIRTH: 'DATE',
  USERNAME: 'USERNAME',
  PASSWORD: 'PASSWORD',
  EMAIL: 'EMAIL',
  TELEPHONENUM: 'PHONE',
  STREET: 'ADDRESS',
  BUILDINGNUM: 'ADDRESS',
  ZIPCODE: 'ADDRESS',
  CITY: 'LOCATION',
  CREDITCARDNUMBER: 'CREDIT_CARD',
  ACCOUNTNUM: 'BANK_ACCOUNT',
  SOCIALNUM: 'SSN',
  TAXNUM: 'MISC',
  DRIVERLICENSENUM: 'MISC',
  IDCARDNUM: 'MISC',
};


function normalizeLabel(label: string | undefined): string {
  return (label ?? '')
    .replace(/^[BI]-/i, '')
    .replace(/^\[|\]$/g, '')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

export function mapAi4PrivacyLabelToEntityType(label: string | undefined): EntityType | null {
  return AI4PRIVACY_LABEL_MAP[normalizeLabel(label)] ?? null;
}

export function mapBardsAiLabelToEntityType(label: string | undefined): EntityType | null {
  return BARDSAI_LABEL_MAP[normalizeLabel(label)] ?? null;
}

export function mapHikmaAiLabelToEntityType(label: string | undefined): EntityType | null {
  return HIKMAAI_LABEL_MAP[normalizeLabel(label)] ?? null;
}

export function mapTransformerLabelToEntityType(
  label: string | undefined,
  modelKey: NerModelKey
): EntityType | null {
  if (modelKey === 'bardsai') {
    return mapBardsAiLabelToEntityType(label);
  }
  if (modelKey === 'hikmaai') {
    return mapHikmaAiLabelToEntityType(label);
  }
  return mapAi4PrivacyLabelToEntityType(label);
}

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
