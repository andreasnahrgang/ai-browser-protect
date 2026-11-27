/** @jest-environment jsdom */

import { get } from 'svelte/store';
import { createAuditModel } from '../../src/options/audit-model';

jest.mock('../../src/shared/audit/audit-log', () => ({
  clearAuditLog: jest.fn(async () => undefined),
}));
jest.mock('../../src/shared/audit/client', () => ({
  emitAuditEvent: jest.fn(async () => undefined),
}));

const { clearAuditLog } = jest.requireMock('../../src/shared/audit/audit-log');
const { emitAuditEvent } = jest.requireMock('../../src/shared/audit/client');

const events = [
  { sequence: 1, type: 'a', severity: 'info', timestamp: 1 },
  { sequence: 2, type: 'b', severity: 'info', timestamp: 2 },
];

function setup(runtimeResponse: any = {}) {
  const saveAndBroadcast = jest.fn(async () => undefined);
  const sendMessage = jest.fn(async (message: any) => {
    if (runtimeResponse[message.type]) return runtimeResponse[message.type];
    return {};
  });
  (globalThis as any).chrome = { runtime: { sendMessage } };
  const model = createAuditModel({ saveAndBroadcast });
  return { model, saveAndBroadcast, sendMessage };
}

describe('options audit model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('loads audit events newest first', async () => {
    const { model, sendMessage } = setup({
      AUDIT_QUERY: { type: 'AUDIT_QUERY_RESULT', payload: { events } },
    });

    await model.refreshAudit();

    expect(sendMessage).toHaveBeenCalledWith({ type: 'AUDIT_QUERY', payload: { limit: 200 } });
    expect(get(model.auditEvents).map((e) => e.sequence)).toEqual([2, 1]);
  });

  test('verifies the audit chain and toggles busy state', async () => {
    const verification = { valid: true, checked: 2 };
    const { model } = setup({
      AUDIT_VERIFY: { type: 'AUDIT_VERIFY_RESULT', payload: verification },
    });

    await model.verifyAudit();

    expect(get(model.auditVerification)).toEqual(verification);
    expect(get(model.auditBusy)).toBe(false);
  });

  test('exports the audit log and emits a metadata event', async () => {
    const { model } = setup({
      AUDIT_EXPORT: { type: 'AUDIT_EXPORT_RESULT', payload: { events } },
    });
    (URL as any).createObjectURL = jest.fn(() => 'blob:audit');
    (URL as any).revokeObjectURL = jest.fn();

    await model.exportAudit();

    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(emitAuditEvent).toHaveBeenCalledWith({ type: 'audit.exported', recordCount: 2 });
    expect(get(model.auditBusy)).toBe(false);
  });

  test('clears the audit log and resets verification', async () => {
    const { model } = setup({
      AUDIT_QUERY: { type: 'AUDIT_QUERY_RESULT', payload: { events: [] } },
    });

    await model.clearAudit();

    expect(clearAuditLog).toHaveBeenCalled();
    expect(get(model.auditVerification)).toBeNull();
  });

  test('writes audit settings through the shared save path', async () => {
    const { model, saveAndBroadcast } = setup();

    await model.setAuditEnabled(false);
    await model.setAuditRetentionDays(30);
    await model.setAuditMaxEntries(500);

    expect(saveAndBroadcast).toHaveBeenCalledWith({ auditEnabled: false });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ auditRetentionDays: 30 });
    expect(saveAndBroadcast).toHaveBeenCalledWith({ auditMaxEntries: 500 });
  });
});
