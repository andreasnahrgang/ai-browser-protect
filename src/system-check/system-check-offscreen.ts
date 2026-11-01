import {
  asMessage,
  type CollectSystemSignalsRequest,
  type SystemSignalsResponse,
} from '../shared/message-types';
import { collectPassiveSystemSignals } from './passive-signals';

chrome.runtime.onMessage.addListener((rawMessage: unknown, _sender, sendResponse) => {
  // The system-check offscreen document is ephemeral and shared by every
  // runtime context's onMessage — anything else arriving here is ignored,
  // logged by the guard, and never crashes the signal collection.
  const parsed = asMessage(rawMessage, 'system-check');
  if (parsed?.type !== 'COLLECT_SYSTEM_SIGNALS') return false;
  const message = parsed as CollectSystemSignalsRequest;

  collectPassiveSystemSignals()
    .then((signals) => {
      const response: SystemSignalsResponse = { type: 'SYSTEM_SIGNALS', payload: signals };
      sendResponse(response);
    })
    .catch((error) => {
      const response: SystemSignalsResponse = {
        type: 'SYSTEM_SIGNALS',
        payload: { webGpu: 'unknown' },
        error: error instanceof Error ? error.message : String(error),
      };
      sendResponse(response);
    });

  return true;
});
