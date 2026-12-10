/**
 * Policy resolution for the MCP tools. Values follow the camelCase
 * conventions of managed-policy.json, not the engine's snake_case config.
 */
import type { EnforcementMode, WasmCompanyRule } from '../../src/shared/message-types';
import {
  blocksOriginalPaste,
  isEnforcementMode,
  requiresPasteConfirmation,
} from '../../src/shared/enforcement';

export interface McpPolicy {
  enforcementMode?: string;
  minConfidence?: number;
  companyRules?: WasmCompanyRule[];
}

/** Fallback is 'assistive' — the MCP server is an advisor, not a gate. */
export function resolveMode(policy: McpPolicy): EnforcementMode {
  return isEnforcementMode(policy.enforcementMode) ? policy.enforcementMode : 'assistive';
}

export type PolicyDecision = 'allow' | 'review' | 'confirm' | 'block';

/**
 * Empty findings → 'allow' regardless of mode. Otherwise:
 * block → 'block', warn → 'confirm', assistive → 'review'.
 */
export function decide(mode: EnforcementMode, findings: { severity?: string }[]): PolicyDecision {
  if (findings.length === 0) return 'allow';
  if (blocksOriginalPaste(mode)) return 'block';
  if (requiresPasteConfirmation(mode)) return 'confirm';
  return 'review';
}
