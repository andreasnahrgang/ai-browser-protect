import { readFileSync } from 'fs';
import { join } from 'path';
import { validateManagedPolicy } from '../../src/shared/managed-policy';

const schemaText = readFileSync(join(__dirname, '../../schemas/managed-policy.json'), 'utf8');
const schema = JSON.parse(schemaText) as Record<string, unknown>;

const EXAMPLE_POLICY = {
  enabled: true,
  minConfidence: 0.6,
  sensitivityMode: 'global',
  contextBoost: 0.15,
  contextWindow: 5,
  groupsEnabled: {
    Identity: true,
    Contact: true,
    Financial: true,
    Network: true,
    Location: true,
    Password: true,
    Organization: true,
    'Low-signal': false,
  },
  localAiUnloadTimeoutMs: 600000,
  defaultReplacementMode: 'placeholder',
  companySecrets: {
    enabled: true,
    syncIntervalMinutes: 60,
    fallbackToCache: true,
    maxCacheAgeHours: 168,
    rules: [
      {
        id: '550e8400-e29b-41d4-a716-446655440000',
        pattern: 'PRJ-[A-Z]{3}',
        entityType: 'PROJECT_CODE',
        replacementTemplate: 'ANON_PROJECT_$1',
        priority: 150,
        enabled: true,
        source: 'intune',
        version: 1,
      },
    ],
  },
};

/**
 * Chrome validates managed storage schemas with a restricted parser
 * (components/policy/core/common/schema.cc). These are the only attributes it
 * accepts per type. Anything else makes Chrome reject the whole schema, which
 * looks like "the policy is ignored" at runtime.
 */
const CHROME_ALLOWED_ATTRIBUTES: Record<string, Set<string>> = {
  array: new Set(['description', 'id', 'items', 'sensitiveValue', 'title', 'type']),
  boolean: new Set(['description', 'id', 'sensitiveValue', 'title', 'type']),
  integer: new Set(['description', 'enum', 'id', 'maximum', 'minimum', 'sensitiveValue', 'title', 'type']),
  number: new Set(['description', 'id', 'sensitiveValue', 'title', 'type']),
  object: new Set([
    'additionalProperties',
    'description',
    'id',
    'patternProperties',
    'properties',
    'required',
    'sensitiveValue',
    'title',
    'type',
  ]),
  string: new Set(['description', 'enum', 'id', 'pattern', 'sensitiveValue', 'title', 'type']),
};

function validateChromeSchema(node: unknown, path: string, errors: string[]): void {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) {
    errors.push(`${path}: must be an object`);
    return;
  }
  const schemaNode = node as Record<string, unknown>;
  const type = schemaNode.type;

  if (typeof type !== 'string') {
    errors.push(`${path}: type must be a string`);
    return;
  }
  const allowed = CHROME_ALLOWED_ATTRIBUTES[type];
  if (!allowed) {
    errors.push(`${path}: unknown type "${type}"`);
    return;
  }
  for (const key of Object.keys(schemaNode)) {
    if (!allowed.has(key)) errors.push(`${path}: attribute "${key}" is not allowed for type "${type}"`);
  }

  if (schemaNode.enum !== undefined) {
    if (!Array.isArray(schemaNode.enum)) {
      errors.push(`${path}: enum must be an array`);
    } else if (type !== 'string' && type !== 'integer') {
      errors.push(`${path}: enum is only allowed for string or integer`);
    } else {
      for (const item of schemaNode.enum) {
        const matches = type === 'string' ? typeof item === 'string' : Number.isInteger(item);
        if (!matches) errors.push(`${path}: enum item ${JSON.stringify(item)} does not match ${type}`);
      }
    }
  }

  if (schemaNode.items !== undefined) {
    if (type !== 'array') errors.push(`${path}: items is only allowed for array`);
    else validateChromeSchema(schemaNode.items, `${path}.items`, errors);
  }

  if (schemaNode.properties !== undefined) {
    if (type !== 'object') errors.push(`${path}: properties is only allowed for object`);
    else {
      for (const [key, value] of Object.entries(schemaNode.properties as Record<string, unknown>)) {
        validateChromeSchema(value, `${path}.properties.${key}`, errors);
      }
    }
  }

  if (schemaNode.additionalProperties !== undefined) {
    if (typeof schemaNode.additionalProperties === 'boolean'
      || schemaNode.additionalProperties === null
      || Array.isArray(schemaNode.additionalProperties)
      || typeof schemaNode.additionalProperties !== 'object') {
      errors.push(`${path}: additionalProperties must be a schema object`);
    } else {
      validateChromeSchema(schemaNode.additionalProperties, `${path}.additionalProperties`, errors);
    }
  }

  if (schemaNode.required !== undefined) {
    if (
      !Array.isArray(schemaNode.required) ||
      schemaNode.required.some((entry) => typeof entry !== 'string')
    ) {
      errors.push(`${path}: required must be an array of strings`);
    }
  }

  for (const bound of ['minimum', 'maximum']) {
    if (schemaNode[bound] !== undefined && type !== 'integer') {
      errors.push(`${path}: ${bound} is only allowed for integer`);
    }
  }
}

describe('managed policy schema', () => {
  test('uses only the attribute subset Chrome accepts', () => {
    const errors: string[] = [];
    validateChromeSchema(schema, '$', errors);

    expect(errors).toEqual([]);
  });

  test('is a root-level schema without the non-standard wrapper', () => {
    expect(schema.type).toBe('object');
    expect(schema.schema).toBeUndefined();
    expect(schema.properties).toBeTruthy();
  });

  test('does not use keywords Chrome rejects', () => {
    expect(schemaText).not.toContain('"locked"');
    expect(schemaText).not.toContain('"default"');
    expect(schemaText).not.toContain('"minLength"');
    expect(schemaText).not.toContain('"maxLength"');
  });

  test('covers the settings surface added in P0-03', () => {
    expect(Object.keys(schema.properties as Record<string, unknown>)).toEqual(
      expect.arrayContaining([
        'enabled',
        'sensitivityMode',
        'contextBoost',
        'contextWindow',
        'groupsEnabled',
        'localAiUnloadTimeoutMs',
        'companySecrets',
      ])
    );
  });

  test('allows inline company rules', () => {
    const companySecrets = (schema.properties as Record<string, any>).companySecrets;
    expect(companySecrets.properties.rules.type).toBe('array');
  });

  test('exposes the typing review mode as the four allowed values', () => {
    const typingReview = (schema.properties as Record<string, any>).typingReview;
    expect(typingReview.type).toBe('string');
    expect(typingReview.enum).toEqual(['off', 'assistive', 'warn', 'block']);
  });

  test('keeps SIEM credentials host-local and closes the siem block strictly', () => {
    const siem = (schema.properties as Record<string, any>).siem;
    expect(Object.keys(siem.properties).sort()).toEqual(['authMode', 'enabled']);
    expect(siem.properties.enabled.type).toBe('boolean');
    expect(siem.properties.authMode.type).toBe('string');
    expect(siem.properties.authMode.enum).toEqual(['bearer', 'mtls']);
    expect(siem.properties.endpoint).toBeUndefined();
    expect(siem.properties.authToken).toBeUndefined();
    expect(siem.additionalProperties).toBeUndefined();
  });

  test('expresses the Local AI timeout as integer enum because Chrome has no null type', () => {
    const timeout = (schema.properties as Record<string, any>).localAiUnloadTimeoutMs;

    expect(timeout.type).toBe('integer');
    expect(timeout.enum).toEqual([60000, 300000, 600000, 1800000]);
    expect(timeout.enum).not.toContain(null);
  });

  test('validates a representative policy', () => {
    expect(validateManagedPolicy(EXAMPLE_POLICY).errors).toEqual([]);
  });

  test('rejects a policy that violates the documented ranges', () => {
    expect(validateManagedPolicy({ ...EXAMPLE_POLICY, minConfidence: 4 }).errors).toEqual([
      'Invalid value for policy key "minConfidence".',
    ]);
  });
});
