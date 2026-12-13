/**
 * Native-messaging client for the external audit anchor.
 *
 * The host persists the latest checkpoint head outside `chrome.storage.local`,
 * so a rewrite of the log and its checkpoint also has to touch the host data
 * directory. The anchor carries the checkpoint only: no events, no prompt text,
 * no PII. Every call degrades to "unavailable" when the host is missing.
 */

import type { AuditCheckpoint } from './types';

const NATIVE_HOST = 'com.privacyguardrail.secrets';
const PROTOCOL_VERSION = 3;

/** The checkpoint head as the host stores it. */
export interface AuditAnchor {
  version?: number;
  count: number;
  firstSequence?: number;
  firstPrevHash?: string;
  headHash: string;
  updatedAt?: number;
  keyId: string;
  hmac?: string;
}

export type AuditAnchorStatus =
  | { available: false }
  | { available: true; anchor: AuditAnchor | null };

interface NativeResponse {
  success?: boolean;
  error?: string;
  auditAnchor?: unknown;
}

async function sendNative(request: Record<string, unknown>): Promise<NativeResponse | null> {
  if (typeof chrome === 'undefined' || typeof chrome.runtime?.sendNativeMessage !== 'function') {
    return null;
  }
  try {
    const response = (await chrome.runtime.sendNativeMessage(NATIVE_HOST, {
      protocolVersion: PROTOCOL_VERSION,
      ...request,
    })) as NativeResponse | undefined;
    return response ?? {};
  } catch {
    return null;
  }
}

function parseAnchor(value: unknown): AuditAnchor | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const anchor = value as Partial<AuditAnchor>;
  if (
    typeof anchor.count !== 'number'
    || !Number.isFinite(anchor.count)
    || anchor.count < 0
    || typeof anchor.headHash !== 'string'
    || anchor.headHash.length === 0
    || typeof anchor.keyId !== 'string'
    || anchor.keyId.length === 0
  ) {
    return null;
  }
  return anchor as AuditAnchor;
}

/** Best-effort: persist the checkpoint head in the host. Never throws. */
export async function anchorAuditCheckpoint(checkpoint: AuditCheckpoint): Promise<boolean> {
  const response = await sendNative({
    type: 'ANCHOR_AUDIT_CHECKPOINT',
    auditAnchor: checkpoint,
  });
  return response?.success === true;
}

/** The host's stored anchor, or `unavailable` when it cannot answer. */
export async function readAuditAnchor(): Promise<AuditAnchorStatus> {
  const response = await sendNative({ type: 'GET_AUDIT_ANCHOR' });
  if (response?.success !== true) return { available: false };
  return { available: true, anchor: parseAnchor(response.auditAnchor) };
}
