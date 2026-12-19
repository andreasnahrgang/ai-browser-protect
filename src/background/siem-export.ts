import type { Settings } from '../shared/message-types';
import {
  appendAuditEvent,
  loadAuditCheckpoint,
  loadAuditEvents,
  loadAuditEventsSince,
  SIEM_CURSOR_STORAGE_KEY,
} from '../shared/audit/audit-log';

/**
 * Hand the metadata-only audit events since the last export to the native
 * messaging host, which spools and forwards them (ADR 0007, stage 2). The
 * extension itself never opens a network connection for audit data.
 */
import { sendNativeMessage } from '../shared/native-messaging';

const MAX_BATCH_EVENTS = 500;
const SIEM_CURSOR_INITIALIZED_KEY = 'pg_audit_siem_cursor_initialized';

export interface SiemExportResult {
  sent: boolean;
  lastSequence: number | null;
  error?: string;
}

export async function exportAuditBatchToSiemHost(settings: Settings): Promise<SiemExportResult> {
  const siem = settings.siem;
  // The endpoint is host-local (siem-host.json), so an enabled policy is
  // enough to hand the events over; the host decides whether it can forward.
  if (!siem?.enabled) return { sent: false, lastSequence: null };

  try {
    let cursor = await readCursor();
    if (!(await cursorInitialized())) {
      if (cursor > 0) {
        // Legacy profile that already exported: adopt its cursor, keep going forward.
        await chrome.storage.local.set({ [SIEM_CURSOR_INITIALIZED_KEY]: true });
      } else {
        // First export after SIEM was enabled: start at the head instead of
        // exporting the whole retained log. Backfill stays an explicit action.
        const events = await loadAuditEvents();
        cursor = events.length > 0 ? events[events.length - 1].sequence : 0;
        await chrome.storage.local.set({
          [SIEM_CURSOR_STORAGE_KEY]: cursor,
          [SIEM_CURSOR_INITIALIZED_KEY]: true,
        });
      }
    }

    const checkpoint = await loadAuditCheckpoint();
    if (cursor > 0 && checkpoint && cursor < checkpoint.firstSequence) {
      // Pruning removed events the cursor still points below. Record the gap
      // in the audit log itself instead of silently resuming mid-stream.
      await appendAuditEvent({
        type: 'error',
        severity: 'warning',
        source: 'background',
        errorCode: 'siem_export_gap',
      });
      cursor = checkpoint.firstSequence;
    }

    const events = await loadAuditEventsSince(cursor);
    if (events.length === 0) return { sent: false, lastSequence: cursor };
    // Ascending order; one batch stays well below the host's 1 MiB frame.
    const batch = events.slice(0, MAX_BATCH_EVENTS);
    const lastSequence = batch[batch.length - 1].sequence;

    const result = await sendNativeMessage({
      type: 'AUDIT_BATCH',
      events: batch.map((event) => JSON.stringify(event)),
      lastSequence,
      // ADR 0021 §2 (T50): only the opt-in and the auth mode travel over the
      // wire. Endpoint and authToken are host-local and never sent.
      siem: { enabled: siem.enabled, authMode: siem.authMode },
    });
    if (result.kind !== 'ok') {
      // Same shape as the old thrown-call catch: no cursor advance.
      return {
        sent: false,
        lastSequence: null,
        error: result.kind === 'error' ? result.error : 'native messaging is unavailable',
      };
    }
    const response = result.response;
    if (response.success && typeof response.lastSequence === 'number' && response.lastSequence > cursor) {
      await chrome.storage.local.set({ [SIEM_CURSOR_STORAGE_KEY]: response.lastSequence });
      return { sent: true, lastSequence: response.lastSequence };
    }
    return {
      sent: false,
      lastSequence: cursor,
      error: response?.error || 'the host did not accept the audit batch',
    };
  } catch (error) {
    return { sent: false, lastSequence: null, error: error instanceof Error ? error.message : String(error) };
  }
}

async function readCursor(): Promise<number> {
  const stored = await chrome.storage.local.get(SIEM_CURSOR_STORAGE_KEY);
  const raw = stored[SIEM_CURSOR_STORAGE_KEY];
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : 0;
}

async function cursorInitialized(): Promise<boolean> {
  const stored = await chrome.storage.local.get(SIEM_CURSOR_INITIALIZED_KEY);
  return stored[SIEM_CURSOR_INITIALIZED_KEY] === true;
}
