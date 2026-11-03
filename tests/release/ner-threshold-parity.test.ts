// Rust is the authoritative NER threshold filter, but the model-specific TS
// gates run first and decide what even reaches it. If Rust becomes stricter
// than the TS profile that admitted a span, the span vanishes silently at the
// WASM boundary. This test reads the Rust table out of the source and pins it
// to the most permissive value across the TS profiles, so tuning one side
// without the other fails here instead of in a detection result.

import { readFileSync } from 'fs';
import { resolve } from 'path';

import type { EntityType } from '../../src/shared/protocol/entity-types';
import {
  NER_THRESHOLDS_BY_MODEL,
  NER_THRESHOLD_BY_ENTITY_TYPE,
} from '../../src/offscreen/ner-labels';

const ROOT = resolve(__dirname, '..', '..');
const PIPELINE_SOURCE = readFileSync(resolve(ROOT, 'crate', 'src', 'pipeline.rs'), 'utf8');

function camelToScreamingSnake(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
}

function rustNerThresholds(source: string): Record<string, number> {
  const start = source.indexOf('fn ner_min_confidence');
  if (start === -1) throw new Error('crate/src/pipeline.rs no longer defines ner_min_confidence');
  const end = source.indexOf('\n}', start);
  if (end === -1) throw new Error('Unterminated ner_min_confidence in crate/src/pipeline.rs');
  const body = source.slice(start, end);

  const armPattern =
    /((?:crate::types::EntityType::\w+\s*\|\s*)*crate::types::EntityType::\w+)\s*=>\s*(\d+(?:\.\d+)?)/g;
  const thresholds: Record<string, number> = {};

  for (const arm of body.matchAll(armPattern)) {
    const value = Number(arm[2]);
    for (const variant of arm[1].matchAll(/EntityType::(\w+)/g)) {
      thresholds[camelToScreamingSnake(variant[1])] = value;
    }
  }

  return thresholds;
}

describe('Rust NER threshold parity', () => {
  const rust = rustNerThresholds(PIPELINE_SOURCE);
  const profiles = Object.values(NER_THRESHOLDS_BY_MODEL);

  test('the comment points at the module that now owns the TS tables', () => {
    expect(PIPELINE_SOURCE).toContain('`src/offscreen/ner-labels.ts`');
    expect(PIPELINE_SOURCE).not.toContain('`src/offscreen/ner-provider.ts`');
  });

  test('both tables cover the same entity types', () => {
    expect(Object.keys(rust).sort()).toEqual(Object.keys(NER_THRESHOLD_BY_ENTITY_TYPE).sort());
  });

  test('Rust never rejects a span that any model-specific TS gate admitted', () => {
    for (const [entityType, rustThreshold] of Object.entries(rust)) {
      const thresholds = profiles.map((profile) => profile[entityType as EntityType]);
      expect({ entityType, threshold: rustThreshold }).toEqual({
        entityType,
        threshold: Math.min(...thresholds),
      });
    }
  });
});
