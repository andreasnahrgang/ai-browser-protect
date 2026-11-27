import { writable, type Writable } from 'svelte/store';
import { loadSettings } from '../shared/storage';
import { detectionOptionsFromSettings } from '../shared/detection-config';
import { buildRuleTestMatches, type RuleTestMatch } from '../shared/rule-test-console';
import {
  ADAPTER_HEALTH_STORAGE_KEY,
  parseAdapterHealth,
  type AdapterHealthReport,
} from '../shared/adapter-health';
import {
  RULE_HITS_STORAGE_KEY,
  buildRuleDiagnostics,
  type RuleDiagnosticsSnapshot,
} from '../shared/rule-diagnostics';
import {
  COMPANY_SECRETS_SYNC_LOG_KEY,
  COMPANY_SECRET_STORAGE_KEYS,
  parseCompanySecretsPackStatus,
  type CompanySecretsPackStatus,
} from '../shared/company-secrets';

export type RulesModel = {
  ruleDiagnostics: Writable<RuleDiagnosticsSnapshot | null>;
  adapterHealth: Writable<Record<string, AdapterHealthReport>>;
  packStatus: Writable<CompanySecretsPackStatus | null>;
  refreshRuleDiagnostics: () => Promise<void>;
  refreshAdapterHealth: () => Promise<void>;
  refreshPackStatus: () => Promise<void>;
  clearRuleDiagnostics: () => Promise<void>;
  testRules: (text: string) => Promise<{ matches: RuleTestMatch[]; error?: string }>;
  grantCustomSite: (host: string) => Promise<boolean>;
};

export function createRulesModel(): RulesModel {
  const ruleDiagnostics = writable<RuleDiagnosticsSnapshot | null>(null);
  const adapterHealth = writable<Record<string, AdapterHealthReport>>({});
  const packStatus = writable<CompanySecretsPackStatus | null>(null);

  async function refreshRuleDiagnostics(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;
    try {
      const [cacheStored, logStored, hitsStored] = await Promise.all([
        chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.CACHE),
        chrome.storage.local.get(COMPANY_SECRETS_SYNC_LOG_KEY),
        chrome.storage.local.get(RULE_HITS_STORAGE_KEY),
      ]);
      ruleDiagnostics.set(buildRuleDiagnostics({
        cache: cacheStored[COMPANY_SECRET_STORAGE_KEYS.CACHE],
        log: logStored[COMPANY_SECRETS_SYNC_LOG_KEY],
        hits: hitsStored[RULE_HITS_STORAGE_KEY],
      }));
    } catch {
      // Diagnostics are optional; the card keeps its last state.
    }
  }

  async function grantCustomSite(host: string): Promise<boolean> {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) return false;
    const granted = await chrome.permissions.request({ origins: [`https://${host}/*`] });
    if (granted) {
      await chrome.runtime.sendMessage({ type: 'SYNC_CUSTOM_SITES' }).catch(() => undefined);
    }
    return granted;
  }

  async function testRules(text: string): Promise<{ matches: RuleTestMatch[]; error?: string }> {
    const settings = await loadSettings();
    const requestId = `rule-test-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'DETECT_PII',
        payload: { text, requestId, config: detectionOptionsFromSettings(settings), testConsole: true },
      });
      if (response?.type !== 'PII_RESULT') {
        return { matches: [], error: 'Detection returned no result.' };
      }
      if (response.error) {
        return { matches: [], error: response.error };
      }
      return { matches: buildRuleTestMatches(response.payload.spans, text) };
    } catch (error) {
      return {
        matches: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async function refreshAdapterHealth(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;
    try {
      const stored = await chrome.storage.local.get(ADAPTER_HEALTH_STORAGE_KEY);
      adapterHealth.set(parseAdapterHealth(stored[ADAPTER_HEALTH_STORAGE_KEY]));
    } catch {
      // Diagnostics are optional.
    }
  }

  /**
   * Read the pack the background runs.
   *
   * Read from storage rather than asked of the host: a status read must not
   * wake the native host or trigger a sync just because the options page
   * opened.
   */
  async function refreshPackStatus(): Promise<void> {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;
    try {
      const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.STATUS);
      packStatus.set(parseCompanySecretsPackStatus(stored[COMPANY_SECRET_STORAGE_KEYS.STATUS]));
    } catch {
      // The status is optional.
    }
  }

  async function clearRuleDiagnostics(): Promise<void> {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.remove) {
      await chrome.storage.local.remove(RULE_HITS_STORAGE_KEY);
    }
    await refreshRuleDiagnostics();
  }

  return {
    ruleDiagnostics,
    adapterHealth,
    packStatus,
    refreshRuleDiagnostics,
    refreshAdapterHealth,
    refreshPackStatus,
    clearRuleDiagnostics,
    testRules,
    grantCustomSite,
  };
}
