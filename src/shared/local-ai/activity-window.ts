/**
 * The Local AI activity window.
 *
 * A supported page reports activity on a heartbeat shorter than the window in
 * which the background still treats that page as active. The two values are a
 * pair: a heartbeat at or above the window would let the page age out between
 * its own reports.
 */

/** How long (ms) a supported page stays "active" after its last report. */
export const LOCAL_AI_ACTIVITY_WINDOW_MS = 30_000;

/** How often (ms) an active supported page re-reports its heartbeat. */
export const LOCAL_AI_ACTIVITY_HEARTBEAT_MS = 15_000;
