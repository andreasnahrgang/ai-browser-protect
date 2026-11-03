/**
 * True when a failure says "the call did not reach the other side" rather than
 * "the operation is broken": the message channel closed mid-flight, the
 * offscreen document was torn down, or the extension context was invalidated.
 * Callers retry these instead of persisting a failure.
 *
 * The strings are Chrome's runtime-messaging errors. They are matched
 * case-insensitively because the exact wording varies with the runtime version
 * and with which side of the channel noticed first.
 */
const TRANSIENT_MESSAGING_PATTERNS = [
  /receiving end does not exist/i,
  /message channel closed/i,
  /message port closed before a response was received/i,
  /could not establish connection/i,
  /extension context invalidated/i,
];

export function isTransientMessagingError(message: string): boolean {
  return TRANSIENT_MESSAGING_PATTERNS.some((pattern) => pattern.test(message));
}
