import { writable, type Writable } from 'svelte/store';
import { PRODUCT_SLUG } from '../shared/build-flags';
import type { Settings } from '../shared/message-types';
import type {
  AuditExportResponse,
  AuditQueryResponse,
  AuditVerifyResponse,
} from '../shared/message-types';
import type { AuditEvent, AuditVerificationResult } from '../shared/audit/types';
import { clearAuditLog } from '../shared/audit/audit-log';
import { emitAuditEvent } from '../shared/audit/client';

export type AuditModel = {
  auditEvents: Writable<AuditEvent[]>;
  auditVerification: Writable<AuditVerificationResult | null>;
  auditBusy: Writable<boolean>;
  refreshAudit: () => Promise<void>;
  verifyAudit: () => Promise<void>;
  exportAudit: () => Promise<void>;
  clearAudit: () => Promise<void>;
  setAuditEnabled: (enabled: boolean) => Promise<void>;
  setAuditRetentionDays: (days: number) => Promise<void>;
  setAuditMaxEntries: (entries: number) => Promise<void>;
};

export function createAuditModel(deps: {
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): AuditModel {
  const auditEvents = writable<AuditEvent[]>([]);
  const auditVerification = writable<AuditVerificationResult | null>(null);
  const auditBusy = writable(false);

  async function refreshAudit(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'AUDIT_QUERY',
        payload: { limit: 200 },
      }) as AuditQueryResponse;
      if (response?.type === 'AUDIT_QUERY_RESULT') {
        auditEvents.set([...response.payload.events].reverse());
      }
    } catch {
      // The background may be asleep or unavailable; the card keeps its state.
    }
  }

  async function verifyAudit(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    auditBusy.set(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'AUDIT_VERIFY' }) as AuditVerifyResponse;
      if (response?.type === 'AUDIT_VERIFY_RESULT') auditVerification.set(response.payload);
    } finally {
      auditBusy.set(false);
    }
  }

  async function exportAudit(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    auditBusy.set(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'AUDIT_EXPORT' }) as AuditExportResponse;
      if (response?.type !== 'AUDIT_EXPORT_RESULT') return;
      const blob = new Blob([JSON.stringify(response.payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${PRODUCT_SLUG}-audit-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      void emitAuditEvent({ type: 'audit.exported', recordCount: response.payload.events.length });
    } finally {
      auditBusy.set(false);
    }
  }

  async function clearAudit(): Promise<void> {
    await clearAuditLog();
    auditVerification.set(null);
    await refreshAudit();
  }

  return {
    auditEvents,
    auditVerification,
    auditBusy,
    refreshAudit,
    verifyAudit,
    exportAudit,
    clearAudit,
    setAuditEnabled: (enabled) => deps.saveAndBroadcast({ auditEnabled: enabled }),
    setAuditRetentionDays: (days) => deps.saveAndBroadcast({ auditRetentionDays: days }),
    setAuditMaxEntries: (entries) => deps.saveAndBroadcast({ auditMaxEntries: entries }),
  };
}
