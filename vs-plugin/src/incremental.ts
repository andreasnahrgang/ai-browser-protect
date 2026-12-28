/**
 * Incremental scanning for the editor path.
 *
 * `scanDocumentState` diffs the new text against the last scanned state and
 * sends only a line-aligned window around the change to the engine; spans
 * outside that window stay cached. If the window boundary could influence a
 * result (span touching the window edge, old span crossing the core, changed
 * options) it falls back to a full scan, so incremental output is identical
 * to a full scan.
 *
 * Pure module (no vscode import) so the equivalence test runs without an editor.
 */
import type { DetectionOptions, PiiSpan } from '../../src/shared/message-types';
import type { McpFinding } from '../../mcp-server/src/findings';
import { byteSpansToUtf16 } from '../../mcp-server/src/findings';
import { toFindings } from './scan';

export type DetectFn = (text: string, options?: DetectionOptions) => Promise<PiiSpan[]>;

export interface ScanState {
  text: string;
  spans: PiiSpan[];
  findings: McpFinding[];
  optionsKey: string;
}

export interface ScanOutcome {
  state: ScanState;
  incremental: boolean;
}

// Built-in regex spans are <100 bytes and context scoring looks at 5 tokens;
// line-aligned margins far above that keep a local window equal to a full scan.
// shortcut: a single token longer than the margin could cross the window edge,
// upgrade if company regex rules (arbitrary span length) enter the editor path.
const CORE_MARGIN = 512;
const WINDOW_MARGIN = 512;

export function optionsKey(options?: DetectionOptions): string {
  return JSON.stringify(options ?? {});
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Snap a slice offset off a surrogate pair so Buffer.byteLength stays aligned. */
function snapStart(text: string, index: number): number {
  if (index > 0 && index < text.length && isLowSurrogate(text.charCodeAt(index))) {
    return index - 1;
  }
  return index;
}

function snapEnd(text: string, index: number): number {
  if (index > 0 && index < text.length && isHighSurrogate(text.charCodeAt(index - 1))) {
    return index + 1;
  }
  return index;
}

function expandToLines(
  text: string,
  start: number,
  end: number,
  margin: number
): { start: number; end: number } {
  let from = Math.max(0, start - margin);
  if (from > 0) {
    const newline = text.lastIndexOf('\n', from - 1);
    from = newline === -1 ? 0 : newline + 1;
  }
  let to = Math.min(text.length, end + margin);
  if (to < text.length) {
    const newline = text.indexOf('\n', to);
    to = newline === -1 ? text.length : newline + 1;
  }
  return { start: snapStart(text, from), end: snapEnd(text, to) };
}

export async function scanFullState(
  text: string,
  options: DetectionOptions | undefined,
  detect: DetectFn
): Promise<ScanState> {
  const spans = await detect(text, options);
  const findings = toFindings(spans, byteSpansToUtf16(text, spans));
  return { text, spans, findings, optionsKey: optionsKey(options) };
}

/**
 * Returns the scan state for `text`. With a previous state it rescans only
 * the changed region; without one (or on a boundary/option change) it does a
 * full scan. Callers must pass the same options object shape every time.
 */
export async function scanDocumentState(
  prev: ScanState | undefined,
  text: string,
  options: DetectionOptions | undefined,
  detect: DetectFn
): Promise<ScanOutcome> {
  const key = optionsKey(options);
  const full = async (): Promise<ScanOutcome> => ({
    state: await scanFullState(text, options, detect),
    incremental: false,
  });

  if (!prev || prev.optionsKey !== key) return full();
  if (prev.text === text) return { state: prev, incremental: true };

  const oldText = prev.text;
  const maxPrefix = Math.min(oldText.length, text.length);
  let prefix = 0;
  while (prefix < maxPrefix && oldText.charCodeAt(prefix) === text.charCodeAt(prefix)) {
    prefix += 1;
  }
  let suffix = 0;
  const maxSuffix = maxPrefix - prefix;
  while (
    suffix < maxSuffix &&
    oldText.charCodeAt(oldText.length - 1 - suffix) ===
      text.charCodeAt(text.length - 1 - suffix)
  ) {
    suffix += 1;
  }
  const oldChangeEnd = oldText.length - suffix;
  const newChangeEnd = text.length - suffix;

  const core = expandToLines(text, prefix, newChangeEnd, CORE_MARGIN);
  const window = expandToLines(text, core.start, core.end, WINDOW_MARGIN);
  // Small documents or doc-wide rewrites are cheaper and safer as a full scan.
  if (window.start === 0 && window.end === text.length) return full();

  const slice = text.slice(window.start, window.end);
  const sliceBytes = Buffer.byteLength(slice, 'utf8');
  const raw = await detect(slice, options);
  // A match touching the window edge may be truncated by the slice.
  if (raw.some((span) => span.start === 0 || span.end === sliceBytes)) return full();

  const baseByte = Buffer.byteLength(text.slice(0, window.start), 'utf8');
  const windowSpans: PiiSpan[] = raw.map((span) => ({
    ...span,
    start: span.start + baseByte,
    end: span.end + baseByte,
  }));

  const coreStartByte = Buffer.byteLength(text.slice(0, core.start), 'utf8');
  const coreEndByte = Buffer.byteLength(text.slice(0, core.end), 'utf8');

  const inside: PiiSpan[] = [];
  for (const span of windowSpans) {
    if (span.start >= coreStartByte && span.end <= coreEndByte) {
      inside.push(span);
    } else if (span.start < coreEndByte && coreStartByte < span.end) {
      return full(); // cross-boundary match: let the full scan decide
    }
  }

  const oldCoreStart = core.start; // core starts in the identical prefix
  const oldCoreEnd = oldChangeEnd + (core.end - newChangeEnd);
  const oldCoreStartByte = Buffer.byteLength(oldText.slice(0, oldCoreStart), 'utf8');
  const oldCoreEndByte = Buffer.byteLength(oldText.slice(0, oldCoreEnd), 'utf8');
  const byteDelta = Buffer.byteLength(text, 'utf8') - Buffer.byteLength(oldText, 'utf8');

  const outside: PiiSpan[] = [];
  for (const span of prev.spans) {
    if (span.end <= oldCoreStartByte) {
      outside.push(span);
    } else if (span.start >= oldCoreEndByte) {
      outside.push({ ...span, start: span.start + byteDelta, end: span.end + byteDelta });
    } else if (span.start < oldCoreStartByte || span.end > oldCoreEndByte) {
      return full(); // old span crosses the rescan boundary
    }
  }

  const spans = [...outside, ...inside].sort(
    (a, b) => a.start - b.start || a.end - b.end
  );
  const findings = toFindings(spans, byteSpansToUtf16(text, spans));
  return {
    state: { text, spans, findings, optionsKey: key },
    incremental: true,
  };
}
