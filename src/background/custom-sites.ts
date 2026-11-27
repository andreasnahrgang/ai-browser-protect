/**
 * Policy-provided custom chat hosts.
 *
 * Chrome cannot grant host access from managed policy. The policy lists the
 * hosts; the operator grants each origin once in the options page, and the
 * background registers the same content scripts dynamically.
 */

import { DEFAULT_CURATED_URLS } from '../shared/constants';
import { loadSettings } from '../shared/storage';

const SCRIPT_PREFIX = 'pg-custom-site-';
const BUILT_IN_HOSTS = new Set(DEFAULT_CURATED_URLS.map((url) => new URL(url).hostname));

let customContentHosts = new Set<string>();

export function isCustomContentHost(hostname: string): boolean {
  return customContentHosts.has(hostname.toLowerCase());
}

export function setCustomContentHostsForTests(hosts: readonly string[]): void {
  customContentHosts = new Set(hosts.map((host) => host.toLowerCase()));
}

export async function syncCustomSites(): Promise<string[]> {
  const scripting = chrome.scripting;
  if (!scripting?.registerContentScripts || !chrome.permissions?.contains) return [];

  const settings = await loadSettings();
  const hosts = settings.customSites.filter((host) => !BUILT_IN_HOSTS.has(host));

  const existing = await scripting.getRegisteredContentScripts();
  const stale = existing.filter((script) => script.id.startsWith(SCRIPT_PREFIX)).map((script) => script.id);
  if (stale.length > 0) {
    await scripting.unregisterContentScripts({ ids: stale });
  }

  const registered: string[] = [];
  const scripts: chrome.scripting.RegisteredContentScript[] = [];

  for (const host of hosts) {
    const origin = `https://${host}/*`;
    const granted = await chrome.permissions.contains({ origins: [origin] });
    if (!granted) continue;
    registered.push(host);
    scripts.push({
      id: `${SCRIPT_PREFIX}content-${host}`,
      matches: [origin],
      js: ['content/content-script.js'],
      runAt: 'document_start',
    });
    scripts.push({
      id: `${SCRIPT_PREFIX}page-${host}`,
      matches: [origin],
      js: ['content/clipboard-interceptor-page.js'],
      runAt: 'document_start',
      world: 'MAIN',
    });
  }

  customContentHosts = new Set(registered);
  if (scripts.length > 0) {
    await scripting.registerContentScripts(scripts);
  }
  return registered;
}
