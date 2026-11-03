import type { StatusPill } from '../../src/popup/popup-model';

export function pill(label: string, tone: StatusPill['tone'] = 'ok'): StatusPill {
  return { label, title: label, tone };
}
