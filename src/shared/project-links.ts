import { createLogger, fireAndForget } from './logging';

export const PUBLIC_PROJECT_REPO_URL =
  'https://github.com/andreasnahrgang/privacy-guardrail-b2b-plus-company-secrets';

export const PUBLIC_PROJECT_LINKS = {
  repo: PUBLIC_PROJECT_REPO_URL,
  issues: `${PUBLIC_PROJECT_REPO_URL}/issues`,
  newIssue: `${PUBLIC_PROJECT_REPO_URL}/issues/new/choose`,
  privacy: `${PUBLIC_PROJECT_REPO_URL}/blob/main/PRIVACY.md`,
  security: `${PUBLIC_PROJECT_REPO_URL}/blob/main/SECURITY.md`,
  support: `${PUBLIC_PROJECT_REPO_URL}/blob/main/SUPPORT.md`,
  impressum: `${PUBLIC_PROJECT_REPO_URL}/blob/main/IMPRESSUM.md`,
  terms: `${PUBLIC_PROJECT_REPO_URL}/blob/main/TERMS.md`,
} as const;

export const PACKAGED_TERMS_PATH = 'TERMS.html';
export const TERMS_PUBLISHED = true;

const logger = createLogger('PG:links');

export function packagedTermsUrl(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(PACKAGED_TERMS_PATH);
  }

  return PUBLIC_PROJECT_LINKS.terms;
}

/**
 * Best-effort tab open for popup actions: they have no result surface, so the
 * rejection is logged instead of becoming an unhandled promise rejection.
 */
export function openExternalUrl(url: string): void {
  void fireAndForget(chrome.tabs.create({ url }), 'open external link', logger);
}

// The popup's launchers live beside the URLs they open, so a link change and
// the button that opens it are edited in one place.
export function openOptionsPage(): void {
  void fireAndForget(chrome.runtime.openOptionsPage(), 'open options page', logger);
}

export function openVaultOptions(): void {
  openExternalUrl(`${chrome.runtime.getURL('options/options.html')}#vault-section`);
}

export function openIssueReport(): void {
  openExternalUrl(PUBLIC_PROJECT_LINKS.newIssue);
}

export function openSecurityReport(): void {
  openExternalUrl(PUBLIC_PROJECT_LINKS.security);
}

export function openPrivacySupport(): void {
  openExternalUrl(PUBLIC_PROJECT_LINKS.support);
}

export function openPrivacyPolicy(): void {
  openExternalUrl(PUBLIC_PROJECT_LINKS.privacy);
}

export function openTermsOfUse(): void {
  openExternalUrl(packagedTermsUrl());
}

export function openImpressum(): void {
  openExternalUrl(PUBLIC_PROJECT_LINKS.impressum);
}

export const SECURITY_SUPPORT_EMAIL = 'pii@dfki.de';

/**
 * Single source of truth for the assistive/limits-of-detection disclaimer.
 * Kept in sync with PRIVACY.md §15, the store listing, and the README.
 */
export const LIMITS_DISCLAIMER =
  'Privacy Guardrail is assistive only and can miss or mis-flag sensitive content. Always review text before you send it.';

/**
 * EU AI Act Art. 50 transparency notice. Surfaced wherever Local AI is
 * presented (options System Compatibility card, popup protection status) so the
 * user is told detection relies on a local on-device AI model with limits.
 * Kept consistent with LIMITS_DISCLAIMER and the AI Act classification memo.
 */
export const AI_TRANSPARENCY_NOTICE =
  'Detection uses a local AI model that runs on your device. It can miss or mis-flag sensitive content, so review text before you send it.';
