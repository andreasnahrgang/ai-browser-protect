import type { AiSiteCapability, AiSiteRiskTier } from './registry';

/** What a page probe observed. Collected by the crawler, never trusted blindly. */
export interface AiSitePageProbe {
  hasPromptInput: boolean;
  hasFileInput: boolean;
  hasGenerateAction: boolean;
  embedsChatWidget: boolean;
  listsTools: boolean;
}

/**
 * Derives capabilities from observed page features. A directory that only
 * lists tools stays readable; any surface that can take user data escalates.
 */
export function classifyCapabilities(probe: AiSitePageProbe): AiSiteCapability[] {
  const capabilities = new Set<AiSiteCapability>();
  if (probe.hasPromptInput) {
    capabilities.add('chat');
  }
  if (probe.hasFileInput) {
    capabilities.add('upload');
  }
  if (probe.hasGenerateAction) {
    capabilities.add('generate');
  }
  if (probe.embedsChatWidget) {
    capabilities.add('wrapper');
  }
  if (probe.listsTools) {
    capabilities.add('directory-readonly');
  }
  if (probe.listsTools && probe.embedsChatWidget) {
    capabilities.add('aggregator');
  }
  return [...capabilities].sort();
}

/**
 * Tier 0 blocks unconditionally, tier 1 blocks with break-glass, tier 2 warns.
 * Upload or generation surfaces are tier 0: data can leave the device there.
 */
export function defaultRiskTier(capabilities: AiSiteCapability[]): AiSiteRiskTier {
  if (capabilities.includes('upload') || capabilities.includes('generate')) {
    return 0;
  }
  if (capabilities.includes('wrapper') || capabilities.includes('chat')) {
    return 1;
  }
  return 2;
}

export type AiSiteAction = 'block' | 'warn';

/** Default action per tier. Customer policy may override tier 1 and 2. */
export function actionForTier(tier: AiSiteRiskTier): AiSiteAction {
  return tier === 2 ? 'warn' : 'block';
}
