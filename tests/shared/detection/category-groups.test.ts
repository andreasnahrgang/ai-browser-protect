import {
  ENTITY_GROUP,
  ENTITY_TYPES,
  GROUP_NAMES,
  GROUP_MEMBERS,
  GROUP_DEFAULT_ON,
  defaultGroupsEnabled,
  type EntityType,
} from '../../../src/shared/protocol/entity-types';
import { groupForEntity, filterByGroup } from '../../../src/shared/detection/category-groups';
import type { PiiSpan } from '../../../src/shared/protocol/message-types';

function makeSpan(entityType: EntityType, text = 'x'): PiiSpan {
  return { start: 0, end: text.length, entity_type: entityType, score: 0.9, text, source: 'regex' };
}

// --- EntityType → group lookup ---

describe('ENTITY_GROUP', () => {
  test('categorizes every entity type', () => {
    for (const type of ENTITY_TYPES) {
      expect(ENTITY_GROUP[type]).toBeDefined();
    }
  });

  test('GROUP_MEMBERS is the inverse of ENTITY_GROUP', () => {
    for (const group of GROUP_NAMES) {
      for (const type of GROUP_MEMBERS[group]) {
        expect(ENTITY_GROUP[type]).toBe(group);
      }
    }
    const grouped = GROUP_NAMES.flatMap((group) => GROUP_MEMBERS[group]);
    expect(new Set(grouped)).toEqual(new Set(ENTITY_TYPES));
  });
});

const ENTITY_TO_EXPECTED_GROUP: [EntityType, string][] = [
  ['PERSON', 'Identity'],
  ['USERNAME', 'Identity'],
  ['EMAIL', 'Contact'],
  ['PHONE', 'Contact'],
  ['ADDRESS', 'Contact'],
  ['CREDIT_CARD', 'Financial'],
  ['IBAN', 'Financial'],
  ['BANK_ACCOUNT', 'Financial'],
  ['SSN', 'Financial'],
  ['IP_ADDRESS', 'Network'],
  ['LOCATION', 'Location'],
  ['PASSWORD', 'Password'],
  ['ORGANIZATION', 'Organization'],
  ['URL', 'Low-signal'],
  ['DATE', 'Low-signal'],
  ['MISC', 'Low-signal'],
  ['PROJECT_CODE', 'Company Secrets'],
  ['TICKET_ID', 'Company Secrets'],
  ['INTERNAL_REF', 'Company Secrets'],
  ['CUSTOM_SECRET', 'Company Secrets'],
];

describe('groupForEntity', () => {
  test.each(ENTITY_TO_EXPECTED_GROUP)('%s → %s', (entityType, expectedGroup) => {
    expect(groupForEntity(entityType)).toBe(expectedGroup);
  });

  test('MISC → Low-signal', () => {
    expect(groupForEntity('MISC')).toBe('Low-signal');
  });
});

// --- Group → entity types + default state ---

// --- Default on/off state ---

describe('GROUP_DEFAULT_ON', () => {
  test('all groups except Low-signal are on by default', () => {
    for (const group of GROUP_NAMES) {
      if (group === 'Low-signal') {
        expect(GROUP_DEFAULT_ON[group]).toBe(false);
      } else {
        expect(GROUP_DEFAULT_ON[group]).toBe(true);
      }
    }
  });

  test('defaultGroupsEnabled() returns a copy of defaults', () => {
    const a = defaultGroupsEnabled();
    const b = defaultGroupsEnabled();
    expect(a).toEqual(b);
    a['Identity'] = false;
    expect(b['Identity']).toBe(true); // copy, not shared reference
  });
});

// --- GROUP_NAMES completeness ---

describe('GROUP_NAMES', () => {
  test('has exactly 9 groups', () => {
    expect(GROUP_NAMES).toHaveLength(9);
  });

  test('every group appears in GROUP_MEMBERS', () => {
    for (const group of GROUP_NAMES) {
      expect(GROUP_MEMBERS[group]).toBeDefined();
    }
  });
});

// --- filterByGroup ---

describe('filterByGroup', () => {
  test('passes all spans when all groups are enabled', () => {
    const spans = [makeSpan('PERSON'), makeSpan('EMAIL'), makeSpan('URL')];
    const groupsEnabled = defaultGroupsEnabled();
    groupsEnabled['Low-signal'] = true;
    expect(filterByGroup(spans, groupsEnabled)).toHaveLength(3);
  });

  test('drops spans whose group is disabled', () => {
    const spans = [makeSpan('PERSON'), makeSpan('IP_ADDRESS'), makeSpan('EMAIL')];
    const groupsEnabled = defaultGroupsEnabled();
    groupsEnabled['Network'] = false;
    const result = filterByGroup(spans, groupsEnabled);
    expect(result).toHaveLength(2);
    expect(result.map((s) => s.entity_type)).toEqual(['PERSON', 'EMAIL']);
  });

  test('Low-signal off by default drops URL and DATE', () => {
    const spans = [makeSpan('PERSON'), makeSpan('URL'), makeSpan('DATE'), makeSpan('EMAIL')];
    const groupsEnabled = defaultGroupsEnabled(); // Low-signal is false
    const result = filterByGroup(spans, groupsEnabled);
    expect(result.map((s) => s.entity_type)).toEqual(['PERSON', 'EMAIL']);
  });

  test('MISC is filtered when Low-signal is disabled', () => {
    const spans = [makeSpan('MISC')];
    const groupsEnabled = defaultGroupsEnabled(); // Low-signal is false by default
    expect(filterByGroup(spans, groupsEnabled)).toHaveLength(0);
  });

  test('empty spans input returns empty array', () => {
    expect(filterByGroup([], defaultGroupsEnabled())).toEqual([]);
  });

  test('multiple groups disabled filters all their members', () => {
    const spans = [
      makeSpan('PERSON'),
      makeSpan('EMAIL'),
      makeSpan('CREDIT_CARD'),
      makeSpan('IP_ADDRESS'),
      makeSpan('PASSWORD'),
    ];
    const groupsEnabled = defaultGroupsEnabled();
    groupsEnabled['Contact'] = false;
    groupsEnabled['Financial'] = false;
    const result = filterByGroup(spans, groupsEnabled);
    expect(result.map((s) => s.entity_type)).toEqual(['PERSON', 'IP_ADDRESS', 'PASSWORD']);
  });

  test('keeps ungrouped entity types (fail-open)', () => {
    // A future entity type without a GROUP_MEMBERS entry must surface in
    // review instead of being silently dropped (regression: company-secret
    // detections vanished before the 'Company Secrets' group existed).
    const ungrouped = 'HYPOTHETICAL_NEW_TYPE' as EntityType;
    const spans = [makeSpan('PERSON'), makeSpan(ungrouped)];
    const groupsEnabled = defaultGroupsEnabled();
    const result = filterByGroup(spans, groupsEnabled);
    expect(result).toHaveLength(2);
    expect(result[1].entity_type).toBe(ungrouped);
  });

  test('Company Secrets group can be disabled like any other', () => {
    const spans = [makeSpan('PROJECT_CODE'), makeSpan('CUSTOM_SECRET'), makeSpan('EMAIL')];
    const groupsEnabled = defaultGroupsEnabled();
    groupsEnabled['Company Secrets'] = false;
    const result = filterByGroup(spans, groupsEnabled);
    expect(result.map((s) => s.entity_type)).toEqual(['EMAIL']);
  });
});
