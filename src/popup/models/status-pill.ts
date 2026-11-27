export type StatusTone = 'ok' | 'danger' | 'muted';
export type StatusPill = { label: string; tone: StatusTone; title?: string };

export function status(label: string, tone: StatusTone, title?: string): StatusPill {
  return { label, tone, title };
}
