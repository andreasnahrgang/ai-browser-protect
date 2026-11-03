import {
  type BackgroundOperationError,
  type OffscreenPongResponse,
  type SystemSignalsResponse,
} from '../shared/protocol/message-types';
import { asMessage } from '../shared/protocol/message-validation';
import {
  createOffscreenCallerGate,
  handlerAnswersMessage,
} from '../shared/protocol/message-authorization';
import { collectPassiveSystemSignals } from './passive-signals';
import { errorMessage } from '../shared/protocol/error-message';
import { SYSTEM_CHECK_OFFSCREEN_URL } from '../shared/protocol/constants';
import { createLogger } from '../shared/logging';

const logger = createLogger('PG:system-check');

/**
 * Content scripts reach this document directly through chrome.runtime, so the
 * listener gates every message before it branches. The gate logs rejections
 * under this document's tag, matching the detection offscreen document.
 */
const callerDenial = createOffscreenCallerGate('system-check-offscreen', logger.warn);

chrome.runtime.onMessage.addListener((rawMessage: unknown, sender, sendResponse) => {
  const parsed = asMessage(rawMessage, 'system-check');
  if (!parsed) return false;
  // The system-check offscreen document is ephemeral and shared by every
  // runtime context's onMessage — anything this document does not answer is
  // ignored and never crashes the signal collection.
  if (!handlerAnswersMessage('system-check-offscreen', parsed.type)) {
    return false;
  }

  // Only the background orchestrator may reach this document; content scripts
  // and extension pages reach this listener directly through chrome.runtime.
  const denial = callerDenial(parsed.type, sender);
  if (denial) {
    sendResponse(denial);
    return false;
  }

  // The background pings this document after createDocument to learn when this
  // listener is attached: the page can exist before its bundle runs, and a
  // signal request sent in that gap fails with "Receiving end does not exist".
  if (parsed.type === 'OFFSCREEN_PING') {
    const pong: OffscreenPongResponse = {
      type: 'OFFSCREEN_PONG',
      payload: { url: SYSTEM_CHECK_OFFSCREEN_URL },
    };
    sendResponse(pong);
    return false;
  }

  if (parsed.type !== 'COLLECT_SYSTEM_SIGNALS') return false;
  collectPassiveSystemSignals()
    .then((signals) => {
      const response: SystemSignalsResponse = { type: 'SYSTEM_SIGNALS', payload: signals };
      sendResponse(response);
    })
    .catch((error) => {
      // The orchestrator turns this into its conservative fallback status;
      // a failed collection must not look like a successful empty one.
      sendResponse({
        ok: false,
        error: errorMessage(error),
      } satisfies BackgroundOperationError);
    });

  return true;
});
