/**
 * The one seam between the background and the Company Secrets native host.
 *
 * The host is a Win32 companion process, so transport failures are routine
 * outside managed deployments. This module owns the host name and the request
 * shape; the sync owns what a reply means. Keeping the call in one place means
 * a later `GET_STATUS` request or a test seam does not have to reach into the
 * sync's policy code.
 */

/** Registered native-messaging host name (`com.privacyguardrail.secrets`). */
export const NATIVE_MESSAGING_HOST = 'com.privacyguardrail.secrets';

/** Ask the host for the rules it is currently serving. */
export interface CompanyRulesResponse {
  success?: boolean;
  rules?: unknown;
  pack?: unknown;
  code?: unknown;
  error?: unknown;
}

export async function requestCompanyRules(): Promise<CompanyRulesResponse | undefined> {
  return chrome.runtime.sendNativeMessage(NATIVE_MESSAGING_HOST, { type: 'GET_RULES' });
}
