import type { AuditEventInput } from './types';

/**
 * Best-effort audit emission from any extension context. The background owns
 * the hash chain and serializes appends; this helper must never block or fail
 * the user flow that it is recording.
 */
export async function emitAuditEvent(input: AuditEventInput): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
  try {
    await chrome.runtime.sendMessage({ type: 'AUDIT_APPEND', payload: input });
  } catch {
    // Audit is metadata. A missing service worker or a rejected event must not
    // interrupt detection, paste, settings, or vault operations.
  }
}

/** Count spans by entity type for a content-free detection summary. */
export function categoryCounts(
  spans: readonly { entity_type: string }[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const span of spans) {
    counts[span.entity_type] = (counts[span.entity_type] ?? 0) + 1;
  }
  return counts;
}
