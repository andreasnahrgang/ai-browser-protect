import { resolveText } from '../../src/shared/placeholder-resolver';
import { EntityMap } from '../../src/shared/entity-map';
import type { PiiSpan } from '../../src/shared/message-types';

function makeSpan(entityType: string, text: string): PiiSpan {
  return {
    start: 0,
    end: text.length,
    entity_type: entityType as any,
    score: 0.9,
    text,
    source: 'regex',
  };
}

describe('resolveText — strictOnly', () => {
  test('tolerates a mangled variant without strictOnly', () => {
    const map = new EntityMap();
    map.add(makeSpan('PERSON', 'David'));

    const { matches } = resolveText('[PERSON 1]', map);
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      matchText: '[PERSON 1]',
      originalText: 'David',
      kind: 'placeholder',
    });
  });

  test('matches a strict key only in its exact stored form', () => {
    const map = new EntityMap();
    map.add(makeSpan('PERSON', 'David'));
    const strictOnly = new Set(['[PERSON_1]']);

    expect(resolveText('[PERSON 1]', map, { strictOnly }).matches).toHaveLength(0);
    expect(resolveText('[person_1]', map, { strictOnly }).matches).toHaveLength(0);

    const exact = resolveText('Hi [PERSON_1]!', map, { strictOnly });
    expect(exact.matches).toHaveLength(1);
    expect(exact.matches[0]).toMatchObject({
      matchText: '[PERSON_1]',
      originalText: 'David',
      styleKey: 'person',
      kind: 'placeholder',
    });
    expect(exact.deAnonText).toBe('Hi David!');
  });

  test('replaces every exact occurrence of a strict key', () => {
    const map = new EntityMap();
    map.add(makeSpan('PERSON', 'David'));

    const { matches, deAnonText } = resolveText(
      '[PERSON_1] and [PERSON_1]',
      map,
      { strictOnly: new Set(['[PERSON_1]']) },
    );
    expect(matches.map((m) => m.start)).toEqual([0, 15]);
    expect(deAnonText).toBe('David and David');
  });

  test('leaves other placeholders tolerant when only one key is strict', () => {
    const map = new EntityMap();
    map.add(makeSpan('PERSON', 'David'));
    map.add(makeSpan('EMAIL', 'a@x.com'));

    const { matches } = resolveText('[PERSON 1] / [EMAIL 1]', map, {
      strictOnly: new Set(['[PERSON_1]']),
    });
    expect(matches.map((m) => m.originalText)).toEqual(['a@x.com']);
  });

  test('does not affect synthetic keys', () => {
    const map = new EntityMap();
    map.addExternal('Jordan Park', 'Jordan Park');

    const { matches } = resolveText('Ask Jordan Park.', map, {
      strictOnly: new Set(['Jordan Park']),
    });
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      matchText: 'Jordan Park',
      originalText: 'Jordan Park',
      kind: 'synthetic',
    });
  });

  test('unknown strict keys are ignored', () => {
    const map = new EntityMap();
    map.add(makeSpan('PERSON', 'David'));

    const { matches } = resolveText('[PERSON 1]', map, {
      strictOnly: new Set(['[EMAIL_9]']),
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].originalText).toBe('David');
  });
});
