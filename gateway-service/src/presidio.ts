/**
 * Presidio-compatible entity mapping and anonymization over character offsets.
 */

/** PGE entity type → Presidio entity type. Unknown types pass through. */
const PRESIDIO_ENTITY: Record<string, string> = {
  EMAIL: 'EMAIL_ADDRESS',
  PHONE: 'PHONE_NUMBER',
  CREDIT_CARD: 'CREDIT_CARD',
  IP_ADDRESS: 'IP_ADDRESS',
  SSN: 'US_SSN',
  IBAN: 'IBAN_CODE',
  PERSON: 'PERSON',
  ORGANIZATION: 'ORGANIZATION',
  LOCATION: 'LOCATION',
  DATE: 'DATE_TIME',
};

export function toPresidioEntity(entityType: string): string {
  return PRESIDIO_ENTITY[entityType] ?? entityType;
}

export interface PresidioAnalyzerResult {
  entity_type: string;
  start: number;
  end: number;
  score?: number;
}

export interface PresidioAnonymizeItem {
  start: number;
  end: number;
  entity_type: string;
  operator: string;
  text: string;
}

export type PresidioOperator = 'replace' | 'mask' | 'redact';

export interface PresidioAnonymizerConfig {
  type?: string;
  masking_char?: string;
}

export type PresidioAnonymizers = Record<string, PresidioAnonymizerConfig>;

/** Per-entity operator, falling back to `DEFAULT` and then to `replace`. */
export function operatorFor(
  anonymizers: PresidioAnonymizers
): (entityType: string) => PresidioOperator {
  const configFor = (entityType: string): PresidioAnonymizerConfig | undefined =>
    anonymizers[entityType] ?? anonymizers.DEFAULT;
  return (entityType) => {
    const type = configFor(entityType)?.type;
    return type === 'mask' ? 'mask' : type === 'redact' ? 'redact' : 'replace';
  };
}

/** Per-entity masking character, falling back to `DEFAULT` and then to `*`. */
export function maskCharFor(anonymizers: PresidioAnonymizers): (entityType: string) => string {
  const configFor = (entityType: string): PresidioAnonymizerConfig | undefined =>
    anonymizers[entityType] ?? anonymizers.DEFAULT;
  const fallback = anonymizers.DEFAULT?.masking_char ?? '*';
  return (entityType) => configFor(entityType)?.masking_char ?? fallback;
}

/**
 * Presidio-style anonymization over character offsets. Findings are applied
 * back to front; overlapping results are skipped instead of corrupting text.
 */
export function anonymizePresidio(
  text: string,
  results: PresidioAnalyzerResult[],
  operatorForEntity: (entityType: string) => PresidioOperator = () => 'replace',
  maskChar = '*',
  maskCharForEntity?: (entityType: string) => string
): { text: string; items: PresidioAnonymizeItem[] } {
  const applied: PresidioAnonymizeItem[] = [];
  let out = text;
  const sorted = results
    .filter((r) => r.start >= 0 && r.end <= text.length && r.end > r.start)
    .sort((a, b) => b.start - a.start);

  for (const result of sorted) {
    if (applied.some((item) => result.start < item.end && result.end > item.start)) continue;
    const operator = operatorForEntity(result.entity_type);
    let replacement: string;
    if (operator === 'mask') {
      const char = maskCharForEntity?.(result.entity_type) ?? maskChar;
      replacement = char.repeat(result.end - result.start);
    } else if (operator === 'redact') {
      replacement = '';
    } else {
      replacement = `<${result.entity_type}>`;
    }
    out = out.slice(0, result.start) + replacement + out.slice(result.end);
    applied.push({
      start: result.start,
      end: result.end,
      entity_type: result.entity_type,
      operator,
      text: replacement,
    });
  }
  return { text: out, items: applied.reverse() };
}
