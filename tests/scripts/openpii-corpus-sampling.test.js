const {
  selectCoverageSample,
  summarizeSample,
} = require('../../scripts/openpii-corpus-sampling');

function example(id, language, text, entityTypes, sourceRow = 0) {
  return {
    id,
    language,
    text,
    goldSpans: entityTypes.map((entity_type) => ({ entity_type })),
    source: { sourceFile: 'fixture.jsonl', sourceRow },
  };
}

describe('OpenPII corpus coverage sampling', () => {
  test('deterministically reserves negative, misc, and supported examples', () => {
    const examples = [
      example('negative-en', 'en', 'short negative', [], 1),
      example('misc-de', 'de', 'short misc', ['MISC'], 2),
      example('person-en', 'en', 'short person', ['PERSON'], 3),
      example('email-de', 'de', 'short email', ['EMAIL'], 4),
    ];

    const sampled = selectCoverageSample(examples, {
      limit: 4,
      negativeTarget: 1,
      miscTarget: 1,
    });

    expect(sampled.map((item) => item.id)).toEqual([
      'misc-de',
      'email-de',
      'negative-en',
      'person-en',
    ]);
  });

  test('summarizes selection while preserving bucket metadata', () => {
    const examples = [
      example('negative-en', 'en', 'short negative', [], 1),
      example('misc-de', 'de', 'x'.repeat(200), ['MISC'], 2),
    ];

    expect(
      summarizeSample(examples, {
        strategy: 'coverage',
        limit: 2,
        negativeTarget: 1,
        miscTarget: 1,
      })
    ).toEqual({
      strategy: 'coverage',
      targetExamples: 2,
      negativeTarget: 1,
      miscTarget: 1,
      lengthBuckets: [
        { id: 'short', maxChars: 120 },
        { id: 'medium', maxChars: 260 },
        { id: 'long', maxChars: null },
      ],
      byLanguage: { en: 1, de: 1 },
      byLengthBucket: { short: 1, medium: 1 },
      byEntityType: { MISC: 1 },
      negativeExamples: 1,
      miscExamples: 1,
    });
  });
});
