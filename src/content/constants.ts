/**
 * Values only the content context reads.
 *
 * A timing that governs what the in-page scripts wait for or show lives here,
 * so its location names the one surface it can affect. Values two or more
 * contexts read belong in `src/shared/protocol/constants.ts`.
 */

/** Minimum text length to trigger PII analysis on paste. */
export const MIN_PASTE_LENGTH = 10;

/** How often (ms) to re-read the URL for same-document navigation. */
export const CONVERSATION_URL_POLL_MS = 500;

/** Delay (ms) before de-anonymizing a streaming response. */
export const RESPONSE_DEBOUNCE_MS = 500;

/** How long (ms) the "no PII found" indicator stays visible. */
export const NO_PII_INDICATOR_MS = 1500;

/** How long (ms) an action-feedback indicator (error or refusal) stays visible. */
export const ACTION_INDICATOR_MS = 3000;

/** How long (ms) the post-anonymization chip stays visible. */
export const CHIP_FADE_MS = 5000;

/** Milliseconds in one second, for the content UI's elapsed-time display. */
export const MS_PER_SECOND = 1000;
