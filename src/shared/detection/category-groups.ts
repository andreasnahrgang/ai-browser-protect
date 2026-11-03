import { ENTITY_GROUP, type EntityType, type GroupName } from '../protocol/entity-types';
import type { PiiSpan } from '../protocol/message-types';

/**
 * Stored spans from older builds can carry a type this build no longer knows,
 * even though the parameter is typed; the lookup therefore stays nullable and
 * `filterByGroup` treats null as fail-open.
 */
export function groupForEntity(entityType: EntityType): GroupName | null {
  return ENTITY_GROUP[entityType] ?? null;
}

/**
 * Filter spans to only those whose group is enabled.
 *
 * Ungrouped entity types are kept: silently discarding a span whose type has
 * no group would hide detections (this is exactly how company-secret
 * detections were lost before the 'Company Secrets' group existed). A new
 * entity type without a group therefore surfaces in review instead of
 * disappearing, and the group can be assigned as a follow-up.
 */
export function filterByGroup(
  spans: PiiSpan[],
  groupsEnabled: Record<GroupName, boolean>,
): PiiSpan[] {
  return spans.filter((span) => {
    const group = groupForEntity(span.entity_type);
    if (group === null) return true;
    return groupsEnabled[group] !== false;
  });
}
