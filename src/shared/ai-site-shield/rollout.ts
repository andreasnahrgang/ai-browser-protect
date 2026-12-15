/**
 * Rollout and rollback guard for AI Site Shield manifests.
 *
 * Installs are bucketed deterministically by install id, so an installation
 * keeps its stage across restarts while the fleet moves 1 % -> 10 % -> 100 %.
 */

export type AiSiteRolloutStage = 'canary' | 'partial' | 'full';

export const CANARY_PERCENT = 1;
export const PARTIAL_PERCENT = 10;
export const DEFAULT_ROLLBACK_THRESHOLD = 0.02;

export function installBucket(installId: string): number {
  let hash = 0;
  for (let index = 0; index < installId.length; index += 1) {
    hash = (hash * 31 + installId.charCodeAt(index)) >>> 0;
  }
  return hash % 100;
}

export function rolloutStage(bucket: number): AiSiteRolloutStage {
  if (bucket < CANARY_PERCENT) {
    return 'canary';
  }
  return bucket < PARTIAL_PERCENT ? 'partial' : 'full';
}

/** Rolls back above the threshold, never at exactly the threshold. */
export function shouldRollback(
  stats: { failures: number; total: number },
  threshold = DEFAULT_ROLLBACK_THRESHOLD,
): boolean {
  if (stats.total <= 0) {
    return false;
  }
  return stats.failures / stats.total > threshold;
}
