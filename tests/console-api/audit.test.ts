import { createMemoryAuditHook, type AuditEntry } from '../../src/console-api/audit';

const SENTINEL = 'sk-live-SENTINEL-DO-NOT-ECHO';

function entry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    at: 1_800_000_000_000,
    actor: 'alice',
    action: 'policy.read',
    decision: 'allow',
    reason: 'ok',
    route: 'GET /api/fleet',
    ...overrides,
  };
}

describe('console API audit hook', () => {
  test('stores exactly the metadata fields, dropping everything else', () => {
    const hook = createMemoryAuditHook();
    hook.record({ ...entry(), promptText: SENTINEL } as unknown as AuditEntry);
    const [recorded] = hook.entries();
    expect(Object.keys(recorded).sort()).toEqual([
      'action',
      'actor',
      'at',
      'decision',
      'reason',
      'route',
    ]);
    expect(JSON.stringify(hook.entries())).not.toContain(SENTINEL);
  });

  test('replaces free text and unknown values with fixed tokens', () => {
    const hook = createMemoryAuditHook();
    hook.record(
      entry({
        actor: `alice ${SENTINEL}`,
        reason: `${SENTINEL}\nsecond line`,
        route: `/api/policy/validate?body=${SENTINEL}`,
        decision: 'maybe' as AuditEntry['decision'],
        at: -1,
      }),
    );
    const [recorded] = hook.entries();
    expect(recorded).toMatchObject({
      actor: 'unknown',
      reason: 'unknown',
      route: 'unknown',
      decision: 'deny',
    });
    expect(recorded.at).toBeGreaterThan(0);
    expect(JSON.stringify(hook.entries())).not.toContain(SENTINEL);
  });

  test('keeps a bounded trail and hands out copies', () => {
    const hook = createMemoryAuditHook({ limit: 2 });
    hook.record(entry({ actor: 'first' }));
    hook.record(entry({ actor: 'second' }));
    hook.record(entry({ actor: 'third' }));
    const entries = hook.entries() as AuditEntry[];
    expect(entries.map((item) => item.actor)).toEqual(['second', 'third']);
    entries.push(entry({ actor: 'injected' }));
    expect(hook.entries()).toHaveLength(2);
  });
});
