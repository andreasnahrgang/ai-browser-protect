import {
  companyRulesErrorResponse,
  detectionCanceledResponse,
  type NerStatusResponse,
  type OffscreenPongResponse,
  type PiiResultResponse,
  type UpdateCompanyRulesResultResponse,
  type WasmStatusResponse,
} from '../shared/protocol/message-types';
import { asMessage } from '../shared/protocol/message-validation';
import { backgroundOperationError } from '../shared/protocol/runtime-transport';
import {
  createOffscreenCallerGate,
  handlerAnswersMessage,
  unauthorizedSenderDenial,
} from '../shared/protocol/message-authorization';
import { createCanceledDetectionTombstones } from '../shared/detection/detection-tombstones';
import { errorMessage } from '../shared/protocol/error-message';
import { isDebugEnabled, waitForDebugFlag } from './debug';
import { detectWithExternalNer, getNerStatus } from './detection';
import { isWasmLoaded, updateCompanyRules as wasmUpdateCompanyRules } from './wasm-bridge';
import { createDebugLogger } from '../shared/logging';
import { DETECTION_OFFSCREEN_URL } from '../shared/protocol/constants';

const logger = createDebugLogger('PG:offscreen', isDebugEnabled);

const activeDetections = new Map<string, { controller: AbortController; ownerScope: string }>();
const canceledDetections = createCanceledDetectionTombstones();

/**
 * Content scripts reach this document directly through chrome.runtime, so the
 * listener gates every message before it dispatches.
 */
const callerDenial = createOffscreenCallerGate('detection-offscreen', logger.warn);

/**
 * Offscreen document — receives DETECT_PII messages from the service worker,
 * runs the WASM detection pipeline, and returns results.
 *
 * The listener is a synchronous function: async branches (DETECT_PII,
 * UPDATE_COMPANY_RULES) return `true` to keep the message channel open and
 * call sendResponse when their work settles, matching the pattern used by
 * the service worker and the system-check offscreen document.
 */
chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  const message = asMessage(rawMessage, 'offscreen');
  if (!message) return false;
  if (!handlerAnswersMessage('detection-offscreen', message.type)) {
    return false;
  }

  // Every type this document answers is a background-to-offscreen request. A
  // rejected caller gets no reply: for the types the background also answers, a
  // denial here would race the background's reply for the single response slot;
  // for the rest, silence keeps the document from acknowledging a probe. The
  // gate has already logged the rejection.
  if (callerDenial(message.type, sender)) {
    return false;
  }

  if (message.type === 'OFFSCREEN_PING') {
    const pong: OffscreenPongResponse = {
      type: 'OFFSCREEN_PONG',
      payload: { url: DETECTION_OFFSCREEN_URL },
    };
    sendResponse(pong);
    return false;
  }

  if (message.type === 'CANCEL_DETECTION') {
    const { requestId, ownerScope } = message.payload;
    // The background has already authorized the cancel against the id's owner
    // and forwards that owner scope. Without it the executor cannot attribute
    // the id, so it refuses instead of arming a tombstone another tab's
    // detection would later consume.
    if (!ownerScope) {
      logger.warn('Rejected cancellation without an owner scope', {
        requestId,
        senderId: sender.id,
      });
      sendResponse(unauthorizedSenderDenial());
      return false;
    }
    const activeDetection = activeDetections.get(requestId);
    if (activeDetection) {
      if (activeDetection.ownerScope !== ownerScope) {
        logger.warn('Rejected cancellation from a different owner', {
          requestId,
          ownerScope,
          activeOwner: activeDetection.ownerScope,
        });
        sendResponse(unauthorizedSenderDenial());
        return false;
      }
      activeDetection.controller.abort();
      activeDetections.delete(requestId);
    } else {
      canceledDetections.remember(requestId);
    }
    sendResponse(detectionCanceledResponse(requestId));
    return false;
  }

  if (message.type === 'GET_NER_STATUS') {
    const { config } = message.payload ?? {};
    const response: NerStatusResponse = {
      type: 'NER_STATUS',
      payload: getNerStatus(config),
    };
    sendResponse(response);
    return false;
  }

  if (message.type === 'GET_WASM_STATUS') {
    const response: WasmStatusResponse = {
      type: 'WASM_STATUS',
      payload: { loaded: isWasmLoaded() },
    };
    sendResponse(response);
    return false;
  }

  if (message.type === 'UPDATE_COMPANY_RULES') {
    // The rule set is tenant policy; the caller gate above is what keeps a
    // content script (which shares `runtime.id`) from rewriting it directly.
    const { rules } = message.payload;
    wasmUpdateCompanyRules(rules)
      .then((report) => {
        const response: UpdateCompanyRulesResultResponse = {
          type: 'UPDATE_COMPANY_RULES_RESULT',
          payload: report,
        };
        sendResponse(response);
      })
      .catch((e) => {
        logger.error('Failed to update company rules:', e);
        sendResponse(companyRulesErrorResponse(errorMessage(e)));
      });
    return true; // keep channel open for the async response
  }

  if (message.type !== 'DETECT_PII') return false;

  const { text, requestId, config, ownerScope } = message.payload;
  // The background forwards every detection with the scope of the context that
  // minted the id; it is what a later cancellation is matched against. Without
  // one the id could not be attributed, so refuse it rather than derive a scope
  // from the forwarding context, which never matches the caller's.
  if (!ownerScope) {
    logger.warn('Rejected detection without an owner scope', {
      requestId,
      senderId: sender.id,
    });
    sendResponse(unauthorizedSenderDenial());
    return false;
  }
  if (canceledDetections.consume(requestId)) {
    sendResponse(detectionCanceledResponse(requestId));
    return false;
  }

  const startTime = performance.now();
  const abortController = new AbortController();
  activeDetections.set(requestId, {
    controller: abortController,
    ownerScope,
  });

  // The debug flag is read asynchronously when this document loads; wait for
  // it so the first breadcrumbs of the first request are not dropped.
  void (async () => {
    await waitForDebugFlag();
    logger.debug('DETECT_PII received', {
      requestId,
      textLength: text.length,
      config,
    });

    try {
      const { spans, nerMs, nerFailure, nerStatus } = await detectWithExternalNer(
        text,
        config,
        abortController.signal,
      );
      activeDetections.delete(requestId);
      const totalMs = Math.round(performance.now() - startTime);
      const response: PiiResultResponse = {
        type: 'PII_RESULT',
        payload: { requestId, spans, timings: { totalMs, nerMs }, nerFailure, nerStatus },
      };
      sendResponse(response);
    } catch (err) {
      activeDetections.delete(requestId);
      if (
        abortController.signal.aborted ||
        (err as { name?: string } | null)?.name === 'AbortError'
      ) {
        sendResponse(detectionCanceledResponse(requestId));
        return;
      }

      logger.error('Detection error:', err);
      // A failed run is an envelope, not a well-formed result: consumers
      // must treat it as "detection unavailable" rather than as an empty scan.
      sendResponse(backgroundOperationError(err));
    }
  })();

  return true; // keep channel open for async response
});

logger.log('Offscreen document ready');
