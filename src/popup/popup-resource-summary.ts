import type { NerStatus, SystemCompatibilityStatus } from '../shared/protocol/message-types';
import type { Settings } from '../shared/protocol/settings-types';

import { degradedStateFlags, memoryWording } from '../shared/local-ai/status';

export type ResourceSummaryTone = 'ok' | 'warning' | 'critical' | 'info' | 'muted';

export interface ResourceSummary {
  tone: ResourceSummaryTone;
  title: string;
  detail: string;
}

/**
 * Derive the popup's compact Local AI resource summary from cached
 * compatibility storage, settings, and (optional) runtime NER status.
 *
 * Returns null on OK systems with Local AI enabled and no CPU/WASM
 * fallback — those systems should stay quiet in the popup.
 *
 * The degraded-state predicates come from degradedStateFlags, shared with
 * the page status chip; only this surface's priority order and copy live
 * here.
 */
export function deriveResourceSummary(
  settings: Settings | null,
  status: SystemCompatibilityStatus | null,
  nerStatus?: NerStatus | null,
): ResourceSummary | null {
  if (!settings || !status) return null;

  const flags = degradedStateFlags(settings, status, nerStatus);

  if (flags['model-failed']) {
    return {
      tone: 'critical',
      title: 'Local AI failed to load',
      detail: 'Pattern detection remains active. Retry from Local AI settings.',
    };
  }

  if (flags['low-memory-protection']) {
    return {
      tone: 'critical',
      title: 'Low memory protection mode',
      detail: `Local AI is off because browser-reported memory is ${memoryWording(status)} (critical). Pattern detection remains active.`,
    };
  }

  if (flags['enabled-despite-low-memory']) {
    return {
      tone: 'critical',
      title: 'Local AI enabled despite low memory',
      detail: `Browser-reported memory is ${memoryWording(status)} (critical). Local AI may slow or freeze this browser.`,
    };
  }

  if (flags['pattern-only']) {
    return {
      tone: 'info',
      title: 'Local AI detection off',
      detail:
        'Pattern detection remains active. Names, organizations, locations, and context-only PII may be missed.',
    };
  }

  if (flags['running-on-cpu']) {
    return {
      tone: 'warning',
      title: 'Local AI is running on CPU',
      detail: 'WebGPU was not used. Detection may be slower than usual.',
    };
  }

  if (flags['low-memory-warning']) {
    return {
      tone: 'warning',
      title: 'Local AI may be resource-intensive',
      detail: `Browser-reported memory is ${memoryWording(status)} (between 2 GB and 4 GB). Watch for slowdowns while Local AI is on.`,
    };
  }

  if (flags['unknown-memory']) {
    return {
      tone: 'warning',
      title: 'Compatibility uncertain',
      detail:
        'Browser-reported memory is unavailable, so Local AI compatibility could not be fully assessed.',
    };
  }

  // OK tier with Local AI enabled and no fallback — stay quiet.
  return null;
}
