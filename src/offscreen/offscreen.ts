import type {
  CancelDetectionRequest,
  DetectPiiRequest,
  DetectionCanceledResponse,
  GetNerStatusRequest,
  Message,
  NerStatusResponse,
  OffscreenPongResponse,
  PiiResultResponse,
} from '../shared/message-types';
import { debugLog, initDebugFlag } from './debug';
import { detectWithExternalNer, getNerStatus } from './detection';
import type { WasmCompanyRule } from '../shared/company-secrets';
import { detectCompanyCells, updateCompanyRules as wasmUpdateCompanyRules } from './wasm-bridge';
import { recordHitsFromSpans } from './rule-hit-recorder';

initDebugFlag();

const activeDetections = new Map<string, AbortController>();
const canceledDetections = new Set<string>();

function canceledResponse(requestId: string): DetectionCanceledResponse {
  return {
    type: 'DETECTION_CANCELED',
    payload: { requestId },
  };
}

/**
 * Offscreen document — receives DETECT_PII messages from the service worker,
 * runs the WASM detection pipeline, and returns results.
 */
// Not async: Chrome treats a returned Promise as the response, which would
// resolve the sender with `true` before the asynchronous sendResponse runs.
chrome.runtime.onMessage.addListener(
  (message: Message, sender, sendResponse) => {
    // runtime.sendMessage is a broadcast: content scripts (sender.tab set) can
    // reach this listener directly as well as through the background router.
    // Only the router may start detection or push rules, otherwise a paste runs
    // twice, CANCEL aborts just one run, and the router's length guard and audit
    // are bypassed. CANCEL_DETECTION stays open to content scripts on purpose.
    if (sender.tab && (message.type === 'DETECT_PII' || message.type === 'UPDATE_COMPANY_RULES')) {
      return false;
    }
    if (message.type === 'OFFSCREEN_PING') {
      const pong: OffscreenPongResponse = { type: 'OFFSCREEN_PONG' };
      sendResponse(pong);
      return false;
    }

    if (message.type === 'CANCEL_DETECTION') {
      const { requestId } = (message as CancelDetectionRequest).payload;
      const activeDetection = activeDetections.get(requestId);
      if (activeDetection) {
        activeDetection.abort();
        activeDetections.delete(requestId);
      } else {
        canceledDetections.add(requestId);
        window.setTimeout(() => canceledDetections.delete(requestId), 300000);
      }
      sendResponse(canceledResponse(requestId));
      return false;
    }

    if (message.type === 'GET_NER_STATUS') {
      const { config } = (message as GetNerStatusRequest).payload ?? {};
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
          .then(() => sendResponse({ success: true }))
          .catch((e: unknown) => {
            console.error('[PG:offscreen] Failed to update company rules:', e);
            sendResponse({ success: false, error: String(e) });
          });
        return true;
      }
      sendResponse({ success: false, error: 'Invalid rules payload' });
      return false;
    }

    if (message.type !== 'DETECT_PII') return false;

    const { text, requestId, config, cells } = (message as DetectPiiRequest).payload;
    if (canceledDetections.delete(requestId)) {
      sendResponse(canceledResponse(requestId));
      return false;
    }

    // Structured paste (ADR 0012): the router forwarded a cell list, so scan
    // the cells with the same offscreen WASM bridge and return per-cell spans
    // plus the scan status instead of the flat-text pipeline.
    if (cells && cells.length > 0) {
      const cellStart = performance.now();
      detectCompanyCells(cells)
        .then((result) => {
          // Flat spans only feed the metadata-only audit category counts; the
          // content script reads the per-cell results.
          const spans = result.cells.flatMap((cell) => cell.spans);
          void recordHitsFromSpans(spans);
          sendResponse({
            type: 'PII_RESULT',
            payload: {
              requestId,
              spans,
              cells: result.cells,
              cellsComplete: result.complete,
              timings: { totalMs: Math.round(performance.now() - cellStart) },
            },
          } satisfies PiiResultResponse);
        })
        .catch((err: unknown) => {
          console.error('[PG:offscreen] Cell scan error:', err);
          sendResponse({
            type: 'PII_RESULT',
            error: err instanceof Error ? err.message : String(err),
            payload: { requestId, spans: [], timings: { totalMs: 0 } },
          } satisfies PiiResultResponse);
        });
      return true;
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
        void recordHitsFromSpans(spans);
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
        sendResponse({
          type: 'PII_RESULT',
          error: err instanceof Error ? err.message : String(err),
          payload: { requestId, spans: [], timings: { totalMs: 0 } },
        });
      });

    return true; // keep channel open for async response
  }
);

// eslint-disable-next-line no-console -- reviewed metadata-only debug log
console.log('[PG:offscreen] Offscreen document ready');
