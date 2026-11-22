import {
  BACKGROUND_REQUEST_TYPES,
  detectionCanceledResponse,
  type BackgroundOperationError,
  type BackgroundRequestType,
  type DetectPiiRequest,
  type DismissCriticalLocalAiModalResponse,
  type ForwardedDetectPiiRequest,
  type GetCachedNerStatusRequest,
  type GetNerStatusRequest,
  type GetWasmStatusRequest,
  type Message,
  type NerStatusResponse,
  type OpenOptionsPageRequest,
  type OperationAcknowledged,
  type ResponderFor,
  type SystemCompatibilityStatus,
  type SystemCompatibilityStatusResponse,
  type UpdateContentSettingsRequest,
  type WasmStatusResponse,
} from '../shared/protocol/message-types';
import { type Settings } from '../shared/protocol/settings-types';

import {
  backgroundOperationError,
  isBackgroundOperationError,
  sendMessageTyped,
} from '../shared/protocol/runtime-transport';
import type { StatusRead } from '../shared/protocol/status-read';
import { loadSettings, saveSettings } from '../shared/persistence/storage';
import {
  decodeNerStatusFailure,
  detectionOptionsFromSettings,
  notLoadedNerStatus,
  providerOffNerStatus,
} from '../shared/detection/detection-config';
import { errorMessage } from '../shared/protocol/error-message';
import { createCanceledDetectionTombstones } from '../shared/detection/detection-tombstones';
import {
  initializeCompanySecretsWithin,
  getCompanySecretsRuleSummaries,
} from './company-secrets/company-secrets-runtime';
import { readCompanySecretsStatus } from './company-secrets/company-secrets-status';
import { unauthorizedSenderDenial } from '../shared/protocol/message-authorization';
import {
  detectionOwnerScopes,
  forgetDetectionOwner,
  isDetectionOwner,
  rememberDetectionOwner,
} from './detection-ownership';
import { senderDetectionScope } from '../shared/detection/detection-owner-scope';
import {
  cancelDetectionBestEffort,
  isDetectionDocumentOpen,
  withDetectionOperation,
} from './offscreen-documents/offscreen-lifecycle';
import {
  applyCriticalRecommendation,
  dismissCriticalLocalAiModal,
  ensureSystemCheckResult,
  rerunSystemCheck,
  setLocalAiDetection,
} from './system-check-runtime';
import { persistResolvedNerModel, runLocalAiWarmup } from './local-ai-runtime';
import { recordSupportedPageVisibility } from './supported-page-activity-handler';
import { isAllowlistedOpenOptionsPageUrl } from './options-page-url';
import { ensureContentScriptSessionAccess } from './session-storage-access';
import { loadNerStatus, recordNerStatus } from './ner-status-cache';
import { createLogger } from '../shared/logging';

const logger = createLogger('PG:background');

const canceledDetectionTombstones = createCanceledDetectionTombstones();

const BACKGROUND_REQUEST_TYPE_SET: ReadonlySet<string> = new Set(BACKGROUND_REQUEST_TYPES);

type BackgroundRequest = Extract<Message, { type: BackgroundRequestType }>;

export function isBackgroundRequest(message: Message): message is BackgroundRequest {
  return BACKGROUND_REQUEST_TYPE_SET.has(message.type);
}

/** Project a system-check outcome onto the status reply its callers expect. */
function systemCheckStatusReply(
  outcome: StatusRead<SystemCompatibilityStatus>,
): SystemCompatibilityStatusResponse | BackgroundOperationError {
  return outcome.ok
    ? { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: outcome.value }
    : backgroundOperationError(outcome.error);
}

/** Project a dismissal outcome onto the reply shape its handler sends. */
function dismissReply(
  outcome: StatusRead<SystemCompatibilityStatus>,
): DismissCriticalLocalAiModalResponse | BackgroundOperationError {
  return outcome.ok
    ? { ok: true, payload: outcome.value }
    : backgroundOperationError(outcome.error);
}

async function handleDetectPii(
  message: DetectPiiRequest,
  sendResponse: ResponderFor<'DETECT_PII'>,
  ownerScope: string,
): Promise<void> {
  // A message can wake the worker without onStartup/onInstalled having
  // run, so resolve tenant rules before the offscreen pipeline is asked
  // to detect anything. The native-messaging call has no timeout of its
  // own, so wait a bounded amount: a wedged tenant host must not hang the
  // paste. On expiry the pipeline runs without company rules, and the
  // still-running resolver marks them dirty for the next operation.
  const readiness = await initializeCompanySecretsWithin();
  if (!readiness.settled) {
    logger.warn(
      readiness.reason === 'timeout'
        ? 'Tenant rules did not resolve before the detect deadline; detecting without them.'
        : 'Tenant rules failed to resolve; detecting without them.',
    );
  }
  const settings = await loadSettings();
  const config = detectionOptionsFromSettings(settings, message.payload.config);
  const request: ForwardedDetectPiiRequest = {
    ...message,
    payload: { ...message.payload, config, ownerScope },
  };
  // Forward to offscreen document and relay response back. If explicit
  // cancellation force-closes the offscreen document, translate the broken
  // message channel back into a normal cancellation response.
  try {
    const response = await withDetectionOperation(async () => {
      const forwardedResponse = await sendMessageTyped(request);
      if (
        !isBackgroundOperationError(forwardedResponse) &&
        forwardedResponse.type === 'PII_RESULT'
      ) {
        await persistResolvedNerModel(forwardedResponse.payload.nerStatus, config);
      }
      return forwardedResponse;
    });
    sendResponse(response);
  } catch (err) {
    if (canceledDetectionTombstones.consume(message.payload.requestId)) {
      sendResponse(detectionCanceledResponse(message.payload.requestId));
      return;
    }
    sendResponse(backgroundOperationError(err));
  }
}

async function handleGetNerStatus(
  message: GetNerStatusRequest,
  sendResponse: ResponderFor<'GET_NER_STATUS'>,
): Promise<void> {
  const settings = await loadSettings();
  const config = detectionOptionsFromSettings(settings, message.payload?.config);
  if (config.ner_provider === 'off') {
    sendResponse({
      type: 'NER_STATUS',
      payload: providerOffNerStatus(config.ner_model),
    } satisfies NerStatusResponse);
    return;
  }

  const request: GetNerStatusRequest = {
    type: 'GET_NER_STATUS',
    // A status read asks which runtime to report, not how to detect: send the
    // caller-intent fields and keep the detector thresholds in the background.
    payload: {
      config: {
        ner_provider: config.ner_provider,
        ner_model: config.ner_model,
        ner_webgpu_dtype: config.ner_webgpu_dtype,
      },
    },
  };
  try {
    const response = await withDetectionOperation(() => sendMessageTyped(request));
    if (isBackgroundOperationError(response)) {
      sendResponse({
        type: 'NER_STATUS',
        payload: decodeNerStatusFailure(config.ner_provider, response.error, config.ner_model)
          .status,
      } satisfies NerStatusResponse);
      return;
    }
    // This is a live read of the document this worker just used; recording it
    // keeps the boot-free route current for the surfaces that follow.
    await recordNerStatus(response.payload);
    sendResponse(response);
  } catch (err) {
    sendResponse({
      type: 'NER_STATUS',
      payload: decodeNerStatusFailure(config.ner_provider, errorMessage(err), config.ner_model)
        .status,
    } satisfies NerStatusResponse);
  }
}

/**
 * Answer from the status the detection document last reported, so a surface
 * that only renders a pill never opens the document (and loads the pipeline)
 * just to ask. A status recorded for another provider mode describes a
 * different runtime than the one now configured, so it is replaced by the
 * matching "not loaded" answer.
 */
async function handleGetCachedNerStatus(
  _message: GetCachedNerStatusRequest,
  sendResponse: ResponderFor<'GET_CACHED_NER_STATUS'>,
): Promise<void> {
  const settings = await loadSettings();
  if (settings.nerProvider === 'off') {
    sendResponse({
      type: 'NER_STATUS',
      payload: providerOffNerStatus(settings.nerModel),
    } satisfies NerStatusResponse);
    return;
  }

  const cached = await loadNerStatus();
  sendResponse({
    type: 'NER_STATUS',
    payload:
      cached && cached.mode === settings.nerProvider
        ? cached
        : notLoadedNerStatus(settings.nerProvider, settings.nerModel),
  } satisfies NerStatusResponse);
}

async function handleGetWasmStatus(
  _message: GetWasmStatusRequest,
  sendResponse: ResponderFor<'GET_WASM_STATUS'>,
): Promise<void> {
  const answer = (payload: WasmStatusResponse['payload']): void =>
    sendResponse({ type: 'WASM_STATUS', payload } satisfies WasmStatusResponse);

  // No detection document means no WASM instance. Creating one to answer
  // would load the engine just to report that it is loaded.
  if (!isDetectionDocumentOpen()) {
    answer({ loaded: false });
    return;
  }

  try {
    sendResponse(await sendMessageTyped({ type: 'GET_WASM_STATUS' }));
  } catch (err) {
    sendResponse(backgroundOperationError(err));
  }
}

async function handleOpenOptionsPage(
  message: OpenOptionsPageRequest,
  sendResponse: ResponderFor<'OPEN_OPTIONS_PAGE'>,
): Promise<void> {
  if (!isAllowlistedOpenOptionsPageUrl(message.payload.url)) {
    // Defense in depth: the request may come from any context sharing
    // chrome.runtime. Only our own options page may be opened — anything
    // else (arbitrary https page, javascript: URL, vendored page) is
    // logged and rejected instead of opened in a new tab.
    logger.warn('OPEN_OPTIONS_PAGE blocked non-allowlisted URL:', message.payload.url);
    sendResponse(backgroundOperationError('OPEN_OPTIONS_PAGE URL is not the options page'));
    return;
  }
  await chrome.tabs.create({ url: message.payload.url });
  sendResponse({ ok: true } satisfies OperationAcknowledged);
}

/**
 * Persist the only settings a content script owns.
 *
 * The allowlist arrives as the caller's complete list, not a delta: it
 * replaces the stored list, so the caller must send every entry it means to
 * keep. The patch is rebuilt from the two named fields — never spread from the
 * payload — so this handler cannot become a general settings writer if the
 * request shape grows.
 */
async function handleUpdateContentSettings(
  message: UpdateContentSettingsRequest,
  sendResponse: ResponderFor<'UPDATE_CONTENT_SETTINGS'>,
): Promise<void> {
  const patch: Partial<Settings> = {};
  if (message.payload.allowlist !== undefined) patch.allowlist = message.payload.allowlist;
  if (message.payload.cancelDetectionBehavior !== undefined) {
    patch.cancelDetectionBehavior = message.payload.cancelDetectionBehavior;
  }
  await saveSettings(patch);
  sendResponse({ ok: true } satisfies OperationAcknowledged);
}

type HandlerFor<T extends BackgroundRequestType> = (
  message: Extract<BackgroundRequest, { type: T }>,
  sender: chrome.runtime.MessageSender,
  sendResponse: ResponderFor<T>,
) => Promise<void>;

/**
 * The message router, as data.
 *
 * The mapped type makes the table exhaustive over the protocol's request
 * types: adding a request without a handler (or a handler without a request)
 * fails compilation instead of silently reaching a default branch. Tests read
 * these keys directly rather than parsing this file.
 */
export const BACKGROUND_HANDLERS: { [T in BackgroundRequestType]: HandlerFor<T> } = {
  DETECT_PII: async (message, sender, sendResponse) => {
    const { requestId } = message.payload;
    // Register ownership before the first await: a cancel can arrive while
    // the handler is still resolving tenant rules.
    rememberDetectionOwner(requestId, sender);
    await handleDetectPii(message, sendResponse, senderDetectionScope(sender)).finally(() =>
      forgetDetectionOwner(requestId, sender),
    );
  },

  CANCEL_DETECTION: async (message, sender, sendResponse) => {
    const { requestId } = message.payload;
    // Ids are caller-local, so a cancel is only meaningful from the context
    // that started the detection. Denying unknown ids also keeps an
    // attacker from arming tombstones for another tab's request.
    if (!isDetectionOwner(requestId, sender)) {
      logger.warn('Rejected cancellation from a non-owning caller', {
        requestId,
        senderScope: senderDetectionScope(sender),
        ownerScopes: detectionOwnerScopes(requestId),
      });
      sendResponse(unauthorizedSenderDenial());
      return;
    }
    canceledDetectionTombstones.remember(requestId);
    sendResponse(detectionCanceledResponse(requestId));
    void cancelDetectionBestEffort(requestId, senderDetectionScope(sender));
  },

  GET_NER_STATUS: (message, _sender, sendResponse) => handleGetNerStatus(message, sendResponse),

  GET_CACHED_NER_STATUS: (message, _sender, sendResponse) =>
    handleGetCachedNerStatus(message, sendResponse),

  GET_WASM_STATUS: (message, _sender, sendResponse) => handleGetWasmStatus(message, sendResponse),

  OPEN_OPTIONS_PAGE: (message, _sender, sendResponse) =>
    handleOpenOptionsPage(message, sendResponse),

  GET_SYSTEM_COMPATIBILITY_STATUS: async (_message, _sender, sendResponse) => {
    // This is the content script's activation round-trip, and its session-area
    // read follows the reply. Do not answer until content scripts may actually
    // read `chrome.storage.session`.
    await ensureContentScriptSessionAccess();
    sendResponse(systemCheckStatusReply(await ensureSystemCheckResult()));
  },

  WARM_UP_LOCAL_AI: async (message, _sender, sendResponse) => {
    const settings = await loadSettings();
    const payload = await runLocalAiWarmup(settings, message.payload?.config);
    // Record before replying: the caller's follow-up cached read must observe
    // the outcome of this warm-up, not the status that preceded it.
    await recordNerStatus(payload);
    sendResponse({ type: 'NER_STATUS', payload } satisfies NerStatusResponse);
  },

  SUPPORTED_PAGE_ACTIVITY: async (message, sender, sendResponse) => {
    await recordSupportedPageVisibility(sender, message.payload.visible);
    sendResponse({ ok: true } satisfies OperationAcknowledged);
  },

  UPDATE_CONTENT_SETTINGS: (message, _sender, sendResponse) =>
    handleUpdateContentSettings(message, sendResponse),

  RE_RUN_SYSTEM_CHECK: async (_message, _sender, sendResponse) => {
    const outcome = await rerunSystemCheck();
    if (!outcome.ok) {
      sendResponse(backgroundOperationError(outcome.error));
      return;
    }
    sendResponse({
      type: 'SYSTEM_CHECK_RERUN_RESULT',
      payload: outcome.value.status,
      pendingCriticalRecommendation: outcome.value.pendingCriticalRecommendation,
    });
  },

  APPLY_CRITICAL_RECOMMENDATION: async (message, _sender, sendResponse) => {
    sendResponse(
      systemCheckStatusReply(await applyCriticalRecommendation(message.payload.accepted)),
    );
  },

  DISMISS_CRITICAL_LOCAL_AI_MODAL: async (_message, _sender, sendResponse) => {
    sendResponse(dismissReply(await dismissCriticalLocalAiModal()));
  },

  SET_LOCAL_AI_DETECTION: async (message, _sender, sendResponse) => {
    sendResponse(systemCheckStatusReply(await setLocalAiDetection(message.payload.enabled)));
  },

  GET_COMPANY_SECRETS_STATUS: async (_message, _sender, sendResponse) => {
    // Waking the worker for this read is normal: the popup asks when it opens.
    // No sync is started here; the status names the last completed one.
    sendResponse({
      type: 'COMPANY_SECRETS_STATUS',
      payload: {
        status: await readCompanySecretsStatus(),
        rules: getCompanySecretsRuleSummaries(),
      },
    });
  },
};

/**
 * Dispatch through the table without narrowing every call site.
 *
 * `BACKGROUND_HANDLERS[type]` is only callable once the request type is a
 * single member, so the lookup goes through one generic step; the mapped table
 * then proves the handler's parameter matches the request it is keyed by.
 */
function invokeHandler<T extends BackgroundRequestType>(
  type: T,
  message: Extract<BackgroundRequest, { type: T }>,
  sender: chrome.runtime.MessageSender,
  sendResponse: ResponderFor<BackgroundRequestType>,
): Promise<void> {
  return BACKGROUND_HANDLERS[type](message, sender, sendResponse);
}

export async function handleMessage(
  message: BackgroundRequest,
  sender: chrome.runtime.MessageSender,
  sendResponse: ResponderFor<BackgroundRequestType>,
): Promise<void> {
  await invokeHandler(message.type, message, sender, sendResponse);
}
