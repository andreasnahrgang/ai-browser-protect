import type { EntityType, GroupName, PiiSpan } from './message-types';

export const GROUP_NAMES: readonly GroupName[] = [
  'Identity',
  'Contact',
  'Financial',
  'Network',
  'Location',
  'Password',
  'Organization',
  'Low-signal',
  'Company Secrets',
];

export const GROUP_MEMBERS: Readonly<Record<GroupName, readonly EntityType[]>> = {
  Identity: ['PERSON', 'USERNAME'],
  Contact: ['EMAIL', 'PHONE', 'ADDRESS'],
  Financial: ['CREDIT_CARD', 'IBAN', 'BANK_ACCOUNT', 'SSN'],
  Network: ['IP_ADDRESS'],
  Location: ['LOCATION'],
  Password: ['PASSWORD'],
  Organization: ['ORGANIZATION'],
  'Low-signal': ['URL', 'DATE', 'MISC'],
  'Company Secrets': ['PROJECT_CODE', 'TICKET_ID', 'INTERNAL_REF', 'CUSTOM_SECRET'],
};

export const GROUP_DEFAULT_ON: Readonly<Record<GroupName, boolean>> = {
  Identity: true,
  Contact: true,
  Financial: true,
  Network: true,
  Location: true,
  Password: true,
  Organization: true,
  'Low-signal': false,
  // Enterprise rules are policy-driven; they are on by default and a tenant
  // can switch the whole group off like any other category.
  'Company Secrets': true,
};

const ENTITY_TO_GROUP: Partial<Record<EntityType, GroupName>> = {};
for (const [group, types] of Object.entries(GROUP_MEMBERS) as [GroupName, EntityType[]][]) {
  for (const type of types) {
    ENTITY_TO_GROUP[type] = group;
  }
}

export function groupForEntity(entityType: EntityType): GroupName | null {
  return ENTITY_TO_GROUP[entityType] ?? null;
}

export function entitiesForGroup(group: GroupName): readonly EntityType[] {
  return GROUP_MEMBERS[group];
}

export function defaultGroupsEnabled(): Record<GroupName, boolean> {
  return { ...GROUP_DEFAULT_ON };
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
