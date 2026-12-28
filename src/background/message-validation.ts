/**
 * Validate runtime messages before the background acts on them.
 *
 * `chrome.runtime.onMessage` is only delivered to this extension, but the
 * sender context still matters: a content script must not be able to read the
 * audit log, disable Local AI, or open an arbitrary URL. This module binds
 * each message type to the contexts that legitimately send it and checks the
 * sender identity and URL before the payload is trusted.
 */

import { DEFAULT_SETTINGS } from '../shared/constants';
import { isUrlOnCuratedSite } from '../shared/url-matching';
import { isCustomContentHost } from './custom-sites';

export type SenderContext = 'content' | 'options' | 'popup' | 'offscreen' | 'unknown';

const ALLOWED_CONTEXTS: Record<string, readonly SenderContext[]> = {
  DETECT_PII: ['content', 'popup', 'options'],
  CANCEL_DETECTION: ['content'],
  GET_NER_STATUS: ['content', 'popup', 'options'],
  LOG_FEEDBACK: ['content'],
  OPEN_OPTIONS_PAGE: ['content', 'popup', 'options'],
  GET_SYSTEM_COMPATIBILITY_STATUS: ['content', 'popup', 'options'],
  SET_LOCAL_AI_DETECTION: ['options'],
  WARM_UP_LOCAL_AI: ['options'],
  SUPPORTED_PAGE_ACTIVITY: ['content'],
  DISMISS_CRITICAL_LOCAL_AI_MODAL: ['content'],
  RE_RUN_SYSTEM_CHECK: ['options'],
  APPLY_CRITICAL_RECOMMENDATION: ['options'],
  AUDIT_APPEND: ['content', 'options', 'popup'],
  AUDIT_QUERY: ['options'],
  AUDIT_VERIFY: ['options'],
  AUDIT_EXPORT: ['options'],
  VAULT_ACTIVITY: ['content', 'options', 'popup'],
  SYNC_CUSTOM_SITES: ['options'],
  ADAPTER_HEALTH: ['content'],
  GET_COMPANY_SECRETS_STATUS: ['popup', 'options'],
  GET_SIEM_STATUS: ['options'],
  VALIDATE_SIEM_CONFIG: ['options'],
  ROLLBACK_COMPANY_RULES: ['options'],
  APPLY_DEV_COMPANY_RULES: ['options'],
  CLEAR_DEV_COMPANY_RULES: ['options'],
};

export interface MessageValidationResult {
  ok: boolean;
  context: SenderContext;
  type?: string;
  reason?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function senderContext(
  sender: chrome.runtime.MessageSender,
  runtimeId: string = chrome.runtime.id,
): SenderContext {
  if (!sender || sender.id !== runtimeId) return 'unknown';
  const url = sender.url ?? '';
  const extensionPrefix = `chrome-extension://${runtimeId}/`;
  if (url.startsWith(`${extensionPrefix}options/`)) return 'options';
  if (url.startsWith(`${extensionPrefix}popup/`)) return 'popup';
  if (url.startsWith(`${extensionPrefix}offscreen/`)) return 'offscreen';
  if (sender.tab) {
    let hostname = '';
    try {
      hostname = new URL(url).hostname;
    } catch {
      // A tab sender without a parseable URL is not a content-script sender.
    }
    if (isUrlOnCuratedSite(url, DEFAULT_SETTINGS.curatedUrls) || isCustomContentHost(hostname)) {
      return 'content';
    }
  }
  return 'unknown';
}

function validDetectPayload(payload: unknown): boolean {
  if (!isRecord(payload)) return false;
  if (typeof payload.text !== 'string' || payload.text.length === 0) return false;
  if (typeof payload.requestId !== 'string' || payload.requestId.length === 0) return false;
  return payload.config === undefined || isRecord(payload.config);
}

function validFeedbackPayload(payload: unknown): boolean {
  if (!isRecord(payload)) return false;
  return (
    typeof payload.text === 'string'
    && (typeof payload.detectedType === 'string' || payload.detectedType === null)
    && typeof payload.correctedType === 'string'
    && typeof payload.context === 'string'
    && typeof payload.timestamp === 'number'
  );
}

function validOptionsUrl(url: unknown, runtimeId: string): boolean {
  return typeof url === 'string' && url.startsWith(`chrome-extension://${runtimeId}/`);
}

function validPayload(type: string, payload: unknown, runtimeId: string): boolean {
  switch (type) {
    case 'DETECT_PII':
      return validDetectPayload(payload);
    case 'ADAPTER_HEALTH': {
      if (!isRecord(payload)) return false;
      return typeof payload.host === 'string'
        && typeof payload.adapter === 'string'
        && typeof payload.status === 'string'
        && typeof payload.inputFound === 'boolean'
        && typeof payload.responseCount === 'number'
        && typeof payload.userMessageCount === 'number'
        && typeof payload.checkedAt === 'number';
    }
    case 'APPLY_DEV_COMPANY_RULES':
      return isRecord(payload) && payload.bundle !== undefined;
    case 'CANCEL_DETECTION':
      return isRecord(payload) && typeof payload.requestId === 'string' && payload.requestId.length > 0;
    case 'LOG_FEEDBACK':
      return validFeedbackPayload(payload);
    case 'OPEN_OPTIONS_PAGE':
      return isRecord(payload) && validOptionsUrl(payload.url, runtimeId);
    case 'SET_LOCAL_AI_DETECTION':
      return isRecord(payload) && typeof payload.enabled === 'boolean';
    case 'SUPPORTED_PAGE_ACTIVITY':
      return isRecord(payload) && typeof payload.visible === 'boolean';
    case 'APPLY_CRITICAL_RECOMMENDATION':
      return isRecord(payload) && typeof payload.accepted === 'boolean';
    case 'AUDIT_APPEND':
      return isRecord(payload) && typeof payload.type === 'string';
    case 'AUDIT_QUERY':
      return payload === undefined
        || (isRecord(payload) && (payload.limit === undefined || typeof payload.limit === 'number'));
    case 'GET_NER_STATUS':
    case 'WARM_UP_LOCAL_AI':
      return payload === undefined || isRecord(payload);
    default:
      return true;
  }
}

/**
 * Validate one runtime message. `runtimeId` is injectable for tests; production
 * callers use the extension's own runtime id.
 */
export function validateBackgroundMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  runtimeId: string = chrome.runtime.id,
): MessageValidationResult {
  const context = senderContext(sender, runtimeId);
  if (!isRecord(message) || typeof message.type !== 'string') {
    return { ok: false, context, reason: 'invalid-message' };
  }
  const type = message.type;
  const allowed = ALLOWED_CONTEXTS[type];
  if (!allowed) {
    return { ok: false, context, type, reason: 'unknown-type' };
  }
  if (context === 'unknown') {
    return { ok: false, context, type, reason: 'unknown-sender' };
  }
  if (!allowed.includes(context)) {
    return { ok: false, context, type, reason: 'sender-not-allowed' };
  }
  if (!validPayload(type, message.payload, runtimeId)) {
    return { ok: false, context, type, reason: 'invalid-payload' };
  }
  return { ok: true, context, type };
}
