import type {
  CancelDetectionRequest,
  DetectPiiRequest,
  DetectionCanceledResponse,
  GetNerStatusRequest,
  Message,
  NerStatusResponse,
  OffscreenPongResponse,
  PiiResultResponse,
  UpdateCompanyRulesRequest,
  UpdateCompanyRulesResultResponse,
} from '../shared/message-types';
import { asMessage } from '../shared/message-types';
import { createCanceledDetectionTombstones } from '../shared/detection-tombstones';
import { debugLog, initDebugFlag } from './debug';
import { detectWithExternalNer, getNerStatus } from './detection';
import type { WasmCompanyRule } from '../shared/company-secrets';
import { updateCompanyRules as wasmUpdateCompanyRules } from './wasm-bridge';

initDebugFlag();

const activeDetections = new Map<string, AbortController>();
const canceledDetections = createCanceledDetectionTombstones();

function canceledResponse(requestId: string): DetectionCanceledResponse {
  return {
    type: 'DETECTION_CANCELED',
    payload: { requestId },
  };
}

/**
 * Offscreen document — receives DETECT_PII messages from the service worker,
 * runs the WASM detection pipeline, and returns results.
 *
 * The listener is a synchronous function: async branches (DETECT_PII,
 * UPDATE_COMPANY_RULES) return `true` to keep the message channel open and
 * call sendResponse when their work settles, matching the pattern used by
 * the service worker and the system-check offscreen document.
 */
chrome.runtime.onMessage.addListener((rawMessage: unknown, _sender, sendResponse) => {
  const message = asMessage(rawMessage, 'offscreen');
  if (!message) return false;
  if (message.type === 'OFFSCREEN_PING') {
    const pong: OffscreenPongResponse = { type: 'OFFSCREEN_PONG' };
    sendResponse(pong);
    return false;
  }

  if (message.type === 'CANCEL_DETECTION') {
    const { requestId } = message.payload;
    const activeDetection = activeDetections.get(requestId);
    if (activeDetection) {
      activeDetection.abort();
      activeDetections.delete(requestId);
    } else {
      canceledDetections.remember(requestId);
    }
    sendResponse(canceledResponse(requestId));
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

  if (message.type === 'UPDATE_COMPANY_RULES') {
    const { rules } = message.payload ?? {};
    if (Array.isArray(rules)) {
      wasmUpdateCompanyRules(rules as WasmCompanyRule[])
        .then((report) => {
          const response: UpdateCompanyRulesResultResponse = {
            type: 'UPDATE_COMPANY_RULES_RESULT',
            payload: report,
          };
          sendResponse(response);
        })
        .catch((e) => {
          console.error('[PG:offscreen] Failed to update company rules:', e);
          const response: UpdateCompanyRulesResultResponse = {
            type: 'UPDATE_COMPANY_RULES_RESULT',
            payload: { accepted: 0, rejected: [], error: String(e) },
          };
          sendResponse(response);
        });
      return true; // keep channel open for the async response
    }
    const response: UpdateCompanyRulesResultResponse = {
      type: 'UPDATE_COMPANY_RULES_RESULT',
      payload: { accepted: 0, rejected: [], error: 'Invalid rules payload' },
    };
    sendResponse(response);
    return false;
  }

  if (message.type !== 'DETECT_PII') return false;

  const { text, requestId, config } = message.payload;
  if (canceledDetections.consume(requestId)) {
    sendResponse(canceledResponse(requestId));
    return false;
  }

  debugLog('[PG:offscreen] DETECT_PII received', {
    requestId,
    textLength: text.length,
    config,
  });
  const startTime = performance.now();
  const abortController = new AbortController();
  activeDetections.set(requestId, abortController);

  detectWithExternalNer(text, config, abortController.signal)
    .then(({ spans, nerMs }) => {
      activeDetections.delete(requestId);
      const totalMs = Math.round(performance.now() - startTime);
      const response: PiiResultResponse = {
        type: 'PII_RESULT',
        payload: { requestId, spans, timings: { totalMs, nerMs } },
      };
      sendResponse(response);
    })
    .catch((err) => {
      activeDetections.delete(requestId);
      if (abortController.signal.aborted || err?.name === 'AbortError') {
        sendResponse(canceledResponse(requestId));
        return;
      }

      console.error('[PG:offscreen] Detection error:', err);
      const response: PiiResultResponse = {
        type: 'PII_RESULT',
        payload: { requestId, spans: [], timings: { totalMs: 0 } },
        error: err instanceof Error ? err.message : String(err),
      };
      sendResponse(response);
    });

  return true; // keep channel open for async response
});

console.log('[PG:offscreen] Offscreen document ready');
