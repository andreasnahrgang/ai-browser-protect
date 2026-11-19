/**
 * Privacy Guardrail — Outbound runtime transport
 *
 * Typed send helpers for messages leaving this context. Reply narrowing lives
 * here so the inbound validators in `message-validation.ts` stay focused on
 * untrusted traffic; every outbound caller imports from this module only.
 */

import type {
  BackgroundOperationError,
  Message,
  ReplyFor,
  RequestType,
  RuntimeRequestType,
  TabRequestType,
} from './message-types';
import { REQUEST_REPLY_DISCRIMINANTS } from './message-types';
import { errorMessage } from './error-message';
import { isRecord } from './primitive-guards';

type RuntimeRequest<T extends RuntimeRequestType> = Extract<Message, { type: T }>;
type TabRequest<T extends TabRequestType> = Extract<Message, { type: T }>;

/** True for the typed failure reply every background handler may send. */
export function isBackgroundOperationError(reply: unknown): reply is BackgroundOperationError {
  return isRecord(reply) && reply.ok === false && typeof reply.error === 'string';
}

/**
 * The one constructor for that failure reply.
 *
 * A handler reports a failed run through {@link BackgroundOperationError}, and
 * the text it carries is what the decoder on the other side classifies — so
 * the fold from a thrown `unknown` to a message belongs here rather than at
 * every `sendResponse` site.
 */
export function backgroundOperationError(error: unknown): BackgroundOperationError {
  return { ok: false, error: errorMessage(error) };
}

/**
 * The failure message a reply reports, whichever channel carries it.
 *
 * Producers report a failed run through the standard `{ok:false,error}`
 * envelope. Replies are wire data, so this also folds a stray top-level
 * `error` on an otherwise well-formed reply and the pipeline error that
 * UPDATE_COMPANY_RULES_RESULT embeds in its report. {@link narrowReply}
 * surfaces all of them as the envelope so consumers cannot miss a failed run
 * by reading a payload as success.
 */
function replyFailure(reply: Record<string, unknown>): string | null {
  if (typeof reply.error === 'string') return reply.error;
  const payload = reply.payload;
  if (isRecord(payload) && typeof payload.error === 'string') return payload.error;
  return null;
}

/**
 * Send a runtime request and narrow the reply through the declared
 * request/reply correlation. Handler and reply failures — a handler error, a
 * reply whose discriminant does not belong to the request, or a well-formed
 * reply that reports an error — arrive as {@link BackgroundOperationError};
 * callers never receive a bare `{error}`, an errored payload, or `undefined`
 * to inspect.
 *
 * A transport failure is a different channel: when no listener is registered,
 * the service worker is gone, or the calling context was invalidated,
 * `chrome.runtime.sendMessage` rejects and that rejection propagates
 * unchanged. Callers that classify transient connectivity errors (retry,
 * "background unreachable") must handle the rejection; the helper does not
 * disguise it as a reply.
 *
 * Tab-only requests are not accepted here: they have no runtime listener, so
 * the compiler routes them to {@link sendTabMessageTyped}.
 */
export async function sendMessageTyped<T extends RuntimeRequestType>(
  request: RuntimeRequest<T>,
): Promise<ReplyFor<T>> {
  const reply: unknown = await chrome.runtime.sendMessage(request);
  return narrowReply(request, reply);
}

/**
 * One-way runtime send: the caller does not consume a reply, whatever the
 * request's own wire contract is. Status broadcasts and activity reports use
 * it because nothing answers; a cancel that also has a reply uses it because
 * the sender already recorded its own decision and discards the
 * acknowledgment. No listener is required, so every failure — a missing
 * receiver or an extension context invalidated by a reload — is swallowed.
 *
 * Chrome can also throw synchronously after an extension reload invalidates
 * the calling context; a `.catch()` alone would only cover async rejections.
 * Callers in a stale content script stay silent until the page is refreshed.
 */
export function sendRuntimeMessageBestEffort(message: Message): void {
  try {
    void chrome.runtime.sendMessage(message).catch(() => undefined);
  } catch {
    // Best effort: the extension context is gone.
  }
}

/**
 * Tab-scoped counterpart to {@link sendMessageTyped}: content-script replies
 * go through the same correlation and failure narrowing as runtime replies.
 *
 * `chrome.tabs.sendMessage` rejects when the tab is gone or no content script
 * answers; that transport rejection propagates unchanged, exactly like the
 * runtime sender.
 */
export async function sendTabMessageTyped<T extends TabRequestType>(
  tabId: number,
  request: TabRequest<T>,
): Promise<ReplyFor<T>> {
  const reply: unknown = await chrome.tabs.sendMessage(tabId, request);
  return narrowReply(request, reply);
}

/**
 * Narrow a raw reply against the request it answers.
 *
 * The request arrives whole because `RuntimeRequest<T>` is an `Extract` over the
 * full message union, which stays deferred for a generic `T`: the discriminant
 * is only readable here, where the parameter carries its own
 * `{ type: RequestType }` constraint. The single assertion at the success
 * return is where untrusted wire data becomes the declared reply.
 */
function narrowReply<R extends { type: RequestType }>(
  request: R,
  reply: unknown,
): ReplyFor<R['type']> {
  const requestType = request.type;
  if (isBackgroundOperationError(reply)) return reply;
  if (isRecord(reply)) {
    const expected: readonly string[] = REQUEST_REPLY_DISCRIMINANTS[requestType];
    const matches =
      expected.length === 0
        ? reply.ok === true
        : typeof reply.type === 'string' && expected.includes(reply.type);
    if (matches) {
      const failure = replyFailure(reply);
      if (failure) return backgroundOperationError(failure);
      return reply as unknown as ReplyFor<R['type']>;
    }
  }
  return backgroundOperationError(`Unexpected reply to ${requestType}`);
}
