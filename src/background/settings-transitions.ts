import type { Settings } from '../shared/protocol/settings-types';
import type { CompanySecretsConfig } from '../shared/protocol/company-secrets';

import { createLogger, fireAndForget } from '../shared/logging';
import {
  closeOffscreenBestEffort,
  scheduleOffscreenIdleUnload,
} from './offscreen-documents/offscreen-lifecycle';
import { reinitializeCompanySecrets } from './company-secrets/company-secrets-runtime';
import { updateActiveTabIcon } from './tab-icon';

const logger = createLogger('PG:background');

/**
 * Every field of {@link CompanySecretsConfig}. The `satisfies` clause turns a
 * new config field into a compile error here, so the predicate below cannot
 * silently stop noticing changes to it.
 */
const COMPANY_SECRETS_CONFIG_KEYS = {
  enabled: true,
  syncIntervalMinutes: true,
  fallbackToCache: true,
  maxCacheAgeHours: true,
  starterPackEnabled: true,
} satisfies Record<keyof CompanySecretsConfig, true>;

/**
 * Whether a settings write changed anything the tenant rules depend on.
 */
function companySecretsConfigChanged(previousSettings: Settings, nextSettings: Settings): boolean {
  return (Object.keys(COMPANY_SECRETS_CONFIG_KEYS) as (keyof CompanySecretsConfig)[]).some(
    (key) => previousSettings.companySecrets[key] !== nextSettings.companySecrets[key],
  );
}

/**
 * Apply the runtime transitions a stored settings change requires.
 *
 * Takes already-parsed settings: the storage listener normalizes both stored
 * records before calling, so a legacy record without the dtype reads as the
 * default here rather than as a change. Kept free of module-scope behaviour so
 * it can be imported and awaited by tests without executing the service-worker
 * bootstrap; the storage listener is only an adapter and deliberately does not
 * delay Chrome's storage event.
 */
export async function applySettingsChange(
  previousSettings: Settings,
  nextSettings: Settings,
): Promise<void> {
  const mustCloseOffscreen =
    // Detection switched off entirely: no runtime is needed at all.
    nextSettings.nerProvider === 'off' ||
    // The global toggle stops all detection, so keeping the NER model in
    // memory only burns RAM. Tear it down on the off-transition; leaving it
    // alone on other writes while disabled avoids needless churn.
    (previousSettings.enabled && !nextSettings.enabled) ||
    // A loaded pipeline pins its ONNX artifact (and its GPU/wasm memory).
    // Closing the offscreen document frees it; the next detection recreates
    // the document and loads the newly selected artifact.
    previousSettings.nerWebGpuDtype !== nextSettings.nerWebGpuDtype;
  await (mustCloseOffscreen ? closeOffscreenBestEffort() : scheduleOffscreenIdleUnload());
  if (companySecretsConfigChanged(previousSettings, nextSettings)) {
    // Tenant rules and the sync alarm are resolved per worker lifetime; a
    // policy change must not wait for a worker restart.
    await reinitializeCompanySecrets();
  }
  void fireAndForget(updateActiveTabIcon(), 'settings-change icon refresh', logger);
}
