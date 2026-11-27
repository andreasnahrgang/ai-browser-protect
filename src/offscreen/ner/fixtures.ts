import { byteLength } from '../../shared/text-offsets';
import type { EntityType, NerProvider, PiiSpan } from './types';
import { throwIfAborted } from './errors';

interface FixtureEntity {
  text: string;
  entityType: EntityType;
  score: number;
}

const FIXTURE_ENTITIES: readonly FixtureEntity[] = [
  { text: 'Ada Lovelace', entityType: 'PERSON', score: 0.92 },
  { text: 'David Smith', entityType: 'PERSON', score: 0.92 },
  { text: 'Anna Müller', entityType: 'PERSON', score: 0.92 },
  { text: 'Acme Corp', entityType: 'ORGANIZATION', score: 0.90 },
  { text: 'Beispiel GmbH', entityType: 'ORGANIZATION', score: 0.90 },
  { text: 'Berlin', entityType: 'LOCATION', score: 0.88 },
  { text: 'München', entityType: 'LOCATION', score: 0.88 },
  { text: '42 Cedar St', entityType: 'ADDRESS', score: 0.91 },
  { text: 'https://portal.example/private', entityType: 'URL', score: 0.94 },
  { text: 'alice_admin', entityType: 'USERNAME', score: 0.89 },
  { text: 'correct-horse', entityType: 'PASSWORD', score: 0.87 },
  { text: '1234567890', entityType: 'BANK_ACCOUNT', score: 0.86 },
];

function fixtureSpan(originalText: string, fixture: FixtureEntity, startIndex: number): PiiSpan {
  const start = byteLength(originalText.slice(0, startIndex));
  const end = start + byteLength(fixture.text);
  return {
    start,
    end,
    entity_type: fixture.entityType,
    score: fixture.score,
    text: fixture.text,
    source: 'ner',
  };
}

export function createFixtureNerProvider(): NerProvider {
  return {
    mode: 'fixture',
    async detect(text: string, signal?: AbortSignal): Promise<PiiSpan[]> {
      throwIfAborted(signal);
      const spans: PiiSpan[] = [];

      for (const fixture of FIXTURE_ENTITIES) {
        throwIfAborted(signal);
        let searchFrom = 0;
        while (searchFrom < text.length) {
          throwIfAborted(signal);
          const startIndex = text.indexOf(fixture.text, searchFrom);
          if (startIndex === -1) break;

          spans.push(fixtureSpan(text, fixture, startIndex));
          searchFrom = startIndex + fixture.text.length;
        }
      }

      return spans.sort((a, b) => a.start - b.start);
    },
  };
}
