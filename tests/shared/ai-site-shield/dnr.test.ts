import {
  AI_SITE_RULE_ID_BASE,
  MAX_DOMAINS_PER_RULE,
  removeStaleRuleIds,
  toDnrRules,
} from '../../../src/shared/ai-site-shield/dnr';
import type { AiSiteManifest } from '../../../src/shared/ai-site-shield/registry';

function manifest(entries: Array<[string, 0 | 1 | 2]>): AiSiteManifest {
  return {
    version: 1,
    generatedAt: '2026-12-15T00:00:00.000Z',
    validUntil: '2026-12-16T00:00:00.000Z',
    entries: entries.map(([domain, riskTier]) => ({ domain, riskTier, capabilities: ['chat'] })),
  };
}

const interstitialUrl = 'chrome-extension://test/ai-site-interstitial.html';

describe('ai site dnr compiler', () => {
  test('mixed mode blocks tier 0/1 and warns tier 2', () => {
    const rules = toDnrRules(manifest([['block.example', 0], ['warn.example', 2]]), {
      interstitialUrl,
      mode: 'mixed',
    });

    expect(rules).toHaveLength(2);
    expect(rules[0]).toMatchObject({
      id: AI_SITE_RULE_ID_BASE,
      action: { type: 'block' },
      condition: { requestDomains: ['block.example'], resourceTypes: ['main_frame'] },
    });
    expect(rules[1]).toMatchObject({
      id: AI_SITE_RULE_ID_BASE + 1,
      action: { type: 'redirect', redirect: { url: interstitialUrl } },
      condition: { requestDomains: ['warn.example'] },
    });
  });

  test('forced modes apply one action to all entries', () => {
    const entries: Array<[string, 0 | 1 | 2]> = [['a.example', 0], ['b.example', 2]];

    expect(toDnrRules(manifest(entries), { interstitialUrl, mode: 'block' }).every(
      (rule) => rule.action.type === 'block',
    )).toBe(true);
    expect(toDnrRules(manifest(entries), { interstitialUrl, mode: 'warn' }).every(
      (rule) => rule.action.type === 'redirect',
    )).toBe(true);
  });

  test('allowlist exempts tier 1/2 but never tier 0', () => {
    const rules = toDnrRules(manifest([['allowed.example', 1], ['critical.example', 0]]), {
      interstitialUrl,
      mode: 'mixed',
      allowlist: ['allowed.example'],
    });

    expect(rules.flatMap((rule) => rule.condition.requestDomains)).toEqual(['critical.example']);
  });

  test('chunks domains and removes stale ids', () => {
    const entries = Array.from({ length: MAX_DOMAINS_PER_RULE + 5 }, (_, index) => (
      [`d${index}.example`, 2] as [string, 2]
    ));

    const rules = toDnrRules(manifest(entries), { interstitialUrl, mode: 'warn' });

    expect(rules).toHaveLength(2);
    expect(rules[0].condition.requestDomains).toHaveLength(MAX_DOMAINS_PER_RULE);
    expect(rules[1].condition.requestDomains).toHaveLength(5);
    expect(removeStaleRuleIds(
      [AI_SITE_RULE_ID_BASE, AI_SITE_RULE_ID_BASE + 1, 42],
      rules,
    )).toEqual([]);
    expect(removeStaleRuleIds(
      [AI_SITE_RULE_ID_BASE, AI_SITE_RULE_ID_BASE + 5, 42],
      rules,
    )).toEqual([AI_SITE_RULE_ID_BASE + 5]);
  });
});
