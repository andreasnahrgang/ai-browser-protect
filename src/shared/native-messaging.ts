/**
 * The single native-messaging boundary.
 *
 * Every chrome.runtime.sendNativeMessage call in src/ goes through here
 * (enforced by tests/scripts/native-messaging-boundary.test.js). Callers branch
 * on the result kind instead of pre-checking API availability, so a missing
 * host or a missing permission degrades gracefully instead of throwing.
 *
 * The host name lives only in this module. Requests are passed through
 * verbatim: callers own their wire format (protocolVersion included).
 */

const NATIVE_HOST = 'com.privacyguardrail.secrets';

export type NativeMessageResponse = Record<string, unknown> & {
  success?: boolean;
  error?: string;
};

export type NativeHostResult =
  | { kind: 'ok'; response: NativeMessageResponse }
  | { kind: 'unavailable' }
  | { kind: 'error'; error: string };

/** Send one request to the native host. Never throws. */
export async function sendNativeMessage(
  request: Record<string, unknown>,
): Promise<NativeHostResult> {
  if (typeof chrome === 'undefined' || typeof chrome.runtime?.sendNativeMessage !== 'function') {
    return { kind: 'unavailable' };
  }
  try {
    const response = await chrome.runtime.sendNativeMessage(NATIVE_HOST, request);
    return { kind: 'ok', response: (response ?? {}) as NativeMessageResponse };
  } catch (error) {
    return { kind: 'error', error: error instanceof Error ? error.message : String(error) };
  }
}
