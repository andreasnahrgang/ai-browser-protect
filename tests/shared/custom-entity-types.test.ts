import { effectiveEntityLabel, isValidCustomEntityType } from '../../src/shared/custom-entity-types';
import { placeholder } from '../../src/shared/constants';

describe('custom entity types', () => {
  test('accepts uppercase custom labels and rejects built-ins or malformed values', () => {
    expect(isValidCustomEntityType('EMPLOYEE_ID')).toBe(true);
    expect(isValidCustomEntityType('A1')).toBe(true);
    expect(isValidCustomEntityType('employee_id')).toBe(false);
    expect(isValidCustomEntityType('PERSON')).toBe(false);
    expect(isValidCustomEntityType('A')).toBe(false);
    expect(isValidCustomEntityType('BAD LABEL')).toBe(false);
    expect(isValidCustomEntityType(42)).toBe(false);
  });

  test('uses the custom label for placeholders without changing the entity type', () => {
    const span = {
      entity_type: 'CUSTOM_SECRET' as const,
      custom_entity_type: 'EMPLOYEE_ID',
    };
    expect(effectiveEntityLabel(span)).toBe('EMPLOYEE_ID');
    expect(placeholder(effectiveEntityLabel(span), 3)).toBe('[EMPLOYEE_ID_3]');
    expect(effectiveEntityLabel({ entity_type: 'EMAIL' })).toBe('EMAIL');
  });
});
