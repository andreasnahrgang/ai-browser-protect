/**
 * Privacy Guardrail — Popup Self-Test
 *
 * The Detect tab's "run a sample through the pipeline" flow and the text it
 * renders. Kept out of `PopupModelStore` so the store stays stores plus
 * settings/vault persistence; the store supplies the writables and the few
 * background round-trips this flow needs.
 */

import { get, type Writable } from 'svelte/store';
import type {
  DetectionOptions,
  DetectPiiRequest,
  NerRunFailure,
  NerStatus,
  PiiResultResponse,
  PiiSpan,
} from '../shared/protocol/message-types';
import type { Settings } from '../shared/protocol/settings-types';

import { isBackgroundOperationError, sendMessageTyped } from '../shared/protocol/runtime-transport';
import { errorMessage } from '../shared/protocol/error-message';
import { nerFailureNote } from '../shared/local-ai/status';
import { computeAdaptiveThresholdAdjustments } from '../shared/detection/feedback';
import { prepareReviewSpans } from '../shared/detection/review-spans';
import { loadSettings } from '../shared/persistence/storage';
import { generateSyntheticValue } from '../shared/persistence/synthetic-pool';

type Timings = NonNullable<PiiResultResponse['payload']['timings']>;

// Self-test sample built from the same synthetic pool the vault uses — no
// hardcoded "sample person" that could read as a real identity in docs or
// screenshots. Deterministic pool indices keep the sample stable.
export function defaultSelfTestInput(): string {
  const person = generateSyntheticValue('PERSON', 0) ?? 'Jordan Park';
  const email =
    generateSyntheticValue('EMAIL', 0, { personSeed: person }) ?? 'jordan.park@example.com';
  const card = generateSyntheticValue('CREDIT_CARD', 0) ?? '4111 1111 1111 1111';
  return `Hi, I'm ${person} (${email}). My card is ${card}.`;
}

/** Ports the self-test flow needs from the popup store. */
export interface SelfTestDeps {
  testSample: Writable<string>;
  isRunning: Writable<boolean>;
  selfTestResult: Writable<string>;
  /** Put the Detect tab back into its "working" state. */
  beginDetection(): void;
  applySettings(settings: Settings): void;
  detectionConfig(): DetectionOptions;
  applyNerStatus(status: NerStatus): void;
  /** One-line diagnostic for the pill state, prefixed to the report. */
  describeNer(status: NerStatus): string;
  refreshStats(): Promise<void>;
}

/**
 * Run the current sample through the background detector exactly as a paste
 * would be post-processed, and write the report into `selfTestResult`.
 */
export async function runSelfTest(deps: SelfTestDeps): Promise<void> {
  const text = get(deps.testSample).trim();
  // `isRunning` is a Writable object — always truthy — so read its value.
  if (!text || get(deps.isRunning)) return;
  deps.isRunning.set(true);
  deps.selfTestResult.set('Running detection pipeline...');
  deps.beginDetection();
  try {
    const settings = await loadSettings();
    deps.applySettings(settings);
    const request: DetectPiiRequest = {
      type: 'DETECT_PII',
      payload: {
        text,
        requestId: `popup_${Date.now()}`,
        config: deps.detectionConfig(),
      },
    };
    const response = await sendMessageTyped(request);
    if (isBackgroundOperationError(response)) {
      deps.selfTestResult.set(`Error: ${response.error}`);
      return;
    }
    // The self-test never sends CANCEL_DETECTION, but DETECTION_CANCELED is a
    // legal DETECT_PII reply, so narrow it out before reading result fields.
    if (response.type === 'DETECTION_CANCELED') {
      deps.selfTestResult.set('Error: Detection canceled');
      return;
    }
    // Run the self-test through the same post-processing the paste path uses,
    // so blocklist, adaptive thresholds and code-block tagging are covered.
    const spans = prepareReviewSpans(
      text,
      response.payload.spans,
      settings,
      await computeAdaptiveThresholdAdjustments(),
    );
    // The reply carries the runtime status this run produced, so the report
    // reads the answer the pipeline already gave: a GET_NER_STATUS here would
    // ask the document that just answered to answer again.
    const nerStatus = response.payload.nerStatus;
    if (nerStatus) deps.applyNerStatus(nerStatus);
    const nerLine = nerStatus ? deps.describeNer(nerStatus) : '';
    deps.selfTestResult.set(
      formatSelfTestReport(spans, response.payload.timings, nerLine, response.payload.nerFailure),
    );
  } catch (error) {
    deps.selfTestResult.set(`Error: ${errorMessage(error)}`);
  } finally {
    deps.isRunning.set(false);
    await deps.refreshStats();
  }
}

/**
 * The Detect tab's result text: optional NER diagnostic line, then the body.
 *
 * `nerFailure` marks a run where Local AI did not contribute. It leads the
 * report, and an empty span list then says only that pattern detection found
 * nothing — never that the text was clean.
 */
export function formatSelfTestReport(
  spans: readonly PiiSpan[],
  timings: Timings | undefined,
  nerLine: string,
  nerFailure?: NerRunFailure,
): string {
  const body =
    spans.length === 0
      ? formatNoPii(timings, nerFailure !== undefined)
      : formatResults(spans, timings);
  const notice = nerFailure && `\u26A0 ${nerFailureNote(nerFailure)}`;
  return [nerLine, notice, body].filter(Boolean).join('\n\n');
}

function formatTimings(timings?: Timings): string {
  if (!timings) return '';
  if (timings.nerMs !== undefined) return ` in ${timings.totalMs}ms (NER ${timings.nerMs}ms)`;
  return ` in ${timings.totalMs}ms`;
}
function formatNoPii(timings: Timings | undefined, degraded: boolean): string {
  const found = degraded ? 'Pattern detection found nothing' : 'No obvious PII detected';
  return `${found}${formatTimings(timings)}. Review before sending — detection can miss things.`;
}
function formatResults(spans: readonly PiiSpan[], timings?: Timings): string {
  let output = `Found ${spans.length} PII span(s)${formatTimings(timings)}:\n\n`;
  for (const span of spans) {
    output += `  "${span.text}"\n`;
    output += `    Type: ${span.entity_type}\n`;
    output += `    Score: ${(span.score * 100).toFixed(1)}%\n`;
    output += `    Position: ${span.start}-${span.end}\n`;
    output += `    Source: ${span.source}\n`;
    if (span.nerRawLabel) output += `    Raw label: ${span.nerRawLabel}\n`;
    output += `\n`;
  }
  return output;
}
