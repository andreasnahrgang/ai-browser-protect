import type { PiiSpan } from '../../src/shared/message-types';
import { redactedPasteText } from '../../vs-plugin/src/paste';

const EMAIL = 'max.mustermann@example.com';
const IBAN = 'DE89 3704 0044 0532 0130 00';

function span(text: string, entity: PiiSpan['entity_type'], at: number): PiiSpan {
  return {
    start: at,
    end: at + text.length,
    entity_type: entity,
    score: 0.95,
    text,
    source: 'regex',
  };
}

describe('paste redaction', () => {
  const text = `Kontakt ${EMAIL}, Konto ${IBAN}, wieder ${EMAIL}.`;
  const spans = [
    span(EMAIL, 'EMAIL', text.indexOf(EMAIL)),
    span(IBAN, 'IBAN', text.indexOf(IBAN)),
    span(EMAIL, 'EMAIL', text.lastIndexOf(EMAIL)),
  ];
  const units = spans.map((item) => ({ start: item.start, end: item.end }));

  test('replaces every finding with typed placeholders', () => {
    const result = redactedPasteText(text, spans, units);

    expect(result.replaced).toBe(3);
    expect(result.text).toBe(
      'Kontakt [EMAIL_1], Konto [IBAN_1], wieder [EMAIL_1].'
    );
  });

  test('never carries the original values in the edit content or metadata', () => {
    const result = redactedPasteText(text, spans, units);
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain(EMAIL);
    expect(serialized).not.toContain(IBAN);
  });

  test('skips overlapping and empty spans instead of corrupting the text', () => {
    const overlapping = [
      span(EMAIL, 'EMAIL', 0),
      span(EMAIL, 'EMAIL', 5),
    ];
    const result = redactedPasteText(EMAIL, overlapping, [
      { start: 0, end: EMAIL.length },
      { start: 5, end: EMAIL.length },
    ]);

    expect(result).toEqual({ text: '[EMAIL_1]', replaced: 1 });
    expect(redactedPasteText('clean', [], [])).toEqual({ text: 'clean', replaced: 0 });
  });
});
