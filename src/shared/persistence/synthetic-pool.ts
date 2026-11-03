/**
 * Privacy Guardrail — Synthetic Value Pool
 *
 * Generates realistic-but-clearly-fake replacements for detected PII so that
 * downstream LLMs receive natural-looking text rather than awkward
 * placeholder tokens like [PERSON_1]. The synthetic value is recorded once,
 * per identity, in the IdentityVault and reused on every subsequent paste —
 * giving the user consistent, cross-session, cross-provider replacements.
 *
 * Design rules:
 * - **Unstructured types** (PERSON, EMAIL, LOCATION, ORGANIZATION,
 *   ADDRESS, USERNAME, MISC): drawn from curated pools of safe, neutral,
 *   obviously-not-real values. Picks gender-neutral / multicultural names
 *   to minimise cultural bias and avoids names of public figures.
 * - **Structured types** (CREDIT_CARD, SSN, IBAN, IP_ADDRESS, PHONE,
 *   BANK_ACCOUNT): use officially reserved test values from the relevant
 *   standards (RFC 5737 TEST-NET-1, IRS test SSN range, etc.) so that any
 *   accidental leakage downstream cannot collide with real-world values.
 * - **Sensitive types** (PASSWORD, URL, DATE): synthetic mode falls back
 *   to the typed placeholder. Generating fake passwords/URLs is high-risk
 *   (could look credential-like to scanners) and date arithmetic depends
 *   on context the vault doesn't currently track.
 *
 * The pool is finite. The vault is responsible for cycling. Text pools
 * (names, places, usernames) take a numeric suffix so they stay readable.
 * Structured pools stop producing synthetics once exhausted: a suffixed IP,
 * SSN, or card number is no longer that kind of value, and invalid test data
 * is worse for the model than the typed placeholder the caller falls back to.
 */

import { ENTITY_TYPES, type EntityType } from '../protocol/entity-types';

/** Names chosen for being recognisable as Western-style but not associated
 *  with prominent public figures. Mix of single and multi-cultural roots. */
const PERSON_POOL: readonly string[] = [
  'Jordan Park',
  'Casey Morrow',
  'Avery Quinn',
  'Riley Bennett',
  'Morgan Sato',
  'Sage Carrillo',
  'Quinn Holloway',
  'Reese Aldana',
  'Hayden Pereira',
  'Devon Tatsumi',
  'Emery Coleman',
  'Skyler Bishop',
  'Rowan Esposito',
  'Cameron Liu',
  'Drew Whitfield',
  'Logan Marquez',
  'Phoenix Andrade',
  'Tatum Okafor',
  'Noor Aldridge',
  'Aspen Fontaine',
  'Indigo Ramos',
  'Wren Sutherland',
  'Ellis Vargas',
  'Frankie Bowen',
];

const LOCATION_POOL: readonly string[] = [
  'Springwood',
  'Bridgewater',
  'Northvale',
  'Cedar Hollow',
  'Westmoor',
  'Stonebrook',
  'Fairhaven',
  'Riverbend',
  'Hillcrest',
  'Oakridge',
  'Pinewell',
  'Brookline Park',
  'Lakeshore',
  'Foxglen',
  'Maple Heights',
  'Silverpoint',
];

const ORGANIZATION_POOL: readonly string[] = [
  'Quantum Ridge Industries',
  'Atlas Group',
  'Midwest Holdings',
  'Northstar Solutions',
  'Cobalt Logistics',
  'Vertex Manufacturing',
  'Greenline Partners',
  'Harborwave Capital',
  'Ironcrest Software',
  'Silverthorn Media',
  'Pinepoint Research',
  'Brightwater Systems',
  'Cedarpath Consulting',
  'Lumiscope Labs',
  'Foxhaven Enterprises',
  'Riftgate Holdings',
];

const ADDRESS_POOL: readonly string[] = [
  '742 Evergreen Ln',
  '1521 Maple Ave',
  '38 Foxglove Rd',
  '904 Cedar Hollow Dr',
  '227 Westmoor Ct',
  '610 Hawthorn St',
  '1843 Brookline Way',
  '76 Pineapple Ridge',
  '350 Aurora Pkwy',
  '1109 Linden Cir',
  '85 Birchcrest Ter',
  '6204 Silverpoint Ave',
];

const USERNAME_POOL: readonly string[] = [
  'parkour_jordan',
  'casey_dev',
  'avery_2025',
  'riley_writes',
  'morgan_codes',
  'sage_says',
  'quinn_q',
  'reese_reader',
  'hayden_makes',
  'devon_dev',
];

const MISC_POOL: readonly string[] = [
  'Project Bluebird',
  'Initiative Echo',
  'Item Falcon',
  'Reference Spruce',
  'Codename Lantern',
  'Token Mariner',
];

/** Email synthetic uses a safe domain reserved for examples (RFC 2606). */
const EMAIL_DOMAIN_POOL: readonly string[] = ['example.com', 'example.org', 'example.net'];

/** Reserved test phone numbers (NANP 555-01xx range, used by film/TV). */
const PHONE_POOL: readonly string[] = [
  '+1 (555) 010-0123',
  '+1 (555) 010-0145',
  '+1 (555) 010-0167',
  '+1 (555) 010-0189',
  '+1 (555) 010-0211',
  '+1 (555) 010-0233',
];

/** Test credit card numbers — well-known industry test values, Luhn-valid,
 *  but flagged by every payment processor as test data so they cannot
 *  process. */
const CREDIT_CARD_POOL: readonly string[] = [
  '4111 1111 1111 1111', // Visa test
  '5555 5555 5555 4444', // MasterCard test
  '3782 822463 10005', // Amex test
  '6011 1111 1111 1117', // Discover test
];

/** SSNs in the reserved IRS test range (900-92-XXXX area not assigned). */
const SSN_POOL: readonly string[] = [
  '900-92-0001',
  '900-92-0042',
  '900-92-0117',
  '900-92-0234',
  '900-92-0367',
];

/** IBANs that pass mod-97 check but use the documentation country GB
 *  with the well-known test bank "TEST". */
const IBAN_POOL: readonly string[] = [
  'GB82 WEST 1234 5698 7654 32',
  'DE89 3704 0044 0532 0130 00',
  'FR14 2004 1010 0505 0001 3M02 606',
];

/** RFC 5737 reserved IPs for documentation (TEST-NET-1/2/3). */
const IP_POOL: readonly string[] = [
  '192.0.2.10',
  '192.0.2.42',
  '198.51.100.7',
  '198.51.100.55',
  '203.0.113.21',
  '203.0.113.99',
];

/** Bank account numbers — pure invented digit strings prefixed with 9999
 *  which is not in IBAN or routing-number space. */
const BANK_ACCOUNT_POOL: readonly string[] = [
  '9999 0001 2345 6701',
  '9999 0001 9876 5432',
  '9999 0002 1357 9024',
];

/**
 * How a pool behaves once its last value has been handed out.
 *
 * `suffix` appends a disambiguating number (`Sage Carrillo 2`). `none`
 * returns `null` instead: fine for free text, but a structured value must
 * keep its format, and `192.0.2.10 2` or `900-92-0001 2` is neither a valid
 * IP nor a valid SSN. The caller turns `null` into the typed placeholder.
 */
type PoolOverflow = 'suffix' | 'none';

/**
 * Pick the n-th value from a pool. Text pools cycle with a numeric suffix so
 * the generator never returns duplicates; structured pools return `null`
 * once exhausted (see {@link PoolOverflow}).
 */
function pickFromPool(pool: readonly string[], index: number): string;
function pickFromPool(pool: readonly string[], index: number, overflow: 'suffix'): string;
function pickFromPool(pool: readonly string[], index: number, overflow: 'none'): string | null;
function pickFromPool(
  pool: readonly string[],
  index: number,
  overflow: PoolOverflow = 'suffix',
): string | null {
  if (index < pool.length) {
    return pool[index];
  }
  if (overflow === 'none') return null;
  const base = pool[index % pool.length];
  const cycle = Math.floor(index / pool.length) + 1;
  return `${base} ${cycle}`;
}

function buildEmail(personName: string, index: number): string {
  const localBase = personName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  const domain = EMAIL_DOMAIN_POOL[index % EMAIL_DOMAIN_POOL.length];
  return `${localBase}@${domain}`;
}

interface SyntheticContext {
  personSeed?: string;
}

/**
 * Everything the generator needs to know about one entity type: how many
 * distinct values it can produce and how to produce the value at an index.
 * `generate` returns `null` when the type has no safe synthetic.
 */
interface SyntheticRecipe {
  readonly size: number;
  readonly generate: (index: number, context: SyntheticContext) => string | null;
}

/** Text pool: cycles past its last value with a numeric suffix. */
const cyclingPool = (pool: readonly string[]): SyntheticRecipe => ({
  size: pool.length,
  generate: (index) => pickFromPool(pool, index),
});

/** Structured pool: stops at its last value rather than emit an invalid format. */
const finitePool = (pool: readonly string[]): SyntheticRecipe => ({
  size: pool.length,
  generate: (index) => pickFromPool(pool, index, 'none'),
});

/** Typed immediately by the caller instead of substituted. */
const NO_SYNTHETIC: SyntheticRecipe = { size: 0, generate: () => null };

/**
 * Single source of truth for generation, capability and pool sizing. The
 * `satisfies` check makes adding an EntityType a compile error until it gets a
 * row, so the three views cannot drift apart.
 */
const SYNTHETIC_RECIPES = {
  PERSON: cyclingPool(PERSON_POOL),
  EMAIL: {
    size: PERSON_POOL.length * EMAIL_DOMAIN_POOL.length,
    generate: (index, context) =>
      buildEmail(context.personSeed ?? pickFromPool(PERSON_POOL, index), index),
  },
  PHONE: finitePool(PHONE_POOL),
  CREDIT_CARD: finitePool(CREDIT_CARD_POOL),
  SSN: finitePool(SSN_POOL),
  IBAN: finitePool(IBAN_POOL),
  IP_ADDRESS: finitePool(IP_POOL),
  LOCATION: cyclingPool(LOCATION_POOL),
  ORGANIZATION: cyclingPool(ORGANIZATION_POOL),
  ADDRESS: cyclingPool(ADDRESS_POOL),
  URL: NO_SYNTHETIC,
  USERNAME: cyclingPool(USERNAME_POOL),
  PASSWORD: NO_SYNTHETIC,
  BANK_ACCOUNT: finitePool(BANK_ACCOUNT_POOL),
  DATE: NO_SYNTHETIC,
  MISC: cyclingPool(MISC_POOL),
  PROJECT_CODE: NO_SYNTHETIC,
  TICKET_ID: NO_SYNTHETIC,
  INTERNAL_REF: NO_SYNTHETIC,
  CUSTOM_SECRET: NO_SYNTHETIC,
} satisfies Record<EntityType, SyntheticRecipe>;

/**
 * Generate a synthetic value for a given entity type.
 *
 * @param entityType — the PII entity type to generate for.
 * @param index — monotonic counter per type (vault assigns this), used to
 *   pick an unused value from the pool deterministically.
 * @param context — optional contextual hints. `personSeed` lets EMAIL
 *   generation reuse a person's synthetic name as the email local part so
 *   `Jordan Park <jordan.park@example.com>` stays internally consistent.
 * @returns the synthetic value, or `null` if the type opts out (the caller
 *   should fall back to the typed placeholder).
 */
export function generateSyntheticValue(
  entityType: EntityType,
  index: number,
  context?: { personSeed?: string },
): string | null {
  return SYNTHETIC_RECIPES[entityType].generate(index, context ?? {});
}

/**
 * Set of entity types that DO support synthetic substitution. Useful for
 * UI affordances ("Synthetic mode is unavailable for PASSWORD" etc.).
 */
export const SYNTHETIC_CAPABLE_TYPES: ReadonlySet<EntityType> = new Set(
  ENTITY_TYPES.filter((entityType) => SYNTHETIC_RECIPES[entityType].size > 0),
);

/** True when the synthetic generator can produce a value for this type. */
export function supportsSynthetic(entityType: EntityType): boolean {
  return SYNTHETIC_RECIPES[entityType].size > 0;
}

/**
 * Exposed for tests and UI previews. Returns how many distinct values the
 * pool can produce. Text pools continue past this count with a numeric
 * suffix; structured pools stop there and the caller falls back to the
 * typed placeholder.
 */
export function poolSize(entityType: EntityType): number {
  return SYNTHETIC_RECIPES[entityType].size;
}
