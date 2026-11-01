// Phase R3.2: the Rust `regex` crate is the authority for company-secret
// patterns — the JS `RegExp` pre-check is demoted to a warn-only hint.
//
// Why: the two dialects diverge in BOTH directions. Divergence table (the JS
// column is asserted below; the Rust column is what `Regex::new` does in
// crate/src/regex_recognizers.rs and is verified by `cargo test` on a
// toolchain machine — this suite cannot compile Rust):

// | pattern           | JS RegExp                                   | Rust regex crate                    | consequence under the old "skip on JS-invalid" rule        |
// |-------------------|---------------------------------------------|-------------------------------------|------------------------------------------------------------|
// | `ACME-(?=beta)`   | valid (lookahead)                           | rejected (no lookaround support)    | submitted fine; Rust rejected it, JS-side activeRules kept it anyway (silent drift) |
// | `(?<!x)ACME`      | valid (lookbehind)                          | rejected (no lookbehind support)    | same silent drift                                          |
// | `(?P<code>PG\d+)` | SyntaxError (wrong named-group syntax)      | accepted (Rust named-group syntax)  | silently dropped from the push even though the engine could run it |
// | `(?i)acme`        | SyntaxError (inline modifiers unsupported)  | accepted (case-insensitive)         | same over-aggressive drop                                  |
// | `[[:alpha:]]{3}`  | valid — but parses as a LITERAL char set    | accepted — POSIX class (other set)  | both compile, matched sets differ (silent behavioral skew; length-bounded locally, so low risk) |
// | `PG-\d{2,4}`      | valid                                       | accepted                            | submitted fine                                             |
// | `[a-`             | SyntaxError                                 | rejected (invalid regex)            | dropped by JS (correct outcome, wrong authority)           |

// Under R3.2 the pre-check only warns; every structurally valid rule is
// submitted and `applyRuntimeReport` prunes on Rust's authoritative report,
// so the last column stops mattering and the middle column drives behavior.

import { CompanySecretsSync } from '../../src/background/company-secrets-sync';
import type { CompanyRulesUpdateReport, WasmCompanyRule } from '../../src/shared/company-secrets';

const SYNC_LOG_KEY = 'companySecretsSyncLog';
const NATIVE_HOST = 'com.privacyguardrail.secrets';

type Store = Record<string, unknown>;

let store: Store;

function rule(
  overrides: Partial<Record<string, unknown>> & { id?: string },
): Record<string, unknown> {
  return {
    id: 'rule-1',
    pattern: 'PG-\\d{4}',
    entityType: 'PROJECT_CODE',
    replacementTemplate: '[PROJECT]',
    priority: 10,
    enabled: true,
    ...overrides,
  };
}

function wasmRule(pattern: string, overrides: Partial<WasmCompanyRule> = {}): WasmCompanyRule {
  return {
    pattern,
    entity_type: 'PROJECT_CODE',
    replacement: '[PROJECT]',
    priority: 10,
    source: 'company-secret',
    ...overrides,
  };
}

async function createSync(
  nativeRules: unknown[],
  sendNativeError?: unknown,
): Promise<CompanySecretsSync> {
  const sync = new CompanySecretsSync();
  (chrome.runtime.sendNativeMessage as jest.Mock).mockImplementation(
    (_host: string, _message: unknown) => {
      if (sendNativeError !== undefined) return Promise.reject(sendNativeError);
      return Promise.resolve({ success: true, rules: nativeRules });
    },
  );
  return sync;
}

beforeEach(() => {
  jest.resetModules();
  store = {};
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
        set: jest.fn(async (value: Store) => {
          Object.assign(store, value);
        }),
        remove: jest.fn(async (key: string) => {
          delete store[key];
        }),
      },
      managed: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
      },
      sync: {
        get: jest.fn(async (key: string) => ({ [key]: store[key] })),
      },
    },
    runtime: {
      sendNativeMessage: jest.fn(),
    },
    alarms: {
      create: jest.fn(),
    },
  };
});

describe('company secret sync submits, JS RegExp is a hint only (R3.2)', () => {
  const dialectCases: Array<{
    name: string;
    pattern: string;
    jsRegExp: 'valid' | 'invalid';
    note: string;
  }> = [
    {
      name: 'JS lookahead — JS-valid, Rust-invalid (semantic-only divergence)',
      pattern: 'ACME-(?=beta)',
      jsRegExp: 'valid',
      note: 'the regex crate has no lookaround support',
    },
    {
      name: 'Rust named group — JS-invalid, Rust-valid',
      pattern: '(?P<code>PG-\\d+)',
      jsRegExp: 'invalid',
      note: 'JS only accepts (?<code>…)',
    },
    {
      name: 'Rust inline flag — JS-invalid, Rust-valid',
      pattern: '(?i)acme-secret',
      jsRegExp: 'invalid',
      note: 'JS RegExp has no inline modifier grammar',
    },
    {
      name: 'POSIX class — compiles in both engines with different meanings',
      pattern: '[[:alpha:]]{3}-\\d{2}',
      jsRegExp: 'valid',
      note: 'JS reads a character set over [ : a l p h; Rust reads the POSIX alpha class — a silent semantic skew, harmless only because the outcome is a narrower/wider detection, not a crash',
    },
    {
      name: 'ordinary pattern both engines accept',
      pattern: 'PG-\\d{2,4}',
      jsRegExp: 'valid',
      note: 'baseline',
    },
  ];

  test.each(dialectCases)(
    '$name is submitted despite the JS verdict ($jsRegExp)',
    async ({ pattern, jsRegExp }) => {
      // Guard the table's JS column stays truthful (e.g. a Node grammar change
      // would otherwise flip rows 2–3 silently).
      let jsRegExpThrew = false;
      try {
        new RegExp(pattern);
      } catch {
        jsRegExpThrew = true;
      }
      expect(jsRegExpThrew).toBe(jsRegExp === 'invalid');

      const sync = await createSync([rule({ id: 'row', pattern })]);
      await sync.initialize();
      expect(sync.getActiveRules().map((r) => r.pattern)).toEqual([pattern]);
    },
  );

  test('a JS-invalid pattern only logs a hint and is still counted as submitted', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([rule({ id: 'inline-flag', pattern: '(?i)acme-secret' })]);
      await sync.initialize();
      const result = JSON.parse(JSON.stringify(store[SYNC_LOG_KEY] as unknown[]))[0] as Record<
        string,
        unknown
      >;
      expect(result.rulesApplied).toBe(1);
      expect(result.rulesSkipped).toBe(0);
      expect(consoleWarn).toHaveBeenCalledWith(
        expect.stringContaining('[CompanySecrets] JS-side hint'),
      );
    } finally {
      consoleWarn.mockRestore();
    }
  });

  test('structural skips still apply locally (disabled/empty/over-length/unsupported type)', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([
        rule({ id: 'off', enabled: false }),
        rule({ id: 'empty', pattern: '' }),
        rule({ id: 'long', pattern: 'a'.repeat(513) }),
        rule({ id: 'type', entityType: 'PERSON' }),
        rule({ id: 'ok', pattern: 'PG-\\d+' }),
      ]);
      await sync.initialize();
      expect(sync.getActiveRules().map((r) => r.entity_type)).toEqual(['PROJECT_CODE']);
      const entry = (store[SYNC_LOG_KEY] as Array<Record<string, unknown>>)[0];
      expect(entry.rulesApplied).toBe(1);
      expect(entry.rulesSkipped).toBe(4);
    } finally {
      consoleWarn.mockRestore();
    }
  });
});

describe('applyRuntimeReport prunes on the Rust report (R3.2)', () => {
  test('rejected rules are pruned and the newest log entry is corrected', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([
        rule({ id: 'a', pattern: 'A(?=b)' }),
        rule({ id: 'b', pattern: 'B-\\d+' }),
      ]);
      await sync.initialize();
      const sent = sync.getActiveRules();
      expect(sent).toHaveLength(2);

      await sync.applyRuntimeReport(sent, {
        accepted: 1,
        rejected: [{ index: 0, pattern: sent[0].pattern, reason: 'invalid regex' }],
      });

      expect(sync.getActiveRules().map((r) => r.pattern)).toEqual(['B-\\d+']);

      const entry = (store[SYNC_LOG_KEY] as Array<Record<string, unknown>>)[0];
      expect(entry.rulesApplied).toBe(1); // corrected from the submitted 2
      expect(entry.runtimeRejected).toEqual([
        { index: 0, pattern: sent[0].pattern, reason: 'invalid regex' },
      ]);
    } finally {
      consoleWarn.mockRestore();
    }
  });

  test('a report whose arithmetic does not match the batch is ignored', async () => {
    const sync = await createSync([
      rule({ id: 'a', pattern: 'A-1' }),
      rule({ id: 'b', pattern: 'B-2' }),
    ]);
    await sync.initialize();
    const sent = sync.getActiveRules();

    await sync.applyRuntimeReport(sent, {
      accepted: 0,
      rejected: [{ index: 0, pattern: sent[0].pattern, reason: 'invalid regex' }], // 1 of 2
    });

    // Nothing pruned — a truncated report is a protocol bug, not a policy.
    expect(sync.getActiveRules()).toEqual(sent);
    const entry = (store[SYNC_LOG_KEY] as Array<Record<string, unknown>>)[0];
    expect(entry.runtimeRejected).toBeUndefined();
  });

  test('a report for a superseded batch is ignored', async () => {
    const sync = await createSync([rule({ id: 'gen1', pattern: 'GEN-1' })]);
    await sync.initialize();
    const staleBatch = sync.getActiveRules();

    // A re-sync replaced the rule set before the old report arrives.
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      rules: [rule({ id: 'gen2', pattern: 'GEN-2' })],
    });
    await sync.sync();
    const newBatch = sync.getActiveRules();
    expect(newBatch.map((r) => r.pattern)).toEqual(['GEN-2']);

    await sync.applyRuntimeReport(staleBatch, {
      accepted: 0,
      rejected: [{ index: 0, pattern: 'GEN-1', reason: 'invalid regex' }],
    });

    expect(sync.getActiveRules()).toEqual(newBatch);
  });

  test('a rule both engines reject is dropped only via the runtime report', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([rule({ id: 'broken', pattern: '[a-' })]);
      await sync.initialize();
      const sent = sync.getActiveRules();
      expect(sent.map((r) => r.pattern)).toEqual(['[a-']); // submitted past the JS hint

      await sync.applyRuntimeReport(sent, {
        accepted: 0,
        rejected: [{ index: 0, pattern: '[a-', reason: 'invalid regex' }],
      });
      expect(sync.getActiveRules()).toEqual([]);
    } finally {
      consoleWarn.mockRestore();
    }
  });

  test('an errored report keeps the active set as sent', async () => {
    const sync = await createSync([rule({ id: 'a', pattern: 'A-1' })]);
    await sync.initialize();
    const sent = sync.getActiveRules();
    await sync.applyRuntimeReport(sent, {
      accepted: 0,
      rejected: [],
      error: 'unparseable rules JSON',
    });
    expect(sync.getActiveRules()).toEqual(sent);
  });
});
