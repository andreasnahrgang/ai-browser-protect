/**
 * SIEM seam: metadata-only event emission, no text and no network.
 *
 * The server never opens a connection. A host injects an emitter (for example
 * one that spools locally) through setSiemEmitter; without one, emission is a
 * no-op. Events carry tool name, decision, counters and duration only. A
 * throwing emitter must never break a tool call.
 */

export type SiemDecision = 'block' | 'redact';

export interface SiemEvent {
  tool: string;
  decision: SiemDecision;
  count: number;
  duration_ms: number;
  by_type?: Record<string, number>;
  max_severity?: string | null;
}

export type SiemEmitter = (event: SiemEvent) => void;

let emitter: SiemEmitter | null = null;

export function setSiemEmitter(next: SiemEmitter | null): void {
  emitter = next;
}

export function emitSiem(event: SiemEvent): void {
  try {
    emitter?.(event);
  } catch {
    // fail-open: an audit sink must never break the tool call
  }
}
