/**
 * Native-messaging client for OS keystore wrapping of the vault data key.
 *
 * The NMH exposes VAULT_KEY_STATUS, WRAP_VAULT_KEY, UNWRAP_VAULT_KEY, and
 * DELETE_VAULT_KEY. The raw data key only crosses the local native-messaging
 * pipe; it is never sent over the network and never logged.
 */

import {
  base64ToBytes,
  bytesToBase64,
  type OsKeyProvider,
  type OsWrapInfo,
  type VaultBytes,
} from './vault-crypto';

const NATIVE_HOST = 'com.privacyguardrail.secrets';
const PROTOCOL_VERSION = 3;
const DATA_KEY_BYTES = 32;

const PROVIDERS: readonly OsKeyProvider[] = ['dpapi', 'keychain', 'libsecret'];

interface NativeResponse {
  success?: boolean;
  error?: string;
  provider?: string;
  keyId?: string;
  wrappedKey?: string;
  dataKey?: string;
  osKeystoreAvailable?: boolean;
}

export class OsKeyError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'nmh-unavailable'
      | 'keystore-unavailable'
      | 'wrap-failed'
      | 'unwrap-failed'
      | 'delete-failed'
      | 'invalid-response',
  ) {
    super(message);
    this.name = 'OsKeyError';
  }
}

function providerFrom(value: string | undefined): OsKeyProvider | null {
  return PROVIDERS.includes(value as OsKeyProvider) ? (value as OsKeyProvider) : null;
}

async function sendNative(request: Record<string, unknown>): Promise<NativeResponse> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendNativeMessage) {
    throw new OsKeyError('Native messaging is unavailable in this context.', 'nmh-unavailable');
  }
  try {
    const response = (await chrome.runtime.sendNativeMessage(NATIVE_HOST, {
      protocolVersion: PROTOCOL_VERSION,
      ...request,
    })) as NativeResponse | undefined;
    return response ?? {};
  } catch {
    throw new OsKeyError(
      'The native messaging host is not installed or could not be reached.',
      'nmh-unavailable',
    );
  }
}

export interface OsVaultKeyStatus {
  available: boolean;
  provider: OsKeyProvider | null;
}

export async function getOsVaultKeyStatus(): Promise<OsVaultKeyStatus> {
  try {
    const response = await sendNative({ type: 'VAULT_KEY_STATUS' });
    const provider = providerFrom(response.provider);
    return {
      available: response.success === true && response.osKeystoreAvailable === true && provider !== null,
      provider,
    };
  } catch {
    return { available: false, provider: null };
  }
}

function randomKeyId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function wrapVaultDataKeyWithOs(rawDataKey: VaultBytes): Promise<OsWrapInfo> {
  if (rawDataKey.length !== DATA_KEY_BYTES) {
    throw new OsKeyError('The vault data key has the wrong length.', 'wrap-failed');
  }
  const keyId = randomKeyId();
  const response = await sendNative({
    type: 'WRAP_VAULT_KEY',
    keyId,
    dataKey: bytesToBase64(rawDataKey),
  });
  const provider = providerFrom(response.provider);
  if (response.success !== true || !provider || response.keyId !== keyId) {
    throw new OsKeyError(
      response.error === 'os keystore wrap failed'
        ? 'The OS keystore could not protect the vault key.'
        : 'The native host returned an invalid wrap response.',
      response.error === 'os keystore wrap failed' ? 'wrap-failed' : 'invalid-response',
    );
  }
  return {
    provider,
    keyId,
    ...(response.wrappedKey ? { wrappedKey: response.wrappedKey } : {}),
  };
}

export async function unwrapVaultDataKeyWithOs(osWrap: OsWrapInfo): Promise<VaultBytes> {
  const response = await sendNative({
    type: 'UNWRAP_VAULT_KEY',
    keyId: osWrap.keyId,
    wrappedKey: osWrap.wrappedKey ?? '',
  });
  if (response.success !== true || typeof response.dataKey !== 'string') {
    throw new OsKeyError(
      'The OS keystore could not unlock the vault key.',
      'unwrap-failed',
    );
  }
  let raw: VaultBytes;
  try {
    raw = base64ToBytes(response.dataKey);
  } catch {
    throw new OsKeyError('The native host returned an invalid data key.', 'invalid-response');
  }
  if (raw.length !== DATA_KEY_BYTES) {
    throw new OsKeyError('The native host returned a data key of the wrong length.', 'invalid-response');
  }
  return raw;
}

/** Best-effort deletion when encryption is removed or the vault is reset. */
export async function deleteOsVaultKey(osWrap: OsWrapInfo): Promise<boolean> {
  try {
    const response = await sendNative({ type: 'DELETE_VAULT_KEY', keyId: osWrap.keyId });
    return response.success === true;
  } catch {
    return false;
  }
}
