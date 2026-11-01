// Phase R2.3: the WASM bridge validates every returned span against the
// PiiSpan contract before the cast. The Rust module serializes
// byte-offset spans (crate/src/types.rs), lowercased detection sources, and
// SCREAMING_SNAKE_CASE entity types — malformed or corrupted output must fail
// closed instead of flowing into vault/storage/observers unchecked.

import type { WasmModule } from '../../src/offscreen/wasm-bridge';
import type { PiiSpan } from '../../src/shared/message-types';
import {
  detectPii,
  describeSpanProblem,
  setWasmModuleForTests,
} from '../../src/offscreen/wasm-bridge';

const TEXT = 'Contact Jordan Park at jordan.park@example.com by 15.01.1990.';

function validSpan(overrides: Partial<Record<keyof PiiSpan, unknown>> = {}): PiiSpan {
  return {
    start: 8,
    end: 19,
    entity_type: 'PERSON',
    score: 0.9,
    text: 'Jordan Park',
    source: 'regex',
    ...overrides,
  } as PiiSpan;
}

function fakeModule(spansJson: string): WasmModule {
  return {
    init: () => undefined,
    detect_pii: () => spansJson,
    detect_pii_with_external_spans: () => spansJson,
    default_config: () => '{}',
    update_company_rules: () => '{"accepted":0,"rejected":[]}',
  };
}

afterEach(() => {
  setWasmModuleForTests(null);
});

describe('per-span bridge validation (Phase R2.3)', () => {
  test('a well-formed result passes through unchanged', async () => {
    const spans = [validSpan(), validSpan({ source: 'ner', nerRawLabel: 'ENAME shaved' })];
    setWasmModuleForTests(fakeModule(JSON.stringify(spans)));
    await expect(detectPii(TEXT, undefined)).resolves.toStrictEqual(spans);
  });

  test('an empty result is valid', async () => {
    setWasmModuleForTests(fakeModule('[]'));
    await expect(detectPii(TEXT, undefined)).resolves.toEqual([]);
  });

  test('a non-array payload rejects before validation runs', async () => {
    setWasmModuleForTests(fakeModule('{"spans":[]}'));
    await expect(detectPii(TEXT, undefined)).rejects.toThrow(
      'WASM pipeline returned a malformed spans payload',
    );
  });

  const malformedCases: [string, unknown][] = [
    ['span is not an object', 42],
    ['start is not a non-negative integer', validSpan({ start: -1 })],
    ['start is not a non-negative integer', validSpan({ start: 8.5 })],
    ['end is not a non-negative integer', validSpan({ end: '19' })],
    ['offsets are not ordered', validSpan({ start: 19, end: 8 })],
    ['offsets are not ordered', validSpan({ start: 15, end: 15 })],
    ['exceeds the input byte length', validSpan({ end: 1_000 })],
    ['unknown entity_type', validSpan({ entity_type: 'SHAKESPEARE_QUOTE' })],
    ['score is not a finite number in [0, 1]', validSpan({ score: 1.5 })],
    ['score is not a finite number in [0, 1]', validSpan({ score: -0.2 })],
    ['score is not a finite number in [0, 1]', validSpan({ score: NaN })],
    ['text is not a string', validSpan({ text: 11 })],
    ['unknown source', validSpan({ source: 'company-secret' })],
    ['inCodeBlock is present but not a boolean', validSpan({ inCodeBlock: 'yes' })],
    ['nerRawLabel is present but not a string', validSpan({ nerRawLabel: 3 })],
  ];

  test.each(malformedCases)('fails closed on invalid span: %s', async (_problem, badSpan) => {
    setWasmModuleForTests(fakeModule(JSON.stringify([validSpan(), badSpan, validSpan()])));
    await expect(detectPii(TEXT, undefined)).rejects.toThrow(/malformed span\(s\)/);
  });

  test('the failure names the failing span index and problem', async () => {
    setWasmModuleForTests(fakeModule(JSON.stringify([validSpan(), validSpan({ score: 2 })])));
    await expect(detectPii(TEXT, undefined)).rejects.toThrow(/#1: score is not a finite number/);
  });

  test('describeSpanProblem reports null for valid spans', () => {
    // Byte offsets equal the char offsets for pure-ASCII text.
    expect(describeSpanProblem(validSpan({ start: 0, end: TEXT.length }), TEXT.length)).toBe(null);
    expect(describeSpanProblem(validSpan(), TEXT.length)).toBe(null);
  });

  test('byte-offset end may exceed the character length of multibyte text', () => {
    // The emoji is 4 UTF-8 bytes but 1 UTF-16 code unit — a span directly
    // after it uses BYTE offsets (crate/src/types.rs), so end can exceed the
    // JS string index. Validation anchors at the byte length, not .length.
    const emojiByteLength = new TextEncoder().encode('\u{1F600}').length;
    expect(emojiByteLength).toBe(4);
    expect('\u{1F600}'.length).toBe(2); // UTF-16 surrogate pair
    expect(describeSpanProblem(validSpan({ start: 2, end: 6 }), 9)).toBe(null);
  });

  test('the external-span entry point validates the pipeline output too', async () => {
    // detect_pii_with_external_spans receives the NER spans and returns the
    // merged result — the merged output takes the same validation.
    const external = validSpan({ source: 'ner', nerRawLabel: 'B-PERSON' });
    const module: WasmModule = {
      ...fakeModule('[]'),
      detect_pii_with_external_spans: (_text, _config, externalSpansJson: string) => {
        expect(externalSpansJson).toContain('"source":"ner"');
        return JSON.stringify([external, validSpan({ score: 9 })]);
      },
    };
    setWasmModuleForTests(module);
    await expect(detectPii(TEXT, undefined, [external])).rejects.toThrow(
      /#1: score is not a finite number/,
    );
  });
});
