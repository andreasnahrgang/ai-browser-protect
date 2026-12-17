/** Management reporting metrics for the Privacy Guardrail Enterprise family. */

export const PRODUCT_VARIANTS = ['browser', 'mcp', 'vscode', 'gateway', 'ai-blocker'] as const;

export type ProductVariant = (typeof PRODUCT_VARIANTS)[number];

export type MetricKind = 'count' | 'ratio' | 'duration' | 'share';

export interface ManagementMetric {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly kind: MetricKind;
  readonly variants: readonly ProductVariant[];
  readonly bucketSize: number;
  readonly epsilon: number;
  readonly minCellSize: number;
}

/** Default minimum cell size for management reports. */
export const DEFAULT_MIN_CELL_SIZE = 20;
/** Hard lower bound; smaller cells are never reported. */
export const HARD_MIN_CELL_SIZE = 5;

const ALL_VARIANTS = PRODUCT_VARIANTS;

export const MANAGEMENT_METRICS: readonly ManagementMetric[] = [
  {
    id: 'installations_active',
    label: 'Aktive Installationen',
    description: 'Wöchentlich und monatlich aktive Installationen je Variante; Stickiness als WAU/MAU.',
    kind: 'count',
    variants: ALL_VARIANTS,
    bucketSize: 5,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'activation_rate',
    label: 'Aktivierungsrate',
    description: 'Anteil neuer Installationen mit einer ersten Schutzaktion innerhalb von sieben Tagen.',
    kind: 'ratio',
    variants: ALL_VARIANTS,
    bucketSize: 0.05,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'protected_values',
    label: 'Geschützte Werte',
    description: 'Anzahl gefundener und ersetzter Werte nach Kategorie – niemals Inhalte.',
    kind: 'count',
    variants: ALL_VARIANTS,
    bucketSize: 10,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'company_rule_effectiveness',
    label: 'Company-Secrets-Wirkung',
    description: 'Treffer je Regel-Pack, Packs ohne Fehler und übersprungene Regeln.',
    kind: 'count',
    variants: ['browser', 'mcp', 'vscode', 'gateway'],
    bucketSize: 5,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'false_positive_rate',
    label: 'False-Positive-Rate',
    description: 'Verworfene oder korrigierte Vorschläge geteilt durch alle Vorschläge, getrennt nach Schweregrad.',
    kind: 'ratio',
    variants: ['browser', 'mcp', 'vscode'],
    bucketSize: 0.05,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'policy_enforcement',
    label: 'Policy-Durchsetzung',
    description: 'Anteil mit aktiver Managed Policy, Kill-Switch-Nutzungen und gesperrte Einstellungen.',
    kind: 'share',
    variants: ['browser', 'vscode', 'gateway', 'ai-blocker'],
    bucketSize: 0.05,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'ai_blocker_effect',
    label: 'KI-Blocker-Wirkung',
    description: 'Blockierte oder warnende Aufrufe nach Risk-Tier und Rollout-Stufe; nur Domains aus dem öffentlichen Manifest.',
    kind: 'count',
    variants: ['ai-blocker'],
    bucketSize: 5,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'latency_reliability',
    label: 'Latenz und Zuverlässigkeit',
    description: 'p95-Erkennungslatenz in Buckets, crash-freie Sitzungen, Native-Host-Fehler und Sync-Erfolg.',
    kind: 'duration',
    variants: ALL_VARIANTS,
    bucketSize: 50,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'retention',
    label: 'Retention',
    description: 'Wiederkehr nach 7, 30 und 90 Tagen als Kohorten-Summen.',
    kind: 'ratio',
    variants: ALL_VARIANTS,
    bucketSize: 0.05,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
  {
    id: 'audit_integrity',
    label: 'Audit-Integrität',
    description: 'Audit-Einträge, Verifikationsfehler (Ziel 0), Exporte und Alter des letzten Checkpoints.',
    kind: 'count',
    variants: ['browser', 'mcp', 'vscode', 'gateway', 'ai-blocker'],
    bucketSize: 5,
    epsilon: 0.1,
    minCellSize: DEFAULT_MIN_CELL_SIZE,
  },
];

export function findManagementMetric(id: string): ManagementMetric | undefined {
  return MANAGEMENT_METRICS.find((metric) => metric.id === id);
}
