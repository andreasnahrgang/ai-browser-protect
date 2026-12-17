/** Additive secret sharing for aggregate-only telemetry: no party sees a contribution. */

import type { RandomSource } from './privacy';

export interface AggregateContribution {
  readonly metricId: string;
  readonly variant: string;
  readonly period: string;
  /** One share per aggregation party; their sum is the contribution. */
  readonly shares: readonly number[];
}

export function splitIntoShares(value: number, parties: number, random: RandomSource): number[] {
  if (parties < 2) throw new Error('At least two aggregation parties are required.');
  if (!Number.isSafeInteger(value)) throw new Error('Only integer counts can be shared.');
  const shares: number[] = [];
  let sum = 0;
  for (let index = 0; index < parties - 1; index += 1) {
    const share = Math.floor(random() * 1000);
    shares.push(share);
    sum += share;
  }
  shares.push(value - sum);
  return shares;
}

export function aggregateShares(partyShares: readonly (readonly number[])[]): number {
  return partyShares.reduce(
    (total, shares) => total + shares.reduce((sum, share) => sum + share, 0),
    0,
  );
}

export function buildContribution(
  metricId: string,
  variant: string,
  period: string,
  value: number,
  parties: number,
  random: RandomSource,
): AggregateContribution {
  return { metricId, variant, period, shares: splitIntoShares(value, parties, random) };
}

/** Sum shares per key and party, as the aggregator would, then expose only totals. */
export function aggregateContributions(
  contributions: readonly AggregateContribution[],
  parties: number,
): Map<string, number> {
  const partyShares = new Map<string, number[]>();
  for (const contribution of contributions) {
    if (contribution.shares.length !== parties) {
      throw new Error(`Contribution for ${contribution.metricId} needs ${parties} shares.`);
    }
    const key = `${contribution.metricId}:${contribution.variant}:${contribution.period}`;
    const sums = partyShares.get(key) ?? new Array<number>(parties).fill(0);
    contribution.shares.forEach((share, index) => {
      sums[index] = (sums[index] ?? 0) + share;
    });
    partyShares.set(key, sums);
  }
  const totals = new Map<string, number>();
  for (const [key, shares] of partyShares) totals.set(key, aggregateShares([shares]));
  return totals;
}
