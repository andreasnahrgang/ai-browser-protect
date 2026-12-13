import { afterEach, describe, expect, it } from '@jest/globals';

import {
  detectWithOptionalNer,
  mergeSpans,
  resetNerProviderForTests,
} from '../../mcp-server/src/detector';
import type { PiiSpan } from '../../src/shared/message-types';

const REGEX_ONLY = { ner_enabled: false, ner_provider: 'off' } as const;

afterEach(() => {
  delete process.env.PG_MCP_NER;
  resetNerProviderForTests();
});

describe('optional MCP NER', () => {
  it('keeps regex spans when NER is disabled', async () => {
    const spans = await detectWithOptionalNer('Kontakt: max@example.com', REGEX_ONLY);
    expect(spans.map((span) => span.entity_type)).toEqual(['EMAIL']);
  });

  it('adds fixture NER spans when configured', async () => {
    process.env.PG_MCP_NER = 'fixture';
    const spans = await detectWithOptionalNer(
      'Anna Müller schreibt an max@example.com',
      REGEX_ONLY
    );
    const types = spans.map((span) => span.entity_type);
    expect(types).toContain('PERSON');
    expect(types).toContain('EMAIL');
  });

  it('drops NER spans that overlap regex spans', () => {
    const regex: PiiSpan[] = [
      { entity_type: 'EMAIL', start: 0, end: 5, score: 1, source: 'regex', text: 'a@b.c' },
    ];
    const ner: PiiSpan[] = [
      { entity_type: 'PERSON', start: 2, end: 8, score: 1, source: 'ner', text: 'Anna' },
      { entity_type: 'LOCATION', start: 10, end: 12, score: 1, source: 'ner', text: 'ab' },
    ];

    expect(mergeSpans(regex, ner).map((span) => span.entity_type)).toEqual([
      'EMAIL',
      'LOCATION',
    ]);
  });
});
