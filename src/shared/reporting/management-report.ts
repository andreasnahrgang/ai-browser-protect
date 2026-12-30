/** Builds anonymized management reports from aggregate counters only. */

import { PRODUCT_NAME } from '../build-flags';
import { findManagementMetric, type ProductVariant } from './metric-catalog';
import { composeEpsilon, laplaceSample, roundToBucket, type RandomSource } from './privacy';
import { applyComplementarySuppression, carryForwardSuppression } from './suppression';

export interface RawMetricCell {
  readonly metricId: string;
  readonly variant: ProductVariant;
  readonly value: number;
  readonly denominator?: number;
}

export interface ReportCell {
  readonly metricId: string;
  readonly variant: ProductVariant;
  /** null when the cell is suppressed. */
  readonly value: number | null;
  readonly noisy: boolean;
}

export interface ManagementReport {
  readonly generatedFor: 'management';
  readonly cells: readonly ReportCell[];
  readonly epsilonSpent: number;
  readonly suppressedCells: number;
  readonly minCellSize: number;
}

export interface ReportOptions {
  readonly random?: RandomSource;
  readonly minCellSize?: number;
  /** Keys suppressed in an earlier report; kept hidden for consistency. */
  readonly previousSuppressed?: readonly string[];
}

const DEFAULT_RANDOM: RandomSource = () => Math.random();
const HARD_MIN = 5;

export function buildManagementReport(
  cells: readonly RawMetricCell[],
  options: ReportOptions = {},
): ManagementReport {
  const random = options.random ?? DEFAULT_RANDOM;
  const requestedMin = options.minCellSize ?? 20;
  const minCellSize = Math.max(requestedMin, HARD_MIN);
  const usedEpsilons = new Map<string, number>();
  const reported: ReportCell[] = [];

  for (const cell of cells) {
    const metric = findManagementMetric(cell.metricId);
    if (!metric) throw new Error(`Unknown management metric: ${cell.metricId}`);
    if (!metric.variants.includes(cell.variant)) {
      throw new Error(`Metric ${metric.id} does not cover variant ${cell.variant}.`);
    }
    if (!Number.isFinite(cell.value) || cell.value < 0) {
      throw new Error(`Metric ${metric.id} needs a non-negative finite value.`);
    }
    const cellMin = Math.max(minCellSize, metric.minCellSize);
    const basis = metric.kind === 'ratio' ? (cell.denominator ?? 0) : cell.value;
    const raw = metric.kind === 'ratio' ? (basis > 0 ? cell.value / basis : 0) : cell.value;
    const scale = metric.bucketSize / metric.epsilon;
    const noisy = Math.max(0, roundToBucket(raw + laplaceSample(scale, random), metric.bucketSize));
    const suppressed = basis < cellMin;
    reported.push({
      metricId: metric.id,
      variant: cell.variant,
      value: suppressed ? null : noisy,
      noisy: true,
    });
    usedEpsilons.set(metric.id, metric.epsilon);
  }

  let finalCells = applyComplementarySuppression(reported);
  if (options.previousSuppressed) {
    finalCells = carryForwardSuppression(finalCells, options.previousSuppressed);
  }

  return {
    generatedFor: 'management',
    cells: finalCells,
    epsilonSpent: composeEpsilon([...usedEpsilons.values()]),
    suppressedCells: finalCells.filter((cell) => cell.value === null).length,
    minCellSize,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Render the report as a self-contained management dashboard fragment. */
export function renderManagementReport(report: ManagementReport): string {
  const rows = report.cells
    .map((cell) => {
      const metric = findManagementMetric(cell.metricId);
      const label = metric ? metric.label : cell.metricId;
      const shown = cell.value === null ? '&lt;k' : String(cell.value);
      return `<tr><td>${escapeHtml(label)}</td><td>${escapeHtml(cell.variant)}</td><td>${shown}</td></tr>`;
    })
    .join('');
  return [
    '<section class="management-report">',
    `<header><h2>${PRODUCT_NAME}</h2>`,
    `<p>Privacy-Budget: ε ${report.epsilonSpent.toFixed(2)} · k = ${report.minCellSize} · unterdrückte Zellen: ${report.suppressedCells}</p>`,
    '</header>',
    '<table><thead><tr><th>Metrik</th><th>Variante</th><th>Wert</th></tr></thead>',
    `<tbody>${rows}</tbody></table>`,
    '<p>Alle Werte sind aggregiert und verrauscht. Zellen unter der k-Schwelle werden nicht angezeigt.</p>',
    '</section>',
  ].join('\n');
}
