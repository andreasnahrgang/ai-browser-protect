import {
  DEFAULT_REVEAL_COLORS,
  REVEAL_COLORS_BY_GROUP,
  entityGroupStyleKey,
  highlightClass,
  pillClass,
  revealColorsForEntityType,
} from '../../../../src/content/ui/shared/entity-group-style';
import {
  ENTITY_TYPES,
  GROUP_MEMBERS,
  GROUP_NAMES,
  type EntityType,
} from '../../../../src/shared/protocol/entity-types';

describe('entity group styling', () => {
  test('every entity type resolves to a group style key', () => {
    for (const type of ENTITY_TYPES) {
      expect(entityGroupStyleKey(type)).toMatch(/^[a-z-]+$/);
    }
  });

  test('every group has exactly one style key', () => {
    const keys = GROUP_NAMES.map((group) => entityGroupStyleKey(GROUP_MEMBERS[group][0]));
    expect(new Set(keys).size).toBe(GROUP_NAMES.length);
  });

  test.each<[EntityType, string]>([
    ['PERSON', 'identity'],
    ['EMAIL', 'contact'],
    ['CREDIT_CARD', 'financial'],
    ['IP_ADDRESS', 'network'],
    ['LOCATION', 'location'],
    ['PASSWORD', 'password'],
    ['ORGANIZATION', 'organization'],
    ['URL', 'low-signal'],
    ['PROJECT_CODE', 'company-secrets'],
    ['CUSTOM_SECRET', 'company-secrets'],
  ])('styles %s as the %s group', (type, key) => {
    expect(entityGroupStyleKey(type)).toBe(key);
    expect(highlightClass(type)).toBe(`pg-highlight-group-${key}`);
    expect(pillClass(type)).toBe(`pg-pill-group-${key}`);
  });

  test('reveals colours by group, falling back to neutral for unknown keys', () => {
    expect(revealColorsForEntityType('project_code')).toBe(
      REVEAL_COLORS_BY_GROUP['Company Secrets'],
    );
    expect(revealColorsForEntityType('person')).toBe(REVEAL_COLORS_BY_GROUP.Identity);
    expect(revealColorsForEntityType('not-a-type')).toBe(DEFAULT_REVEAL_COLORS);
  });

  test('gives every group a distinct reveal background', () => {
    const backgrounds = GROUP_NAMES.map((group) => REVEAL_COLORS_BY_GROUP[group].background);
    expect(new Set(backgrounds).size).toBe(GROUP_NAMES.length);
    expect(backgrounds).not.toContain(DEFAULT_REVEAL_COLORS.background);
  });
});
