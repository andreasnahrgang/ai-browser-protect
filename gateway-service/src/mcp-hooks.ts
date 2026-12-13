/**
 * MCP hook surface for the gateway adapter (H4).
 *
 * The adapter forwards MCP tool arguments (phase "request") or tool results
 * (phase "response") here. The scan is metadata-only: findings carry the JSON
 * path, entity type and offsets, never the matched value.
 */
import { byteSpansToUtf16 } from '../../mcp-server/src/findings';
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';

export type McpPhase = 'request' | 'response';

export interface McpHookInput {
  phase: McpPhase;
  tool?: string;
  payload: unknown;
}

/** One metadata-only finding, anchored by JSON path. */
export interface McpFindingMetadata {
  path: string;
  entity_type: string;
  start: number;
  end: number;
  score: number;
  source: string;
}

export type McpDecision = 'allow' | 'review' | 'block';

export interface McpHookResult {
  decision: McpDecision;
  findings: McpFindingMetadata[];
  scanned_strings: number;
  truncated: boolean;
}

export interface McpHookLimits {
  maxDepth: number;
  maxStrings: number;
  maxBytes: number;
  blockTypes: readonly string[];
}

export const DEFAULT_MCP_LIMITS: McpHookLimits = {
  maxDepth: 4,
  maxStrings: 20,
  maxBytes: 512 * 1024,
  blockTypes: ['CREDIT_CARD', 'SSN', 'IBAN', 'PASSWORD', 'BANK_ACCOUNT', 'CUSTOM_SECRET'],
};

const REGEX_ONLY: DetectionOptions = { ner_enabled: false, ner_provider: 'off' };

interface CollectedString {
  path: string;
  text: string;
}

/** Collects string leaves in a bounded walk; the payload itself is never kept. */
export function collectStrings(
  value: unknown,
  limits: McpHookLimits = DEFAULT_MCP_LIMITS
): { strings: CollectedString[]; truncated: boolean } {
  const strings: CollectedString[] = [];
  let bytes = 0;
  let truncated = false;

  const walk = (node: unknown, path: string, depth: number): void => {
    if (truncated) return;
    if (typeof node === 'string') {
      if (node.length === 0) return;
      bytes += Buffer.byteLength(node, 'utf8');
      if (bytes > limits.maxBytes || strings.length >= limits.maxStrings) {
        truncated = true;
        return;
      }
      strings.push({ path, text: node });
      return;
    }
    if (node === null || typeof node !== 'object') return;
    if (depth >= limits.maxDepth) {
      truncated = true;
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${path}[${index}]`, depth + 1));
      return;
    }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      walk(child, `${path}.${key}`, depth + 1);
    }
  };

  walk(value, '$', 0);
  return { strings, truncated };
}

export interface McpHookDeps {
  detect: (text: string, options?: DetectionOptions) => Promise<PiiSpan[]>;
  limits?: McpHookLimits;
}

export async function scanMcpHookInput(
  input: McpHookInput,
  deps: McpHookDeps
): Promise<McpHookResult> {
  if (!input || (input.phase !== 'request' && input.phase !== 'response')) {
    throw new Error('phase must be request or response');
  }
  const limits = deps.limits ?? DEFAULT_MCP_LIMITS;
  const { strings, truncated } = collectStrings(input.payload, limits);
  const findings: McpFindingMetadata[] = [];

  for (const entry of strings) {
    const spans = await deps.detect(entry.text, REGEX_ONLY);
    const units = byteSpansToUtf16(entry.text, spans);
    spans.forEach((span, index) => {
      const at = units[index];
      if (!at) return;
      findings.push({
        path: entry.path,
        entity_type: span.entity_type,
        start: at.start,
        end: at.end,
        score: Math.round(span.score * 1000) / 1000,
        source: span.source,
      });
    });
  }

  const decision: McpDecision = findings.some((finding) =>
    limits.blockTypes.includes(finding.entity_type)
  )
    ? 'block'
    : findings.length > 0
      ? 'review'
      : 'allow';

  return { decision, findings, scanned_strings: strings.length, truncated };
}
