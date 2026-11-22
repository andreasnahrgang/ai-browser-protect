/**
 * Caller authorization for runtime message handlers.
 *
 * Every context in an extension — popup, options page, offscreen documents,
 * and content scripts injected into whatever page the user visits — shares one
 * `chrome.runtime.onMessage` channel, and `chrome.runtime.sendMessage` reaches
 * every listener in the extension. The union of request shapes says what a
 * message looks like, not who is allowed to send it, so each handler must state
 * which caller classes it serves.
 *
 * The classifier trusts only what the browser guarantees for extension traffic:
 *
 *   - `sender.id` is the extension id for every message that reaches us
 *     through our own runtime channel.
 *   - `sender.url`/`sender.origin` name the context that sent the message. It
 *     is `chrome-extension://<id>/…` for extension pages, including tab-hosted
 *     ones such as the options page — `sender.tab` alone cannot tell those
 *     apart from content scripts.
 *
 * Content scripts always carry `sender.tab`, so they are the fallback for a
 * tab sender that does not name an extension URL. The service worker and the
 * offscreen documents are their own classes: they are named by `sender.url`
 * *and* the absence of `sender.tab`, because a tab-hosted extension page can
 * load the same worker or document path. They are separate from extension
 * pages because offscreen documents must take work only from the background
 * and must not inherit the popup/options state-change authority.
 * The one message an offscreen document legitimately pushes is its NER status
 * broadcast, which only the detection document may send and only the popup and
 * the background accept. A sender that carries neither an extension URL/origin nor
 * `sender.tab` is not a context this extension creates, so it is rejected
 * rather than assumed privileged. Local-AI toggles, warm-ups and system-check
 * runs stay extension-page-only: a page cannot invoke them by getting the
 * content script it can talk to to relay a message. Three content-script
 * requests do change state, each scoped to what the page already owns:
 *
 *   - UPDATE_CONTENT_SETTINGS persists only the two settings the content script
 *     owns (allowlist and explicit-cancel behaviour) through a handler that
 *     patches nothing else.
 *   - SUPPORTED_PAGE_ACTIVITY records foreground visibility for the sender's own
 *     tab, derived from `sender.tab`, never from the payload.
 *   - DISMISS_CRITICAL_LOCAL_AI_MODAL flips only `criticalModal` to `dismissed`
 *     in the stored system-check record — a dismissal, not a check run or a
 *     Local AI transition.
 *
 * This gates the message channel, not the stored record. Every context holding
 * `chrome.storage.local` — content scripts and offscreen documents included —
 * can write any key directly, so the policy keeps privileged operations on one
 * path and prevents accidental cross-context calls; it is not an isolation
 * boundary against code running inside the extension.
 */

import {
  BACKGROUND_REQUEST_TYPES,
  type BackgroundOperationError,
  type Message,
} from './message-types';
import { DETECTION_OFFSCREEN_URL, SYSTEM_CHECK_OFFSCREEN_URL } from './constants';

/** Runtime context classes a message can arrive from. */
export type BackgroundCallerKind =
  'background' | 'offscreen-document' | 'extension-page' | 'content-script';

/**
 * Messages the background answers without a request/reply handler. The
 * detection document pushes NER status, and the service worker records it for
 * the boot-free status route; it is a broadcast, not a request.
 */
export const BACKGROUND_BROADCAST_TYPES = ['NER_STATUS_CHANGED'] as const;

/** Every discriminant the background listener answers: requests plus broadcasts. */
export const BACKGROUND_HANDLED_TYPES = [
  ...BACKGROUND_REQUEST_TYPES,
  ...BACKGROUND_BROADCAST_TYPES,
] as const satisfies readonly Message['type'][];

/** Caller classes each background-handled message accepts. */
export const BACKGROUND_CALLER_POLICY = {
  DETECT_PII: ['extension-page', 'content-script'],
  CANCEL_DETECTION: ['content-script'],
  GET_NER_STATUS: ['extension-page', 'content-script'],
  GET_CACHED_NER_STATUS: ['extension-page', 'content-script'],
  GET_WASM_STATUS: ['extension-page'],
  OPEN_OPTIONS_PAGE: ['content-script'],
  GET_SYSTEM_COMPATIBILITY_STATUS: ['extension-page', 'content-script'],
  SET_LOCAL_AI_DETECTION: ['extension-page'],
  WARM_UP_LOCAL_AI: ['extension-page'],
  SUPPORTED_PAGE_ACTIVITY: ['content-script'],
  UPDATE_CONTENT_SETTINGS: ['content-script'],
  DISMISS_CRITICAL_LOCAL_AI_MODAL: ['content-script'],
  RE_RUN_SYSTEM_CHECK: ['extension-page'],
  APPLY_CRITICAL_RECOMMENDATION: ['extension-page'],
  GET_COMPANY_SECRETS_STATUS: ['extension-page'],
  NER_STATUS_CHANGED: ['offscreen-document'],
} as const satisfies Record<
  (typeof BACKGROUND_HANDLED_TYPES)[number],
  readonly BackgroundCallerKind[]
>;

/** A table of accepted caller classes per message discriminant. */
export type CallerPolicy = Partial<Record<Message['type'], readonly BackgroundCallerKind[]>>;

/** Every context that owns an inbound runtime message handler. */
export type MessageHandler =
  'background' | 'detection-offscreen' | 'system-check-offscreen' | 'popup' | 'content-script';

/**
 * Inbound discriminants each handler answers. The policy slices below are
 * keyed by these lists, so a handler that grows a new branch fails to compile
 * until its caller policy covers it. A source scan in the protocol tests keeps
 * the lists aligned with the listener code.
 */
export const HANDLED_MESSAGE_TYPES = {
  background: BACKGROUND_HANDLED_TYPES,
  'detection-offscreen': [
    'DETECT_PII',
    'CANCEL_DETECTION',
    'GET_NER_STATUS',
    'GET_WASM_STATUS',
    'OFFSCREEN_PING',
    'UPDATE_COMPANY_RULES',
  ],
  'system-check-offscreen': ['COLLECT_SYSTEM_SIGNALS', 'OFFSCREEN_PING'],
  popup: ['NER_STATUS_CHANGED'],
  'content-script': ['GET_PAGE_PROTECTION_STATE'],
} as const satisfies Record<MessageHandler, readonly Message['type'][]>;

type HandledMessageType<H extends MessageHandler> = (typeof HANDLED_MESSAGE_TYPES)[H][number];

/** True when `handler` answers messages of this discriminant. */
export function handlerAnswersMessage(handler: MessageHandler, type: Message['type']): boolean {
  return (HANDLED_MESSAGE_TYPES[handler] as readonly string[]).includes(type);
}

/**
 * Single source of truth for "who may send this to which handler". The
 * background lifecycle state changes are extension-page-only; offscreen
 * documents are internal backends that only the background may drive, so a
 * popup or content script cannot race the background's forwarded copy of a
 * request; the popup accepts the NER status broadcast only from the detection
 * offscreen document, and the content script accepts pushed state only from
 * extension pages.
 */
export const HANDLER_CALLER_POLICY = {
  background: BACKGROUND_CALLER_POLICY,
  'detection-offscreen': {
    DETECT_PII: ['background'],
    CANCEL_DETECTION: ['background'],
    GET_NER_STATUS: ['background'],
    GET_WASM_STATUS: ['background'],
    OFFSCREEN_PING: ['background'],
    UPDATE_COMPANY_RULES: ['background'],
  } satisfies Record<HandledMessageType<'detection-offscreen'>, readonly BackgroundCallerKind[]>,
  'system-check-offscreen': {
    COLLECT_SYSTEM_SIGNALS: ['background'],
    OFFSCREEN_PING: ['background'],
  } satisfies Record<HandledMessageType<'system-check-offscreen'>, readonly BackgroundCallerKind[]>,
  popup: {
    NER_STATUS_CHANGED: ['offscreen-document'],
  } satisfies Record<HandledMessageType<'popup'>, readonly BackgroundCallerKind[]>,
  'content-script': {
    GET_PAGE_PROTECTION_STATE: ['extension-page'],
  } satisfies Record<HandledMessageType<'content-script'>, readonly BackgroundCallerKind[]>,
} as const satisfies Record<MessageHandler, CallerPolicy>;

/** Maps a sender to its context class, or `null` when it is not ours. */
export function classifyBackgroundCaller(
  sender: chrome.runtime.MessageSender,
): BackgroundCallerKind | null {
  const extensionId = chrome.runtime?.id;
  if (!extensionId || sender.id !== extensionId) return null;
  if (isBackgroundWorkerSender(sender)) return 'background';
  if (isOffscreenDocumentSender(sender)) return 'offscreen-document';
  if (isExtensionPageUrl(sender.url) || isExtensionOrigin(sender.origin)) return 'extension-page';
  return sender.tab ? 'content-script' : null;
}

/** True when `handler` accepts `type` from this sender. */
export function isHandlerCallerAllowed(
  handler: MessageHandler,
  type: Message['type'],
  sender: chrome.runtime.MessageSender,
): boolean {
  const caller = classifyBackgroundCaller(sender);
  if (!caller) return false;
  const policy: CallerPolicy = HANDLER_CALLER_POLICY[handler];
  return policy[type]?.includes(caller) ?? false;
}

/**
 * The single typed denial every handler replies with. Handlers must not
 * build this literal themselves: the contract is intentionally uniform so a
 * rejected sender cannot tell a wrong handler from a wrong payload.
 */
export function unauthorizedSenderDenial(): BackgroundOperationError {
  return { ok: false, error: 'Unauthorized sender' };
}

/** Gate for any handler: `null` when allowed, otherwise the reply to send. */
function requireHandlerCaller(
  handler: MessageHandler,
  type: Message['type'],
  sender: chrome.runtime.MessageSender,
): BackgroundOperationError | null {
  return isHandlerCallerAllowed(handler, type, sender) ? null : unauthorizedSenderDenial();
}

/**
 * Gate for an inbound handler that leaves a rejection trace.
 *
 * Each handler still states which callers it serves, but routing the check
 * through here keeps the decision and its warning together, so a rejected
 * sender is never silent. The reply text itself stays uniform: a sender that
 * is not allowed to know a message type exists learns nothing from it.
 */
export function denyHandlerCaller(
  handler: MessageHandler,
  type: Message['type'],
  sender: chrome.runtime.MessageSender,
  warn: (...args: unknown[]) => void,
  rejection = 'Rejected message from unauthorized caller',
): BackgroundOperationError | null {
  const denial = requireHandlerCaller(handler, type, sender);
  if (denial) {
    warn(rejection, {
      type,
      senderId: sender.id,
      tabId: sender.tab?.id,
    });
  }
  return denial;
}

type OffscreenMessageHandler = Extract<
  MessageHandler,
  'detection-offscreen' | 'system-check-offscreen'
>;

/**
 * Per-listener caller gate for an offscreen document.
 *
 * Both offscreen documents share one runtime channel with every other context,
 * so each gate runs the same policy check and leaves the same rejection trace;
 * only the logger differs, keeping the tag per document.
 */
export function createOffscreenCallerGate(
  handler: OffscreenMessageHandler,
  warn: (...args: unknown[]) => void,
): (
  type: Message['type'],
  sender: chrome.runtime.MessageSender,
) => BackgroundOperationError | null {
  return (type, sender) =>
    denyHandlerCaller(
      handler,
      type,
      sender,
      warn,
      'Rejected offscreen message from untrusted sender',
    );
}

function isExtensionPageUrl(value: string | undefined): boolean {
  return typeof value === 'string' && value.startsWith(chrome.runtime.getURL(''));
}

/**
 * The service worker names itself by its manifest path. Its `sender.url` is the
 * only field that distinguishes it from a tab-hosted extension page, which
 * shares the same origin — but a tab-hosted page can load that path too, so the
 * worker class also requires the absence of `sender.tab`, which only a document
 * in a tab carries.
 */
function isBackgroundWorkerSender(sender: chrome.runtime.MessageSender): boolean {
  const workerPath = chrome.runtime.getManifest?.().background?.service_worker;
  return (
    sender.tab === undefined &&
    typeof workerPath === 'string' &&
    sender.url === chrome.runtime.getURL(workerPath)
  );
}

/**
 * Offscreen documents share the extension origin with the popup and options
 * page, so only their document URL distinguishes them — and they must not
 * inherit the UI contexts' authority. A tab-hosted extension page can load the
 * same path, so this class also requires the absence of `sender.tab`.
 */
function isOffscreenDocumentSender(sender: chrome.runtime.MessageSender): boolean {
  if (sender.tab !== undefined) return false;
  const url = sender.url;
  return (
    url === chrome.runtime.getURL(DETECTION_OFFSCREEN_URL) ||
    url === chrome.runtime.getURL(SYSTEM_CHECK_OFFSCREEN_URL)
  );
}

/** `sender.origin` is `chrome-extension://<id>` without the trailing slash. */
function isExtensionOrigin(value: string | undefined): boolean {
  return typeof value === 'string' && `${value}/` === chrome.runtime.getURL('');
}
