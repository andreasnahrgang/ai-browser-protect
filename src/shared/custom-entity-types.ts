/**
 * Custom entity labels for company rules.
 *
 * A custom label is metadata on a CUSTOM_SECRET rule. It changes the visible
 * placeholder and category label; the detection category stays CUSTOM_SECRET
 * so thresholds, vault keys, and highlighting remain stable.
 */

import type { PiiSpan } from './message-types';

export const CUSTOM_ENTITY_TYPE_PATTERN = /^[A-Z][A-Z0-9_]{1,31}$/;

const RESERVED = new Set([
  'PERSON',
  'EMAIL',
  'PHONE',
  'CREDIT_CARD',
  'SSN',
  'IBAN',
  'IP_ADDRESS',
  'LOCATION',
  'ORGANIZATION',
  'ADDRESS',
  'URL',
  'USERNAME',
  'PASSWORD',
  'BANK_ACCOUNT',
  'DATE',
  'MISC',
  'PROJECT_CODE',
  'TICKET_ID',
  'INTERNAL_REF',
  'CUSTOM_SECRET',
]);

export function isValidCustomEntityType(value: unknown): value is string {
  return typeof value === 'string'
    && CUSTOM_ENTITY_TYPE_PATTERN.test(value)
    && !RESERVED.has(value);
}

/** Visible label used for overlay titles, previews, and diagnostics. */
export function effectiveEntityLabel(
  span: Pick<PiiSpan, 'display_label' | 'entity_type' | 'custom_entity_type'>,
): string {
  return span.display_label ?? span.custom_entity_type ?? span.entity_type;
}
