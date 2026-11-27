/**
 * Adapter health canaries.
 *
 * A canary checks that the site adapter still finds a composer. Response
 * counts are informational; a fresh conversation legitimately has none.
 */

import type { SiteAdapter } from '../content/site-adapters/adapter-interface';

export const ADAPTER_HEALTH_STORAGE_KEY = 'pg_adapter_health';
export const ADAPTER_HEALTH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type AdapterHealthStatus = 'ok' | 'missing-input';

export interface AdapterHealthReport {
  host: string;
  adapter: string;
  status: AdapterHealthStatus;
  inputFound: boolean;
  responseCount: number;
  userMessageCount: number;
  checkedAt: number;
}

export function checkAdapterHealth(
  adapter: Pick<SiteAdapter, 'name' | 'getInputElement' | 'getResponseElements' | 'getUserMessageElements'>,
  hostname: string,
  now = Date.now(),
): AdapterHealthReport {
  const input = adapter.getInputElement();
  const responses = adapter.getResponseElements();
  const userMessages = adapter.getUserMessageElements?.() ?? [];
  return {
    host: hostname.toLowerCase(),
    adapter: adapter.name,
    status: input ? 'ok' : 'missing-input',
    inputFound: input !== null,
    responseCount: responses.length,
    userMessageCount: userMessages.length,
    checkedAt: now,
  };
}

export function isAdapterHealthStale(
  report: Pick<AdapterHealthReport, 'checkedAt'>,
  now = Date.now(),
  maxAgeMs = ADAPTER_HEALTH_MAX_AGE_MS,
): boolean {
  return now - report.checkedAt > maxAgeMs;
}

export function parseAdapterHealth(raw: unknown): Record<string, AdapterHealthReport> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, AdapterHealthReport> = {};
  for (const [host, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const report = value as Partial<AdapterHealthReport>;
    if (
      typeof report.adapter !== 'string'
      || (report.status !== 'ok' && report.status !== 'missing-input')
      || typeof report.inputFound !== 'boolean'
      || typeof report.responseCount !== 'number'
      || typeof report.userMessageCount !== 'number'
      || typeof report.checkedAt !== 'number'
    ) {
      continue;
    }
    result[host] = {
      host,
      adapter: report.adapter,
      status: report.status,
      inputFound: report.inputFound,
      responseCount: report.responseCount,
      userMessageCount: report.userMessageCount,
      checkedAt: report.checkedAt,
    };
  }
  return result;
}
