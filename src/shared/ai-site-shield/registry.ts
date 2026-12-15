/**
 * AI Site Shield registry: the signed catalog of AI directories and wrappers
 * that must not receive company secrets or PII.
 *
 * The manifest is shipped inside an already-signed company pack (PG-SIG-1),
 * so this module only defines the payload shape and the pure selection,
 * diffing and matching rules.
 */

export type AiSiteCapability =
  | 'chat'
  | 'upload'
  | 'generate'
  | 'wrapper'
  | 'directory-readonly'
  | 'aggregator';

export type AiSiteCategory = 'directory' | 'wrapper' | 'aggregator' | 'assistant' | 'builder';
export type AiSiteRiskTier = 0 | 1 | 2;
export type AiSiteStatus = 'candidate' | 'active' | 'probation' | 'retired';
export type AiSiteSource = 'crawl' | 'submission' | 'vendor' | 'customer-override' | 'document';

export interface AiSiteRegistryEntry {
  domain: string;
  category: AiSiteCategory;
  capabilities: AiSiteCapability[];
  riskTier: AiSiteRiskTier;
  status: AiSiteStatus;
  source: AiSiteSource;
  firstSeen?: string;
  lastVerified?: string;
}

export interface AiSiteManifestEntry {
  domain: string;
  riskTier: AiSiteRiskTier;
  capabilities: AiSiteCapability[];
}

export interface AiSiteManifest {
  version: number;
  generatedAt: string;
  validUntil: string;
  entries: AiSiteManifestEntry[];
}

export interface AiSiteManifestDiff {
  added: AiSiteManifestEntry[];
  changed: AiSiteManifestEntry[];
  removed: string[];
}

const CAPABILITIES = new Set<AiSiteCapability>([
  'chat',
  'upload',
  'generate',
  'wrapper',
  'directory-readonly',
  'aggregator',
]);
const CATEGORIES = new Set<AiSiteCategory>([
  'directory',
  'wrapper',
  'aggregator',
  'assistant',
  'builder',
]);
const STATUSES = new Set<AiSiteStatus>(['candidate', 'active', 'probation', 'retired']);
const SOURCES = new Set<AiSiteSource>([
  'crawl',
  'submission',
  'vendor',
  'customer-override',
  'document',
]);
const DOMAIN_PATTERN = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

/** Lowercases and validates a host or domain. Returns null when it is not a registrable name. */
export function normalizeDomain(value: string): string | null {
  const domain = value.trim().toLowerCase().replace(/\.$/, '');
  return DOMAIN_PATTERN.test(domain) ? domain : null;
}

export function validateRegistryEntry(entry: AiSiteRegistryEntry): string[] {
  const errors: string[] = [];
  if (!normalizeDomain(entry.domain)) {
    errors.push('domain is invalid.');
  }
  if (!CATEGORIES.has(entry.category)) {
    errors.push('category is invalid.');
  }
  if (!Array.isArray(entry.capabilities) || entry.capabilities.length === 0) {
    errors.push('capabilities must not be empty.');
  } else if (entry.capabilities.some((capability) => !CAPABILITIES.has(capability))) {
    errors.push('capabilities contain an unknown value.');
  }
  if (entry.riskTier !== 0 && entry.riskTier !== 1 && entry.riskTier !== 2) {
    errors.push('riskTier must be 0, 1 or 2.');
  }
  if (!STATUSES.has(entry.status)) {
    errors.push('status is invalid.');
  }
  if (!SOURCES.has(entry.source)) {
    errors.push('source is invalid.');
  }
  return errors;
}

/**
 * Selects the entries that are enforced. Retired and candidate entries stay in
 * the registry but are not delivered. Duplicate domains are a hard error: a
 * manifest must never depend on entry order.
 */
export function buildManifest(
  entries: AiSiteRegistryEntry[],
  meta: { version: number; generatedAt: string; validUntil: string },
): AiSiteManifest {
  const seen = new Set<string>();
  const manifestEntries: AiSiteManifestEntry[] = [];
  for (const entry of entries) {
    const domain = normalizeDomain(entry.domain);
    if (!domain) {
      throw new Error(`Invalid AI site domain: ${entry.domain}`);
    }
    if (seen.has(domain)) {
      throw new Error(`Duplicate AI site domain: ${domain}`);
    }
    seen.add(domain);
    if (entry.status !== 'active' && entry.status !== 'probation') {
      continue;
    }
    manifestEntries.push({
      domain,
      riskTier: entry.riskTier,
      capabilities: [...entry.capabilities].sort(),
    });
  }
  manifestEntries.sort((left, right) => left.domain.localeCompare(right.domain));
  return {
    version: meta.version,
    generatedAt: meta.generatedAt,
    validUntil: meta.validUntil,
    entries: manifestEntries,
  };
}

export function diffManifests(
  previous: AiSiteManifest | null,
  next: AiSiteManifest,
): AiSiteManifestDiff {
  const before = new Map((previous?.entries ?? []).map((entry) => [entry.domain, entry]));
  const after = new Set(next.entries.map((entry) => entry.domain));
  const diff: AiSiteManifestDiff = { added: [], changed: [], removed: [] };
  for (const entry of next.entries) {
    const old = before.get(entry.domain);
    if (!old) {
      diff.added.push(entry);
    } else if (
      old.riskTier !== entry.riskTier
      || old.capabilities.join(',') !== entry.capabilities.join(',')
    ) {
      diff.changed.push(entry);
    }
  }
  for (const domain of before.keys()) {
    if (!after.has(domain)) {
      diff.removed.push(domain);
    }
  }
  return diff;
}

/**
 * Matches a host against the manifest on a label boundary, so
 * `notexample.com` never matches `example.com`.
 */
export function findManifestEntry(
  manifest: AiSiteManifest,
  host: string,
): AiSiteManifestEntry | undefined {
  const normalized = normalizeDomain(host);
  if (!normalized) {
    return undefined;
  }
  return manifest.entries.find(
    (entry) => normalized === entry.domain || normalized.endsWith(`.${entry.domain}`),
  );
}

export function isManifestFresh(manifest: AiSiteManifest, now: Date): boolean {
  const validUntil = Date.parse(manifest.validUntil);
  return Number.isFinite(validUntil) && now.getTime() <= validUntil;
}

/** Customer overrides may only narrow enforcement, never disable tier 0. */
export function resolveRiskTier(
  entry: AiSiteManifestEntry,
  overrides: Readonly<Record<string, AiSiteRiskTier>> = {},
): AiSiteRiskTier {
  const override = overrides[entry.domain];
  if (override === undefined) {
    return entry.riskTier;
  }
  return entry.riskTier === 0 ? 0 : override;
}
