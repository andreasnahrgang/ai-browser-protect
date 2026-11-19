/**
 * Read-only status round-trips from the UI surfaces.
 *
 * A status read fails in several different ways: the send rejects because the
 * background was torn down, the handler replies with the standard
 * `{ok:false,error}` envelope, or the send resolves with nothing at all.
 * Collapsing all of them to `null` makes "the background did not answer"
 * indistinguishable from "the feature is off" while debugging.
 * This helper keeps the failure text and leaves the interpretation to the
 * caller, logging each failure once under the caller's tag.
 */

import type { TaggedLogger } from '../logging';
import { errorMessage } from './error-message';
import type { BackgroundOperationError } from './message-types';
import { isBackgroundOperationError } from './runtime-transport';

/**
 * The one ok/error envelope: a round-trip either produced a value or explains
 * why it did not. Reads and mutations share it, so a caller that handles both
 * learns one shape.
 */
export type StatusRead<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * The only two ways to build the envelope. A failure answers `never`, so it is
 * assignable to any `StatusRead<T>` while a value still has to be named —
 * which is what keeps the two arms from being re-spelled at every call site.
 */
export function statusOk<T>(value: T): StatusRead<T> {
  return { ok: true, value };
}

export function statusFailure(error: string): StatusRead<never> {
  return { ok: false, error };
}

/**
 * Send a request and narrow its reply to the value the caller wants.
 *
 * `select` only runs on a well-formed reply, so it never has to defend
 * against the failure envelope or a missing value. A rejected send, an error
 * reply and an empty reply all resolve to `{ok:false}`; callers that treat a
 * particular transport error as an expected absence (a tab without a content
 * script) inspect `error` and convert it to their own "nothing to report"
 * value.
 */
export async function readStatus<Reply, Value>(
  operation: string,
  send: () => Promise<Reply>,
  select: (reply: Exclude<Reply, BackgroundOperationError>) => Value,
  logger: TaggedLogger,
): Promise<StatusRead<Value>> {
  let reply: Reply;
  try {
    reply = await send();
  } catch (err) {
    logger.debug(`${operation} failed:`, err);
    return statusFailure(errorMessage(err));
  }
  if (reply === undefined || reply === null) {
    // Chrome resolves an unanswered message with no value rather than
    // rejecting it; a send that produced no reply did not produce a value.
    const error = `${operation} returned no reply`;
    logger.debug(`${operation} failed:`, error);
    return statusFailure(error);
  }
  if (isBackgroundOperationError(reply)) {
    logger.debug(`${operation} failed:`, reply.error);
    return statusFailure(reply.error);
  }
  return statusOk(select(reply as Exclude<Reply, BackgroundOperationError>));
}
