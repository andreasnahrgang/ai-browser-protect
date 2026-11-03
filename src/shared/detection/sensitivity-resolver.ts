import type { Settings } from '../protocol/settings-types';

import { ENTITY_TYPES, type EntityType } from '../protocol/entity-types';
import { groupForEntity } from './category-groups';

interface CategoryThreshold {
  baseline: number;
  delta: number;
}

// Per-category baselines and headroom deltas.
// Slider at 0 → threshold = clamp(baseline + delta, 0, 1) — strictest (fewest detections)
// Slider at 1 → threshold = clamp(baseline - delta, 0, 1) — loosest (most detections)
// Slider at 0.5 → threshold = baseline
export const CATEGORY_THRESHOLDS: Record<EntityType, CategoryThreshold> = {
  PASSWORD: { baseline: 0.7, delta: 0.05 }, // barely shifts — tight by design
  CREDIT_CARD: { baseline: 0.5, delta: 0.15 },
  SSN: { baseline: 0.5, delta: 0.15 },
  IBAN: { baseline: 0.5, delta: 0.15 },
  BANK_ACCOUNT: { baseline: 0.5, delta: 0.15 },
  EMAIL: { baseline: 0.4, delta: 0.2 },
  PHONE: { baseline: 0.4, delta: 0.2 },
  ADDRESS: { baseline: 0.5, delta: 0.2 },
  PERSON: { baseline: 0.5, delta: 0.2 },
  USERNAME: { baseline: 0.5, delta: 0.2 },
  IP_ADDRESS: { baseline: 0.5, delta: 0.2 },
  LOCATION: { baseline: 0.5, delta: 0.2 },
  ORGANIZATION: { baseline: 0.5, delta: 0.2 },
  URL: { baseline: 0.5, delta: 0.3 }, // loose — shifts a lot
  DATE: { baseline: 0.4, delta: 0.3 }, // loose — shifts a lot
  MISC: { baseline: 0.5, delta: 0.2 },
  PROJECT_CODE: { baseline: 0.5, delta: 0.2 }, // company secrets
  TICKET_ID: { baseline: 0.5, delta: 0.2 },
  INTERNAL_REF: { baseline: 0.5, delta: 0.2 },
  CUSTOM_SECRET: { baseline: 0.5, delta: 0.2 },
};

type ResolverSettings = Pick<
  Settings,
  'globalSensitivityPosition' | 'sensitivityMode' | 'groupSensitivityPositions'
>;

/**
 * Resolve the effective confidence threshold for a given entity type.
 *
 * Global mode: maps the global slider position [0,1] linearly between ceiling
 * and floor.
 *   ceiling = clamp(baseline + delta, 0, 1) — threshold when slider is at 0
 *   floor   = clamp(baseline - delta, 0, 1) — threshold when slider is at 1
 *
 * Individual mode: if the entity's group has a per-group slider position in
 * groupSensitivityPositions, that position (0–1) replaces the global position in
 * the headroom math. Falls back to the global position when no override is set.
 */
export function resolveThreshold(settings: ResolverSettings, entityType: EntityType): number {
  let sliderPos = settings.globalSensitivityPosition;

  if (settings.sensitivityMode === 'individual') {
    const group = groupForEntity(entityType);
    if (group !== null) {
      const override = settings.groupSensitivityPositions[group];
      if (override !== undefined) {
        sliderPos = override;
      }
    }
  }

  const { baseline, delta } = CATEGORY_THRESHOLDS[entityType];
  const floor = Math.max(0, baseline - delta);
  const ceiling = Math.min(1, baseline + delta);
  return ceiling - sliderPos * (ceiling - floor);
}

/**
 * Lowest threshold the resolver will produce for any entity type at the current slider position.
 * Use this as the WASM pipeline's min_confidence so it never pre-filters a span the resolver wants.
 */
export function minResolvedThreshold(settings: ResolverSettings): number {
  return Math.min(...ENTITY_TYPES.map((type) => resolveThreshold(settings, type)));
}
