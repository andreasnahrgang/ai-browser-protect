/**
 * Privacy Guardrail — Review Overlay state model
 *
 * Holds the reactive state for the Svelte review overlay using Svelte
 * stores (the established pattern in this codebase — see
 * src/popup/popup-model.ts). Wraps the OverlayCallbacks so
 * components only need to call model methods; the model emits feedback
 * entries identical to the previous vanilla-TS implementation.
 */

import { derived, get, writable, type Readable, type Writable } from 'svelte/store';
import type {
  DetectionTimings,
  NerRunFailure,
  PiiSpan,
} from '../../../shared/protocol/message-types';
import type { FeedbackEntry } from '../../../shared/protocol/settings-types';

import type { EntityType } from '../../../shared/protocol/entity-types';
import { byteOffsetToStringIndex, stringIndexToByteOffset } from '../../../shared/text-offsets';
import {
  collectApprovedSpans,
  buildHighlightedHtml,
  buildPreview,
  type PreviewResolverFactory,
  type RenderSpanState,
} from './overlay-render';

/**
 * Advisory review ordering. Company rules may carry a severity; spans without
 * one sort as `medium`, so existing detections keep their positional order.
 * This affects presentation only — every item is still reviewed and nothing
 * is blocked or auto-approved.
 */
export function severityRank(span: PiiSpan): number {
  switch (span.severity) {
    case 'high':
      return 0;
    case 'low':
      return 2;
    default:
      return 1;
  }
}

/**
 * What the overlay does with each user decision. A callback that hands work to
 * the content session may return a promise; the model awaits whatever each
 * returns, so async actions stay observable instead of being hidden behind a
 * fire-and-forget call at the callback site.
 */
export interface OverlayCallbacks {
  onConfirm: (spans: PiiSpan[]) => void | Promise<void>;
  onPasteOriginal: () => void | Promise<void>;
  onCancel: () => void | Promise<void>;
  onFeedback: (entry: FeedbackEntry) => void | Promise<void>;
  onAddToAllowlist: (text: string) => void | Promise<void>;
  onEditDetails: (text: string) => void | Promise<void>;
}

export interface SpanState extends RenderSpanState {
  manualOverride: boolean;
  allowlisted: boolean;
}

export interface DismissMenuState {
  index: number;
  spanText: string;
  anchorRect: { top: number; right: number; bottom: number; left: number };
}

export type ThresholdResolver = (span: PiiSpan) => number;

export interface OverlayModelOptions {
  originalText: string;
  spans: PiiSpan[];
  callbacks: OverlayCallbacks;
  threshold: ThresholdResolver;
  timings?: DetectionTimings;
  nerFailure?: NerRunFailure;
  /**
   * How the preview names each replacement. Required because only the caller
   * knows the vault/EntityMap the confirm pass will allocate against; a local
   * fallback would number from zero and show tokens the paste never emits.
   */
  previewResolverFactory: PreviewResolverFactory;
}

export class OverlayModel {
  readonly originalText: string;
  readonly timings?: DetectionTimings;
  readonly nerFailure?: NerRunFailure;
  private readonly threshold: ThresholdResolver;
  private readonly callbacks: OverlayCallbacks;
  private disposed = false;
  /**
   * Character offset of the currently selected snippet within
   * `originalText`, recorded by the overlay's selection handler. Manual
   * marks must land where the user actually selected — the first occurrence
   * of the selected text is often the wrong one.
   */
  private selectedSnippetStart: number | null = null;

  spanStates: Writable<SpanState[]>;
  manualSpans: Writable<PiiSpan[]>;
  confidenceThreshold: Writable<number>;
  selectedSnippet: Writable<string | null>;
  dismissMenu: Writable<DismissMenuState | null>;

  totalCount: Readable<number>;
  enabledCount: Readable<number>;
  highlightedHtml: Readable<string>;
  previewText: Readable<string>;
  mainIndices: Readable<number[]>;
  codeBlockIndices: Readable<number[]>;

  private readonly previewResolverFactory: PreviewResolverFactory;

  constructor({
    originalText,
    spans,
    callbacks,
    threshold,
    timings,
    nerFailure,
    previewResolverFactory,
  }: OverlayModelOptions) {
    this.previewResolverFactory = previewResolverFactory;
    this.originalText = originalText;
    this.callbacks = callbacks;
    this.threshold = threshold;
    const initialThreshold = spans.length ? Math.min(...spans.map((s) => threshold(s))) : 0.5;

    this.spanStates = writable(
      spans.map((s) => ({
        span: s,
        enabled: !s.inCodeBlock && s.score >= threshold(s),
        entityType: s.entity_type,
        manualOverride: false,
        allowlisted: false,
      })),
    );
    this.manualSpans = writable<PiiSpan[]>([]);
    this.confidenceThreshold = writable(initialThreshold);
    this.selectedSnippet = writable<string | null>(null);
    this.dismissMenu = writable<DismissMenuState | null>(null);
    this.timings = timings;
    this.nerFailure = nerFailure;

    this.totalCount = derived(
      [this.spanStates, this.manualSpans],
      ([states, manuals]) => states.length + manuals.length,
    );
    this.enabledCount = derived(
      [this.spanStates, this.manualSpans],
      ([states, manuals]) => states.filter((s) => s.enabled).length + manuals.length,
    );
    this.highlightedHtml = derived([this.spanStates, this.manualSpans], ([states, manuals]) =>
      buildHighlightedHtml(this.originalText, states, manuals),
    );
    this.previewText = derived([this.spanStates, this.manualSpans], ([states, manuals]) =>
      buildPreview(this.originalText, states, manuals, this.previewResolverFactory()),
    );
    this.mainIndices = derived(this.spanStates, (states) => {
      const out: number[] = [];
      for (let i = 0; i < states.length; i++) if (!states[i].span.inCodeBlock) out.push(i);
      out.sort((a, b) => severityRank(states[a].span) - severityRank(states[b].span) || a - b);
      return out;
    });
    this.codeBlockIndices = derived(this.spanStates, (states) => {
      const out: number[] = [];
      for (let i = 0; i < states.length; i++) if (states[i].span.inCodeBlock) out.push(i);
      return out;
    });
  }

  /**
   * Effective threshold for a span. The slider acts as a "min confidence"
   * floor — when the adaptive resolver is configured we take the higher of
   * the adaptive value and the slider, so dragging the slider up always
   * tightens the gate (but never loosens it below the adaptive baseline).
   */
  thresholdFor(span: PiiSpan): number {
    return Math.max(this.threshold(span), get(this.confidenceThreshold));
  }

  isBelowThreshold(state: SpanState): boolean {
    return state.span.score < this.thresholdFor(state.span);
  }

  toggle(index: number, enabled: boolean): void {
    this.spanStates.update((states) => {
      if (!states[index]) return states;
      const next = states.slice();
      next[index] = { ...next[index], enabled, manualOverride: true };
      return next;
    });
  }

  async retype(index: number, newType: EntityType): Promise<void> {
    const states = get(this.spanStates);
    const state = states[index];
    if (!state || state.entityType === newType) return;
    this.spanStates.set(
      states.map((current, i) => (i === index ? { ...current, entityType: newType } : current)),
    );
    await this.callbacks.onFeedback({
      text: state.span.text,
      detectedType: state.entityType,
      correctedType: newType,
      context: this.extractContext(state.span.start, state.span.end),
      timestamp: Date.now(),
    });
  }

  openDismissMenu(index: number, anchorRect: DismissMenuState['anchorRect']): void {
    const state = get(this.spanStates)[index];
    if (!state) return;
    this.dismissMenu.set({ index, spanText: state.span.text, anchorRect });
  }

  closeDismissMenu(): void {
    this.dismissMenu.set(null);
  }

  /**
   * Persistence choice from the dismiss menu:
   *  - 'none'     → just this time, no allowlist write
   *  - 'value'    → also add the exact value to the allowlist
   *  - 'pattern'  → also open options page so the user can craft a pattern
   */
  async confirmDismiss(persist: 'none' | 'value' | 'pattern'): Promise<void> {
    const menu = get(this.dismissMenu);
    if (!menu) return;
    const index = menu.index;
    const willAllowlist = persist !== 'none';
    const states = get(this.spanStates);
    const snapshot = states[index];
    this.dismissMenu.set(null);
    if (!snapshot) return;
    this.spanStates.set(
      states.map((state, i) =>
        i === index
          ? { ...state, enabled: false, manualOverride: true, allowlisted: willAllowlist }
          : state,
      ),
    );
    await this.callbacks.onFeedback({
      text: snapshot.span.text,
      detectedType: snapshot.span.entity_type,
      correctedType: 'NOT_PII',
      context: this.extractContext(snapshot.span.start, snapshot.span.end),
      timestamp: Date.now(),
    });
    if (persist === 'value') await this.callbacks.onAddToAllowlist(snapshot.span.text);
    if (persist === 'pattern') await this.callbacks.onEditDetails(snapshot.span.text);
  }

  removeManual(index: number): void {
    this.manualSpans.update((spans) => spans.filter((_, i) => i !== index));
  }

  async addManual(text: string, entityType: EntityType): Promise<boolean> {
    // Prefer the position the user actually selected. `indexOf` alone flags
    // the first occurrence of the text, which mislabels the wrong region
    // whenever the same snippet appears more than once.
    const startIdx = this.resolveManualStart(text);
    if (startIdx === -1) return false;
    const start = stringIndexToByteOffset(this.originalText, startIdx);
    const span: PiiSpan = {
      start,
      end: start + stringIndexToByteOffset(text, text.length),
      entity_type: entityType,
      score: 1.0,
      text,
      source: 'manual',
    };
    this.manualSpans.update((spans) => [...spans, span]);
    await this.callbacks.onFeedback({
      text,
      detectedType: null,
      correctedType: entityType,
      context: this.extractContext(span.start, span.end),
      timestamp: Date.now(),
    });
    this.selectedSnippetStart = null;
    this.selectedSnippet.set(null);
    return true;
  }

  /**
   * Character index for a manual mark: the recorded selection start when it
   * still points at exactly the selected text, otherwise the first
   * occurrence (previous behaviour, kept for programmatic calls without a
   * selection).
   */
  private resolveManualStart(text: string): number {
    const recorded = this.selectedSnippetStart;
    if (
      recorded !== null &&
      recorded >= 0 &&
      recorded + text.length <= this.originalText.length &&
      this.originalText.slice(recorded, recorded + text.length) === text
    ) {
      return recorded;
    }
    return this.originalText.indexOf(text);
  }

  setSelectedSnippet(text: string | null, start?: number): void {
    this.selectedSnippetStart = text !== null && typeof start === 'number' ? start : null;
    this.selectedSnippet.set(text);
  }

  setThreshold(value: number): void {
    this.confidenceThreshold.set(value);
    this.spanStates.update((states) =>
      states.map((s) =>
        s.manualOverride
          ? s
          : {
              ...s,
              enabled: !s.span.inCodeBlock && s.span.score >= this.thresholdFor(s.span),
            },
      ),
    );
  }

  async confirm(): Promise<PiiSpan[]> {
    if (this.disposed) return [];
    this.disposed = true;
    const states = get(this.spanStates);
    const manuals = get(this.manualSpans);
    const all = [...collectApprovedSpans(states), ...manuals];
    await this.callbacks.onConfirm(all);
    return all;
  }

  async pasteOriginal(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    await this.callbacks.onPasteOriginal();
  }

  async cancel(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    await this.callbacks.onCancel();
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  private extractContext(start: number, end: number): string {
    const startIndex = byteOffsetToStringIndex(this.originalText, start);
    const endIndex = byteOffsetToStringIndex(this.originalText, end);
    const ctxStart = Math.max(0, startIndex - 20);
    const ctxEnd = Math.min(this.originalText.length, endIndex + 20);
    return this.originalText.slice(ctxStart, ctxEnd);
  }
}
