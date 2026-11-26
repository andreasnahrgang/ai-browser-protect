import {
  AUDIT_KEY_STORAGE_KEY,
  appendAuditEvent,
  buildAuditExport,
  resetAuditQueueForTests,
} from '../../src/shared/audit/audit-log';

// The CLI is plain CommonJS so it can run without a TS toolchain.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const cli = require('../../scripts/audit-verify.js') as {
  verify: (
    exported: unknown,
    keyBase64?: string,
  ) => { ok: boolean; errors: string[]; count: number };
};

const CONFIG = { retentionDays: 90, maxEntries: 1_000 };

describe('audit verify CLI', () => {
  const backing: Record<string, unknown> = {};

  beforeEach(() => {
    for (const key of Object.keys(backing)) delete backing[key];
    resetAuditQueueForTests();
    (chrome.storage.local.get as jest.Mock).mockImplementation(async (key: string) => {
      const result: Record<string, unknown> = {};
      if (key in backing) result[key] = backing[key];
      return result;
    });
    (chrome.storage.local.set as jest.Mock).mockImplementation(async (data: Record<string, unknown>) => {
      Object.assign(backing, data);
    });
    (chrome.storage.local.remove as jest.Mock).mockImplementation(async (key: string) => {
      delete backing[key];
    });
  });

  test('agrees with the extension on a valid export', async () => {
    await appendAuditEvent({ type: 'reveal', spanCount: 2 }, CONFIG);
    await appendAuditEvent({ type: 'policy.changed', policyKeys: ['failClosed'] }, CONFIG);

    const exported = await buildAuditExport(1_700_000_000_000);
    const key = (backing[AUDIT_KEY_STORAGE_KEY] as { key: string }).key;

    expect(cli.verify(exported)).toMatchObject({ ok: true, count: 2 });
    expect(cli.verify(exported, key)).toMatchObject({ ok: true, count: 2 });
  });

  test('rejects an edited event and a wrong key', async () => {
    await appendAuditEvent({ type: 'reveal', spanCount: 2 }, CONFIG);
    const exported = await buildAuditExport(1_700_000_000_000);
    const key = (backing[AUDIT_KEY_STORAGE_KEY] as { key: string }).key;

    const tampered = {
      ...exported,
      events: [{ ...exported.events[0], spanCount: 99 }],
    };
    expect(cli.verify(tampered).ok).toBe(false);

    const wrongKey = Buffer.alloc(32, 7).toString('base64');
    expect(cli.verify(exported, wrongKey).ok).toBe(false);
    expect(cli.verify(exported, key).ok).toBe(true);
  });
});
