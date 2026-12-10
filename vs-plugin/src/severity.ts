/**
 * Enforcement mode → diagnostic level, and the metadata-only message text.
 *
 * Pure: no `vscode` import, so both mappings are testable in Jest.
 */
import { isEnforcementMode } from '../../src/shared/enforcement';

export type DiagnosticLevel = 'error' | 'warning';

/**
 * `block` is the only mode that escalates to an error; assistive/warn (and any
 * invalid value, matching `resolveMode`) stay warnings. The extension never
 * blocks an edit — only the diagnostic colour changes.
 */
export function diagnosticLevel(mode: unknown): DiagnosticLevel {
  return isEnforcementMode(mode) && mode === 'block' ? 'error' : 'warning';
}

/** "PII erkannt: EMAIL (score 0.95)" — type and score only, never the value. */
export function findingMessage(type: string, score: number): string {
  return `PII erkannt: ${type} (score ${score.toFixed(2)})`;
}
