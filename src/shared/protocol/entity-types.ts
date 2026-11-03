/**
 * Privacy Guardrail — canonical entity taxonomy
 *
 * Leaf module: no imports. Modules that only need the entity union (the
 * company-secret rule schema, for instance) depend on this file instead of
 * `message-types.ts`, which keeps the protocol's message catalogue out of
 * their dependency graph and breaks the storage ↔ protocol import cycle.
 */

/**
 * Entity types matching the Rust WASM module's EntityType enum.
 *
 * The tuple is the single source: the union is derived from it, so a type
 * cannot be added to the union without becoming valid at the runtime boundary.
 */
export const ENTITY_TYPES = [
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
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

/** Narrow an untrusted value to the canonical entity taxonomy. */
export function isEntityType(value: unknown): value is EntityType {
  return typeof value === 'string' && (ENTITY_TYPES as readonly string[]).includes(value);
}

/** Settings categories, in display order. The list is the taxonomy source. */
export const GROUP_NAMES = [
  'Identity',
  'Contact',
  'Financial',
  'Network',
  'Location',
  'Password',
  'Organization',
  'Low-signal',
  'Company Secrets',
] as const;

export type GroupName = (typeof GROUP_NAMES)[number];

/**
 * Canonical entity → group mapping. Typing it as a complete record makes a new
 * entity type fail to compile until it is categorized, so a detection cannot
 * silently bypass every category toggle.
 */
export const ENTITY_GROUP: Readonly<Record<EntityType, GroupName>> = {
  PERSON: 'Identity',
  USERNAME: 'Identity',
  EMAIL: 'Contact',
  PHONE: 'Contact',
  ADDRESS: 'Contact',
  CREDIT_CARD: 'Financial',
  IBAN: 'Financial',
  BANK_ACCOUNT: 'Financial',
  SSN: 'Financial',
  IP_ADDRESS: 'Network',
  LOCATION: 'Location',
  PASSWORD: 'Password',
  ORGANIZATION: 'Organization',
  URL: 'Low-signal',
  DATE: 'Low-signal',
  MISC: 'Low-signal',
  PROJECT_CODE: 'Company Secrets',
  TICKET_ID: 'Company Secrets',
  INTERNAL_REF: 'Company Secrets',
  CUSTOM_SECRET: 'Company Secrets',
};

/** Entity types per group, derived from {@link ENTITY_GROUP} in taxonomy order. */
const groupMembers = {} as Record<GroupName, EntityType[]>;
for (const group of GROUP_NAMES) {
  groupMembers[group] = ENTITY_TYPES.filter((type) => ENTITY_GROUP[type] === group);
}
export const GROUP_MEMBERS: Readonly<Record<GroupName, readonly EntityType[]>> = groupMembers;

export const GROUP_DEFAULT_ON: Readonly<Record<GroupName, boolean>> = {
  Identity: true,
  Contact: true,
  Financial: true,
  Network: true,
  Location: true,
  Password: true,
  Organization: true,
  'Low-signal': false,
  // Enterprise rules are policy-driven; they are on by default and a tenant
  // can switch the whole group off like any other category.
  'Company Secrets': true,
};

export function defaultGroupsEnabled(): Record<GroupName, boolean> {
  return { ...GROUP_DEFAULT_ON };
}
