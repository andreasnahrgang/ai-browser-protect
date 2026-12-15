import { findManifestEntry, type AiSiteManifest } from './registry';
import { actionForTier } from './fingerprint';
import { isAiSiteAllowed, type AiSiteShieldMode } from './policy';

/**
 * Minimal shape of a declarativeNetRequest rule. The extension already owns
 * the dynamic rule ids; AI Site Shield starts at a reserved base.
 */
export interface AiSiteDnrRule {
  id: number;
  priority: number;
  action:
    | { type: 'block' }
    | { type: 'redirect'; redirect: { url: string } };
  condition: {
    requestDomains: string[];
    resourceTypes: ['main_frame'];
  };
}

export const AI_SITE_RULE_ID_BASE = 500000;
export const MAX_DOMAINS_PER_RULE = 1000;
export const AI_SITE_RULE_PRIORITY = 10;

export interface AiSiteDnrOptions {
  interstitialUrl: string;
  mode: AiSiteShieldMode;
  allowlist?: string[];
  idBase?: number;
}

/**
 * Compiles a signed manifest into DNR rules grouped by action. Domains are
 * chunked so one rule never exceeds the browser's condition limits.
 */
export function toDnrRules(manifest: AiSiteManifest, options: AiSiteDnrOptions): AiSiteDnrRule[] {
  const allowlist = options.allowlist ?? [];
  const groups = new Map<'block' | 'warn', string[]>();
  for (const entry of manifest.entries) {
    if (entry.riskTier !== 0 && isAiSiteAllowed(entry.domain, allowlist)) {
      continue;
    }
    const action = options.mode === 'mixed' ? actionForTier(entry.riskTier) : options.mode;
    const key = action === 'warn' ? 'warn' : 'block';
    const domains = groups.get(key) ?? [];
    domains.push(entry.domain);
    groups.set(key, domains);
  }

  const rules: AiSiteDnrRule[] = [];
  let id = options.idBase ?? AI_SITE_RULE_ID_BASE;
  for (const [action, domains] of [...groups.entries()].sort()) {
    for (let index = 0; index < domains.length; index += MAX_DOMAINS_PER_RULE) {
      const chunk = domains.slice(index, index + MAX_DOMAINS_PER_RULE).sort();
      rules.push({
        id,
        priority: AI_SITE_RULE_PRIORITY,
        action: action === 'block'
          ? { type: 'block' }
          : { type: 'redirect', redirect: { url: options.interstitialUrl } },
        condition: { requestDomains: chunk, resourceTypes: ['main_frame'] },
      });
      id += 1;
    }
  }
  return rules;
}

/** Removes stale AI Site Shield rules while keeping foreign rule ids. */
export function removeStaleRuleIds(
  existingIds: number[],
  nextRules: AiSiteDnrRule[],
  idBase = AI_SITE_RULE_ID_BASE,
): number[] {
  const next = new Set(nextRules.map((rule) => rule.id));
  return existingIds.filter((id) => id >= idBase && !next.has(id)).sort((left, right) => left - right);
}

/** Re-exported for callers that resolve a host before compiling rules. */
export { findManifestEntry };
