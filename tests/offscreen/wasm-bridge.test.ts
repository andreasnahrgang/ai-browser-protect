// The WASM bridge validates every returned span against the
// PiiSpan contract before the cast. The Rust module serializes
// byte-offset spans (crate/src/types.rs), lowercased detection sources, and
// SCREAMING_SNAKE_CASE entity types — malformed or corrupted output must fail
// closed instead of flowing into vault/storage/observers unchecked.

import { basename, join } from 'node:path';

import type { WasmModule } from '../../src/offscreen/wasm-bridge';
import type { PiiSpan } from '../../src/shared/protocol/message-types';
import {
  detectPii,
  describeSpanProblem,
  ensureWasm,
  isWasmLoaded,
  setWasmAssetUrlResolverForTests,
  setWasmModuleForTests,
  updateCompanyRules,
  WasmBridgeError,
} from '../../src/offscreen/wasm-bridge';

const TEXT = 'Contact Jordan Park at jordan.park@example.com by 15.01.1990.';

async function captureRejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((err: unknown) => err);
}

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
    detect_pii: () => spansJson,
    detect_pii_with_external_spans: () => spansJson,
    update_company_rules: () => '{"accepted":0,"rejected":[]}',
  };
}

function fakeRulesModule(reportJson: string): WasmModule {
  return { ...fakeModule('[]'), update_company_rules: () => reportJson };
}

afterEach(() => {
  setWasmModuleForTests(null);
});

describe('company-rules report validation', () => {
  async function expectMalformedOutput(promise: Promise<unknown>, message: RegExp): Promise<void> {
    const err = await captureRejection(promise);
    expect(err).toBeInstanceOf(WasmBridgeError);
    expect((err as WasmBridgeError).kind).toBe('malformed-output');
    expect((err as Error).message).toMatch(message);
  }

  test('a well-formed report passes through unchanged', async () => {
    const report = {
      accepted: 1,
      rejected: [{ index: 1, pattern: '(unclosed', reason: 'invalid regex' }],
    };
    setWasmModuleForTests(fakeRulesModule(JSON.stringify(report)));
    await expect(updateCompanyRules([])).resolves.toEqual(report);
  });

  test('an error report passes through unchanged', async () => {
    const report = { accepted: 0, rejected: [], error: 'submitted payload was not an array' };
    setWasmModuleForTests(fakeRulesModule(JSON.stringify(report)));
    await expect(updateCompanyRules([])).resolves.toEqual(report);
  });

  test('an unrecognized rejection reason is normalized instead of failing the report', async () => {
    const report = {
      accepted: 0,
      rejected: [{ index: 0, pattern: 'BLUE-\\d+', reason: 'quota exceeded' }],
    };
    setWasmModuleForTests(fakeRulesModule(JSON.stringify(report)));
    await expect(updateCompanyRules([])).resolves.toEqual({
      accepted: 0,
      rejected: [{ index: 0, pattern: 'BLUE-\\d+', reason: 'unknown' }],
    });
  });

  const malformedReports: Array<[string, unknown]> = [
    ['accepted is not an integer', { accepted: 1.5, rejected: [] }],
    ['accepted is negative', { accepted: -1, rejected: [] }],
    ['error is not a string', { accepted: 0, rejected: [], error: 7 }],
    ['rejected is not an array', { accepted: 0, rejected: {} }],
    ['a rejected entry is not an object', { accepted: 0, rejected: [42] }],
    [
      'a rejected index is not an integer',
      { accepted: 0, rejected: [{ index: '1', pattern: 'x', reason: 'y' }] },
    ],
    [
      'a rejected index is negative',
      { accepted: 0, rejected: [{ index: -1, pattern: 'x', reason: 'y' }] },
    ],
    [
      'a rejected pattern is not a string',
      { accepted: 0, rejected: [{ index: 0, pattern: 1, reason: 'y' }] },
    ],
    ['a rejected reason is missing', { accepted: 0, rejected: [{ index: 0, pattern: 'x' }] }],
  ];

  test.each(malformedReports)('fails closed when %s', async (_label, report) => {
    setWasmModuleForTests(fakeRulesModule(JSON.stringify(report)));
    await expectMalformedOutput(
      updateCompanyRules([]),
      /^WASM returned a malformed company-rules report$/,
    );
  });

  test('unparseable JSON fails through the same typed error', async () => {
    setWasmModuleForTests(fakeRulesModule('not json'));
    const err = await captureRejection(updateCompanyRules([]));

    expect(err).toBeInstanceOf(WasmBridgeError);
    expect((err as WasmBridgeError).kind).toBe('malformed-output');
    // The parser message is the only clue about what broke; "unparseable JSON"
    // on its own would say nothing about the input or the position.
    expect((err as Error).message).toMatch(/^WASM returned unparseable company-rules JSON: /);
    expect((err as Error).cause).toBeInstanceOf(SyntaxError);
  });
});

describe('per-span bridge validation', () => {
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

  test('a failed run from the module rejects instead of looking like an empty scan', async () => {
    setWasmModuleForTests(
      fakeModule('{"error":"invalid external spans JSON: expected value at line 1"}'),
    );
    const err = await captureRejection(detectPii(TEXT, undefined));
    expect(err).toBeInstanceOf(WasmBridgeError);
    expect((err as WasmBridgeError).kind).toBe('malformed-output');
    expect((err as Error).message).toBe(
      'WASM pipeline failed: invalid external spans JSON: expected value at line 1',
    );
  });

  test('unparseable spans JSON names the WASM boundary', async () => {
    setWasmModuleForTests(fakeModule('not json at all'));
    await expect(detectPii(TEXT, undefined)).rejects.toThrow(
      /^WASM pipeline returned unparseable spans JSON: /,
    );
  });

  test('span contract failures use the typed boundary error', async () => {
    setWasmModuleForTests(fakeModule(JSON.stringify([validSpan({ score: 2 })])));
    const err = await captureRejection(detectPii(TEXT, undefined));
    expect(err).toBeInstanceOf(WasmBridgeError);
    expect((err as WasmBridgeError).kind).toBe('malformed-output');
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

describe('module initialization', () => {
  const fixtureDir = join(__dirname, '..', 'fixtures', 'wasm');
  const missingDir = join(__dirname, '..', 'fixtures', 'wasm-missing');

  function resolverFor(dir: string) {
    return jest.fn((assetPath: string) => join(dir, basename(assetPath)));
  }

  afterEach(() => {
    setWasmAssetUrlResolverForTests(null);
  });

  test('a failed load rejects, clears the cached attempt, and retries', async () => {
    const resolver = resolverFor(missingDir);
    setWasmAssetUrlResolverForTests(resolver);

    await expect(ensureWasm()).rejects.toThrow();
    expect(isWasmLoaded()).toBe(false);
    const attemptsAfterFailure = resolver.mock.calls.length;

    await expect(ensureWasm()).rejects.toThrow();
    expect(resolver.mock.calls.length).toBeGreaterThan(attemptsAfterFailure);
  });

  test('detectPii and updateCompanyRules translate load failures into initialization errors', async () => {
    setWasmAssetUrlResolverForTests(resolverFor(missingDir));

    const detectError = await captureRejection(detectPii(TEXT));
    expect(detectError).toBeInstanceOf(WasmBridgeError);
    expect((detectError as WasmBridgeError).kind).toBe('initialization');
    expect((detectError as Error).message).toMatch(/^WASM module failed to initialize: /);
    expect((detectError as Error).cause).toBeDefined();
    expect(isWasmLoaded()).toBe(false);

    const rulesError = await captureRejection(updateCompanyRules([]));
    expect(rulesError).toBeInstanceOf(WasmBridgeError);
    expect((rulesError as WasmBridgeError).kind).toBe('initialization');
    expect((rulesError as Error).cause).toBeDefined();
  });

  test('concurrent callers share one initialization and then use the loaded module', async () => {
    const resolver = resolverFor(fixtureDir);
    setWasmAssetUrlResolverForTests(resolver);

    await Promise.all([ensureWasm(), ensureWasm()]);

    expect(isWasmLoaded()).toBe(true);
    // One glue import plus one wasm asset path; a second init would double it.
    expect(resolver).toHaveBeenCalledTimes(2);
    await expect(detectPii(TEXT)).resolves.toEqual([]);
    await expect(updateCompanyRules([])).resolves.toEqual({ accepted: 0, rejected: [] });
  });
});
