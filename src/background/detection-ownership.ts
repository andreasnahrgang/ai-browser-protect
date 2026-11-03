/**
 * Binds each in-flight detection request id to the context that started it.
 *
 * Request ids are caller-local — a content-script counter plus a timestamp —
 * so two tabs can mint the same id. The background must only honor a
 * cancellation from the context that owns the id; otherwise tab B's cancel can
 * tombstone tab A's pending detection. The owner scope is part of the key, so
 * registrations from different contexts coexist instead of overwriting each
 * other.
 */

import { senderDetectionScope } from '../shared/detection/detection-owner-scope';

const owners = new Set<string>();

function ownerKey(requestId: string, sender: chrome.runtime.MessageSender): string {
  return `${senderDetectionScope(sender)}\u0000${requestId}`;
}

export function rememberDetectionOwner(
  requestId: string,
  sender: chrome.runtime.MessageSender,
): void {
  owners.add(ownerKey(requestId, sender));
}

/** True only for the context that registered `requestId`. */
export function isDetectionOwner(requestId: string, sender: chrome.runtime.MessageSender): boolean {
  return owners.has(ownerKey(requestId, sender));
}

/**
 * Scopes that registered `requestId`, for rejection diagnostics. A cancel from
 * another context is the ordinary case, so the trace names both sides.
 */
export function detectionOwnerScopes(requestId: string): string[] {
  const suffix = `\u0000${requestId}`;
  return [...owners]
    .filter((key) => key.endsWith(suffix))
    .map((key) => key.slice(0, -suffix.length));
}

export function forgetDetectionOwner(
  requestId: string,
  sender: chrome.runtime.MessageSender,
): void {
  owners.delete(ownerKey(requestId, sender));
}
