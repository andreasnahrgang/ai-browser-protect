// The Rust `regex` crate is the authority for company-secret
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

// The pre-check only warns; every structurally valid rule is
// submitted and `applyRuntimeReport` prunes on Rust's authoritative report,
// so the last column stops mattering and the middle column drives behavior.

import {
  CompanySecretsSync,
  SYNC_ALARM,
} from '../../../src/background/company-secrets/company-secrets-sync';
import {
  getCompanySecretsStatus,
  resetCompanySecretsStatus,
} from '../../../src/background/company-secrets/company-secrets-status';
import {
  COMPANY_SECRET_DEFAULTS,
  COMPANY_SECRET_STORAGE_KEYS,
} from '../../../src/shared/protocol/company-secrets';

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
  resetCompanySecretsStatus();
});

describe('company secret sync submits, JS RegExp is a hint only', () => {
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
      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual([pattern]);
    },
  );

  test('a JS-invalid pattern only logs a hint and is still submitted', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([rule({ id: 'inline-flag', pattern: '(?i)acme-secret' })]);
      await sync.initialize();
      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['(?i)acme-secret']);
      expect(consoleWarn).toHaveBeenCalledWith(
        expect.stringContaining('[PG:background] JS-side hint'),
      );
    } finally {
      consoleWarn.mockRestore();
    }
  });

  test('carries display label, severity, context, and allowlist to the WASM rule', async () => {
    const sync = await createSync([
      rule({
        id: 'project',
        displayLabel: 'Project code',
        severity: 'high',
        context: { keywords: ['project'], window: 20 },
        allowlist: ['PG-0000'],
      }),
    ]);
    await sync.initialize();

    expect(sync.getActiveRuleBatch().rules[0]).toEqual({
      pattern: 'PG-\\d{4}',
      entity_type: 'PROJECT_CODE',
      replacement: '[PROJECT]',
      priority: 10,
      source: 'company-secret',
      display_label: 'Project code',
      severity: 'high',
      context: { keywords: ['project'], window: 20 },
      allowlist: ['PG-0000'],
    });
  });

  test('drops malformed optional metadata without dropping the rule', async () => {
    const sync = await createSync([
      rule({
        id: 'metadata',
        displayLabel: 'x'.repeat(81),
        severity: 'critical',
        context: { keywords: [], window: 0 },
        allowlist: [42],
      }),
    ]);
    await sync.initialize();

    const [sent] = sync.getActiveRuleBatch().rules;
    expect(sent.pattern).toBe('PG-\\d{4}');
    expect(sent.display_label).toBeUndefined();
    expect(sent.severity).toBeUndefined();
    expect(sent.context).toBeUndefined();
    expect(sent.allowlist).toBeUndefined();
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
      expect(sync.getActiveRuleBatch().rules.map((r) => r.entity_type)).toEqual(['PROJECT_CODE']);
      expect(consoleWarn).toHaveBeenCalledWith(
        expect.stringContaining('Skipped rule off: disabled'),
      );
    } finally {
      consoleWarn.mockRestore();
    }
  });
});

describe('applyRuntimeReport prunes on the Rust report', () => {
  test('rejected rules are pruned from the active set', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([
        rule({ id: 'a', pattern: 'A(?=b)' }),
        rule({ id: 'b', pattern: 'B-\\d+' }),
      ]);
      await sync.initialize();
      const sent = sync.getActiveRuleBatch();
      expect(sent.rules).toHaveLength(2);

      sync.applyRuntimeReport(sent, {
        accepted: 1,
        rejected: [{ index: 0, pattern: sent.rules[0].pattern, reason: 'invalid regex' }],
      });

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['B-\\d+']);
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
    const sent = sync.getActiveRuleBatch();

    sync.applyRuntimeReport(sent, {
      accepted: 0,
      rejected: [{ index: 0, pattern: sent.rules[0].pattern, reason: 'invalid regex' }], // 1 of 2
    });

    // Nothing pruned — a truncated report is a protocol bug, not a policy.
    expect(sync.getActiveRuleBatch().rules).toEqual(sent.rules);
  });

  test('a report for a superseded batch is ignored', async () => {
    const sync = await createSync([rule({ id: 'gen1', pattern: 'GEN-1' })]);
    await sync.initialize();
    const staleBatch = sync.getActiveRuleBatch();

    // A re-sync replaced the rule set before the old report arrives.
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      rules: [rule({ id: 'gen2', pattern: 'GEN-2' })],
    });
    await sync.sync();
    const newBatch = sync.getActiveRuleBatch();
    expect(newBatch.rules.map((r) => r.pattern)).toEqual(['GEN-2']);

    sync.applyRuntimeReport(staleBatch, {
      accepted: 0,
      rejected: [{ index: 0, pattern: 'GEN-1', reason: 'invalid regex' }],
    });

    expect(sync.getActiveRuleBatch().rules).toEqual(newBatch.rules);
  });

  test('a rule both engines reject is dropped only via the runtime report', async () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([rule({ id: 'broken', pattern: '[a-' })]);
      await sync.initialize();
      const sent = sync.getActiveRuleBatch();
      expect(sent.rules.map((r) => r.pattern)).toEqual(['[a-']); // submitted past the JS hint

      sync.applyRuntimeReport(sent, {
        accepted: 0,
        rejected: [{ index: 0, pattern: '[a-', reason: 'invalid regex' }],
      });
      expect(sync.getActiveRuleBatch().rules).toEqual([]);
    } finally {
      consoleWarn.mockRestore();
    }
  });

  test('an errored report keeps the active set as sent', async () => {
    const sync = await createSync([rule({ id: 'a', pattern: 'A-1' })]);
    await sync.initialize();
    const sent = sync.getActiveRuleBatch();
    sync.applyRuntimeReport(sent, {
      accepted: 0,
      rejected: [],
      error: 'unparseable rules JSON',
    });
    expect(sync.getActiveRuleBatch().rules).toEqual(sent.rules);
  });
});

async function sha256Hex(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

describe('local cache fallback', () => {
  const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;
  const nativeUnavailable = new Error('native host unavailable');

  function seedCache(overrides: Record<string, unknown>): number {
    const lastSuccessfulSync = Date.now() - 60_000;
    store[CACHE_KEY] = {
      rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
      lastSuccessfulSync,
      ...overrides,
    };
    return lastSuccessfulSync;
  }

  test('serves a cache written under the current config and leaves its age untouched', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const cachedAt = seedCache({
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      });
      const sync = await createSync([], nativeUnavailable);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['CACHE-\\d+']);
      // Serving from the cache must not make a stale cache look fresh.
      expect((store[CACHE_KEY] as { lastSuccessfulSync: number }).lastSuccessfulSync).toBe(
        cachedAt,
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('an explicit empty native list clears rules and purges the cache', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      seedCache({
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      });
      // The host answered with a list — it just contains no rules.
      const sync = await createSync([]);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      // Keeping the cache would let the next unavailable-host sync resurrect
      // the rules the tenant just deleted.
      expect(store[CACHE_KEY]).toBeUndefined();
    } finally {
      warn.mockRestore();
    }
  });

  test('a host response without a rule list still falls back to the cache', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      seedCache({
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      });
      const sync = new CompanySecretsSync();
      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({ success: false });

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['CACHE-\\d+']);
    } finally {
      warn.mockRestore();
    }
  });

  test('a host error payload is logged instead of being discarded', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const sync = new CompanySecretsSync();
      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: false,
        error: 'tenant policy is not configured',
      });

      await sync.initialize();

      expect(log).toHaveBeenCalledWith(
        '[PG:background] Native host reported an error:',
        'tenant policy is not configured',
      );
    } finally {
      log.mockRestore();
    }
  });

  test('purges a cache written under a different config instead of serving it', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      seedCache({ configVersion: 'written-under-older-settings' });
      const sync = await createSync([], nativeUnavailable);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(store[CACHE_KEY]).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[PG:background] Cache config version mismatch'),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('a rejected cache write does not abort the sync that already has the rules', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      (chrome.storage.local.set as jest.Mock).mockImplementation(async (value: Store) => {
        if (CACHE_KEY in value) throw new Error('quota exceeded');
        Object.assign(store, value);
      });
      const sync = await createSync([rule({ id: 'fresh', pattern: 'FRESH-\\d+' })]);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['FRESH-\\d+']);
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Caching synced rules failed:',
        expect.objectContaining({ message: 'quota exceeded' }),
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('host transport failures and cache purging', () => {
  const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;

  function seedValidCache(
    overrides: Record<string, unknown> = {},
    cachedAt = Date.now() - 60_000,
  ): number {
    store[CACHE_KEY] = {
      rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
      lastSuccessfulSync: cachedAt,
      configVersion: '',
      ...overrides,
    };
    return cachedAt;
  }

  test('a host rejection serves the cache without refreshing its age or warning', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const cachedAt = seedValidCache({
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      });
      const failure = new Error('Access to the native messaging host is forbidden.');
      const sync = await createSync([], failure);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['CACHE-\\d+']);
      expect(log).toHaveBeenCalledWith('[PG:background] Native messaging unavailable:', failure);
      expect((store[CACHE_KEY] as { lastSuccessfulSync: number }).lastSuccessfulSync).toBe(
        cachedAt,
      );
    } finally {
      log.mockRestore();
    }
  });

  test('maxCacheAgeHours expires the cache instead of serving it', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      seedValidCache(
        { configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }) },
        Date.now() - (COMPANY_SECRET_DEFAULTS.maxCacheAgeHours + 1) * 3_600_000,
      );
      const sync = await createSync([], new Error('host unavailable'));

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(store[CACHE_KEY]).toBeUndefined();
      expect(log).toHaveBeenCalledWith('[PG:background] Cache expired, purging');
    } finally {
      warn.mockRestore();
      log.mockRestore();
    }
  });

  test('fallbackToCache: false serves nothing and leaves the cache for later', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      seedValidCache({ configVersion: 'ignored-when-fallback-is-off' });
      const sync = await createSync([], new Error('host unavailable'));

      await sync.initialize({ ...COMPANY_SECRET_DEFAULTS, fallbackToCache: false });

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      // The host never answered, so this is not an authoritative "no rules"
      // answer and must not destroy a cache a later sync can still use.
      expect(store[CACHE_KEY]).toBeDefined();
      expect(log).toHaveBeenCalledWith(
        '[PG:background] Native messaging unavailable:',
        expect.any(Error),
      );
    } finally {
      log.mockRestore();
    }
  });

  test('a failed cache purge does not abort an authoritative empty sync', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      (chrome.storage.local.remove as jest.Mock).mockRejectedValue(new Error('storage locked'));
      seedValidCache({
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      });
      const sync = await createSync([]);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Purging cache failed:',
        expect.objectContaining({ message: 'storage locked' }),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('native entries that are not shaped like rules are dropped', async () => {
    const sync = await createSync([
      rule({ id: 'ok', pattern: 'OK-\\d+' }),
      { pattern: 42, entityType: 'PROJECT_CODE' },
      null,
      'not-a-rule',
    ]);

    await sync.initialize();

    expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['OK-\\d+']);
  });

  test.each([
    [
      'replacementTemplate is not a string',
      rule({ id: 'no-template', replacementTemplate: undefined }),
    ],
    ['priority is not a finite number', rule({ id: 'bad-priority', priority: 'high' })],
    ['enabled is not a boolean', rule({ id: 'bad-enabled', enabled: 'yes' })],
    ['unsupported entity type: PERSON', rule({ id: 'bad-type', entityType: 'PERSON' })],
  ])('drops a rule when %s', async (reason, malformed) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([malformed, rule({ id: 'ok', pattern: 'OK-\\d+' })]);

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['OK-\\d+']);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`: ${reason}`));
    } finally {
      warn.mockRestore();
    }
  });

  test('normalizes metadata the pipeline does not read for the cached record', async () => {
    const sync = await createSync([rule({ id: 'fresh' })]);

    await sync.initialize();

    expect(store[CACHE_KEY]).toEqual(
      expect.objectContaining({
        rules: [
          expect.objectContaining({
            id: 'fresh',
            source: 'native',
            lastSynced: 0,
            version: 0,
          }),
        ],
      }),
    );
  });

  test('drops malformed cached entries as they are read', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      seedValidCache({
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      });
      (store[CACHE_KEY] as { rules: unknown[] }).rules.push({ pattern: 7 });

      const sync = await createSync([], new Error('host unavailable'));

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['CACHE-\\d+']);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[PG:background] Dropped cached rule #1'),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('an unreadable cache is reported and treated as absent', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      (chrome.storage.local.get as jest.Mock).mockRejectedValue(new Error('cache corrupt'));
      const sync = await createSync([], new Error('host unavailable'));

      await sync.initialize(COMPANY_SECRET_DEFAULTS);

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Cache read failed:',
        expect.objectContaining({ message: 'cache corrupt' }),
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('lifecycle and cache provenance', () => {
  const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;

  test('a disabled config neither syncs nor schedules', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const sync = new CompanySecretsSync();

      await sync.initialize({ ...COMPANY_SECRET_DEFAULTS, enabled: false });

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(chrome.runtime.sendNativeMessage).not.toHaveBeenCalled();
      expect(chrome.alarms.create).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith('[PG:background] Disabled in settings');
    } finally {
      log.mockRestore();
    }
  });

  test('initialize is idempotent and schedules the configured interval once', async () => {
    const sync = await createSync([rule({ id: 'a', pattern: 'A-1' })]);
    const config = { ...COMPANY_SECRET_DEFAULTS, syncIntervalMinutes: 15 };

    await sync.initialize(config);
    await sync.initialize(config);

    expect(chrome.runtime.sendNativeMessage).toHaveBeenCalledTimes(1);
    expect(chrome.alarms.create).toHaveBeenCalledTimes(1);
    expect(chrome.alarms.create).toHaveBeenCalledWith(SYNC_ALARM, { periodInMinutes: 15 });
  });

  test('a successful sync caches the rules under the current config fingerprint', async () => {
    const before = Date.now();
    const sync = await createSync([rule({ id: 'fresh', pattern: 'FRESH-\\d+' })]);

    await sync.initialize();

    const cache = store[CACHE_KEY] as {
      rules: unknown[];
      lastSuccessfulSync: number;
      configVersion: string;
    };
    expect(cache.rules).toHaveLength(1);
    expect(cache.lastSuccessfulSync).toBeGreaterThanOrEqual(before);
    // The fingerprint is what lets the next read prove the cache was written
    // under these exact settings instead of the additive checksum's guess.
    expect(cache.configVersion).toBe(
      await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
    );
  });

  test('re-enabling fallback serves a cache the disabled period left intact', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      store[CACHE_KEY] = {
        rules: [rule({ id: 'survivor', pattern: 'SURVIVOR-\\d+' })],
        lastSuccessfulSync: Date.now() - 60_000,
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      };

      const outage = await createSync([], new Error('host unavailable'));
      await outage.initialize({ ...COMPANY_SECRET_DEFAULTS, fallbackToCache: false });
      expect(outage.getActiveRuleBatch().rules).toEqual([]);

      // Next launch with fallback back on and the host still down.
      const recovered = await createSync([], new Error('host unavailable'));
      await recovered.initialize(COMPANY_SECRET_DEFAULTS);

      expect(recovered.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['SURVIVOR-\\d+']);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('pack provenance', () => {
  const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;
  const PACK = {
    schemaVersion: 2,
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    publisher: 'Example Corp',
    createdAt: '2026-11-19T00:00:00Z',
    minExtensionVersion: '0.6.0',
    keyId: 'key-1',
    signatureState: 'verified',
  };
  const packIdentity = {
    packId: PACK.packId,
    packVersion: PACK.packVersion,
    schemaVersion: PACK.schemaVersion,
  };

  test('the host pack identity is cached with the rules', async () => {
    const sync = new CompanySecretsSync();
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      rules: [rule({ id: 'fresh' })],
      pack: PACK,
    });

    await sync.initialize();

    expect(store[CACHE_KEY]).toEqual(expect.objectContaining({ pack: PACK }));
  });

  test('a cache written under its pack is served when the host is down', async () => {
    store[CACHE_KEY] = {
      rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
      lastSuccessfulSync: Date.now() - 60_000,
      configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: packIdentity }),
      pack: PACK,
    };
    const sync = await createSync([], new Error('host unavailable'));

    await sync.initialize();

    expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['CACHE-\\d+']);
    expect(store[CACHE_KEY]).toBeDefined();
  });

  test('the cache fingerprint covers pack identity', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      store[CACHE_KEY] = {
        rules: [rule({ id: 'cached' })],
        lastSuccessfulSync: Date.now() - 60_000,
        // Fingerprint for "no pack": it must not validate a pack-bearing cache.
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
        pack: PACK,
      };
      const sync = await createSync([], new Error('host unavailable'));

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(store[CACHE_KEY]).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('[PG:background] Cache config version mismatch'),
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('fail-closed trust', () => {
  const CACHE_KEY = COMPANY_SECRET_STORAGE_KEYS.CACHE;

  test('a revoked pack clears the active rules and the cache', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      store[CACHE_KEY] = {
        rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
        lastSuccessfulSync: Date.now() - 60_000,
        configVersion: 'irrelevant',
      };
      const sync = new CompanySecretsSync();
      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: false,
        code: 'PACK_REVOKED',
        error: 'pack is revoked',
      });

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(store[CACHE_KEY]).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Native host revoked the pack (PACK_REVOKED): pack is revoked',
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('an invalid pack keeps the last known good active set', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const sync = await createSync([rule({ id: 'trusted', pattern: 'TRUSTED-\\d+' })]);
      await sync.initialize();
      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['TRUSTED-\\d+']);

      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: false,
        code: 'PACK_SIGNATURE_INVALID',
        error: 'signature mismatch',
      });
      await sync.sync();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['TRUSTED-\\d+']);
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Native host rejected the pack (PACK_SIGNATURE_INVALID): signature mismatch; keeping last known good',
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('an invalid pack falls back to a cache written under the current config', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      store[CACHE_KEY] = {
        rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
        lastSuccessfulSync: Date.now() - 60_000,
        configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
      };
      const sync = new CompanySecretsSync();
      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: false,
        code: 'PACK_KEY_UNKNOWN',
        error: 'unknown key',
      });

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules.map((r) => r.pattern)).toEqual(['CACHE-\\d+']);
      expect(store[CACHE_KEY]).toBeDefined();
    } finally {
      warn.mockRestore();
    }
  });

  test('a pack that requires a newer extension is rejected, not run', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      (chrome.runtime as any).getManifest = jest.fn(() => ({ version: '0.6.0' }));
      const sync = new CompanySecretsSync();
      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: true,
        rules: [rule({ id: 'future', pattern: 'FUTURE-\\d+' })],
        pack: {
          schemaVersion: 2,
          packId: 'tenant-pack',
          packVersion: '1.0.0',
          publisher: 'Example Corp',
          createdAt: '2026-11-19T00:00:00Z',
          minExtensionVersion: '0.7.0',
          keyId: 'key-1',
          signatureState: 'verified',
        },
      });

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(store[CACHE_KEY]).toBeUndefined();
      expect(getCompanySecretsStatus()?.lastErrorCode).toBe('PACK_UNSUPPORTED');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('requires extension 0.7.0 or newer'),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('an incompatible cached pack is ignored instead of run', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      (chrome.runtime as any).getManifest = jest.fn(() => ({ version: '0.6.0' }));
      const cachedPack = {
        schemaVersion: 2,
        packId: 'tenant-pack',
        packVersion: '1.0.0',
        publisher: 'Example Corp',
        createdAt: '2026-11-19T00:00:00Z',
        minExtensionVersion: '0.7.0',
        keyId: 'key-1',
        signatureState: 'verified',
      };
      store[CACHE_KEY] = {
        rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
        lastSuccessfulSync: Date.now() - 60_000,
        configVersion: await sha256Hex({
          config: COMPANY_SECRET_DEFAULTS,
          pack: {
            packId: cachedPack.packId,
            packVersion: cachedPack.packVersion,
            schemaVersion: cachedPack.schemaVersion,
          },
        }),
        pack: cachedPack,
      };
      const sync = await createSync([], new Error('host unavailable'));

      await sync.initialize();

      expect(sync.getActiveRuleBatch().rules).toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        '[PG:background] Cached pack requires a newer extension; ignoring the cache',
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe('status record', () => {
  const PACK = {
    schemaVersion: 2,
    packId: 'tenant-pack',
    packVersion: '1.0.0',
    publisher: 'Example Corp',
    createdAt: '2026-11-19T00:00:00Z',
    minExtensionVersion: '0.6.0',
    keyId: 'key-1',
    signatureState: 'verified',
  };

  function hostResult(overrides: Record<string, unknown>): void {
    (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
      success: true,
      rules: [],
      ...overrides,
    });
  }

  test('a native sync publishes pack identity, count, and rule summaries', async () => {
    hostResult({
      rules: [rule({ id: 'alpha' }), rule({ id: 'beta', enabled: false })],
      pack: PACK,
    });
    const sync = new CompanySecretsSync();

    await sync.initialize();

    expect(getCompanySecretsStatus()).toEqual(
      expect.objectContaining({
        hostState: 'reachable',
        source: 'native',
        packId: 'tenant-pack',
        packVersion: '1.0.0',
        signatureState: 'verified',
        activeRuleCount: 1,
        rejectedRules: [],
        lastError: null,
        lastErrorCode: null,
      }),
    );
    expect(sync.getActiveRuleSummaries()).toEqual([
      { id: 'alpha', pattern: 'PG-\\d{4}', entityType: 'PROJECT_CODE', priority: 10 },
    ]);
  });

  test('a cache fallback is distinguishable and carries its age', async () => {
    store[COMPANY_SECRET_STORAGE_KEYS.CACHE] = {
      rules: [rule({ id: 'cached', pattern: 'CACHE-\\d+' })],
      lastSuccessfulSync: Date.now() - 2 * 3_600_000,
      configVersion: await sha256Hex({ config: COMPANY_SECRET_DEFAULTS, pack: null }),
    };
    const sync = await createSync([], new Error('host unavailable'));

    await sync.initialize();

    const status = getCompanySecretsStatus();
    expect(status).toEqual(
      expect.objectContaining({
        hostState: 'not-installed',
        source: 'cache',
        activeRuleCount: 1,
      }),
    );
    expect(status?.cacheAgeHours).toBeGreaterThanOrEqual(2);
  });

  test('a rejected pack reports its code and keeps the last known good set', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      hostResult({ rules: [rule({ id: 'trusted', pattern: 'TRUSTED-\\d+' })], pack: PACK });
      const sync = new CompanySecretsSync();
      await sync.initialize();
      // No cache to fall back to: this is the "keep the last known good set"
      // branch, not "serve a verified cache written before the bad pack".
      delete store[COMPANY_SECRET_STORAGE_KEYS.CACHE];

      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: false,
        code: 'PACK_SIGNATURE_INVALID',
        error: 'signature mismatch',
      });
      await sync.sync();

      expect(getCompanySecretsStatus()).toEqual(
        expect.objectContaining({
          hostState: 'reachable',
          source: 'none',
          signatureState: 'invalid',
          activeRuleCount: 1,
          lastErrorCode: 'PACK_SIGNATURE_INVALID',
          lastError: 'PACK_SIGNATURE_INVALID: signature mismatch',
        }),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('a revoked pack publishes an empty, invalid state', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      hostResult({ rules: [rule({})], pack: PACK });
      const sync = new CompanySecretsSync();
      await sync.initialize();

      (chrome.runtime.sendNativeMessage as jest.Mock).mockResolvedValue({
        success: false,
        code: 'PACK_REVOKED',
        error: 'pack is revoked',
      });
      await sync.sync();

      expect(getCompanySecretsStatus()).toEqual(
        expect.objectContaining({
          source: 'none',
          signatureState: 'invalid',
          activeRuleCount: 0,
          lastErrorCode: 'PACK_REVOKED',
        }),
      );
    } finally {
      warn.mockRestore();
    }
  });

  test('runtime rejections are stored and cleared by a full accept', async () => {
    hostResult({
      rules: [rule({ id: 'alpha' }), rule({ id: 'beta', pattern: 'BETA-\\d+' })],
      pack: PACK,
    });
    const sync = new CompanySecretsSync();
    await sync.initialize();

    const sent = sync.getActiveRuleBatch();
    sync.applyRuntimeReport(sent, {
      accepted: 1,
      rejected: [{ index: 1, pattern: 'BETA-\\d+', reason: 'invalid regex' }],
    });

    expect(getCompanySecretsStatus()?.rejectedRules).toEqual([
      { index: 1, pattern: 'BETA-\\d+', reason: 'invalid regex' },
    ]);
    expect(getCompanySecretsStatus()?.activeRuleCount).toBe(1);

    const afterPrune = sync.getActiveRuleBatch();
    sync.applyRuntimeReport(afterPrune, { accepted: 1, rejected: [] });

    expect(getCompanySecretsStatus()?.rejectedRules).toEqual([]);
    expect(getCompanySecretsStatus()?.activeRuleCount).toBe(1);
  });
});
