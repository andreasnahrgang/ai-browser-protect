/**
 * Privacy Guardrail — Review Overlay state model
 *
 * Holds the reactive state for the Svelte review overlay using Svelte
 * stores (the established pattern in this codebase — see
 * src/popup/popup-model.svelte.ts). Wraps the OverlayCallbacks so
 * components only need to call model methods; the model emits feedback
 * entries identical to the previous vanilla-TS implementation.
 */

import { derived, get, writable, type Readable, type Writable } from 'svelte/store';
import type { EntityType, FeedbackEntry, PiiSpan } from '../../shared/message-types';
import type { ParsedTable } from '../../content/structured/table-parser';
import {
  byteOffsetToStringIndex,
  stringIndexToByteOffset,
} from '../../shared/text-offsets';
import { buildHighlightedHtml, buildPreview } from './overlay-text';
import { buildTableView, type TableView } from './overlay-table';

export { truncate } from './overlay-text';
export type { CellDecision, TableCellView, TableView } from './overlay-table';

export interface OverlayCallbacks {
  /**
   * `approvedCells` is set only on the table path: the accepted cells with
   * their effective entity type, so the caller can render the redacted TSV
   * instead of post-processing flat text (ADR 0012 A4).
   */
  onConfirm: (approvedSpans: PiiSpan[], approvedCells?: ApprovedCell[]) => void;
  onPasteOriginal: () => boolean | Promise<boolean>;
  onCancel: () => void;
  onFeedback: (entry: FeedbackEntry) => void;
  onAddToAllowlist: (text: string) => void;
  onEditDetails: (text: string) => void;
}

/** One accepted table cell: the whole cell is replaced by one placeholder. */
export interface ApprovedCell {
  row: number;
  col: number;
  entityType: EntityType;
  text: string;
}

export interface SpanState {
  span: PiiSpan;
  enabled: boolean;
  entityType: EntityType;
  manualOverride: boolean;
  whitelisted: boolean;
  /** Company policy locked this span on: it stays selected and cannot be toggled, retyped, or dismissed. */
  locked: boolean;
}

function withEffectiveLabel(span: PiiSpan, entityType: EntityType): PiiSpan {
  return {
    ...span,
    entity_type: entityType,
    custom_entity_type: entityType === 'CUSTOM_SECRET' ? span.custom_entity_type : undefined,
  };
}

export interface DismissMenuState {
  index: number;
  spanText: string;
  anchorRect: { top: number; right: number; bottom: number; left: number };
}

/**
 * Table review binding (ADR 0012 A4): the parser's matrix plus the span
 * indices of every cell's findings. The indices refer to the `spans`
 * constructor argument, so a cell decision flows through the very same
 * approve/anonymise path as a span decision.
 */
export interface TableReview {
  table: ParsedTable;
  /** Span indices grouped by anchor cell key, see `cellKey(row, col)`. */
  cellSpanIndices: Readonly<Record<string, readonly number[]>>;
}

export type ThresholdResolver = (span: PiiSpan) => number;

/**
 * Returns the replacement string the real anonymiser would emit for a
 * given span. Resolvers may hold per-pass state (e.g. dedup new identities
 * by normalised text), so a fresh resolver is built for every preview
 * rebuild via `PreviewResolverFactory`.
 */
export type PreviewResolver = (span: PiiSpan) => string;
export type PreviewResolverFactory = () => PreviewResolver;

export class OverlayModel {
  readonly originalText: string;
  readonly timings?: { totalMs: number };
  readonly tableReview: TableReview | null;
  private readonly thresholdFn: ThresholdResolver | null;
  private readonly callbacks: OverlayCallbacks;
  private destroyed = false;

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
  /** Matrix view for structured pastes; `null` on the plain-text path. */
  tableView: Readable<TableView | null>;

  private readonly previewResolverFactory: PreviewResolverFactory | null;
  private readonly lockedFn: ((span: PiiSpan) => boolean) | null;

  constructor(
    originalText: string,
    spans: PiiSpan[],
    callbacks: OverlayCallbacks,
    confidenceThreshold: number | ThresholdResolver,
    timings?: { totalMs: number },
    previewResolverFactory?: PreviewResolverFactory,
    lockedFn?: (span: PiiSpan) => boolean,
    tableReview?: TableReview | null,
  ) {
    this.previewResolverFactory = previewResolverFactory ?? null;
    this.lockedFn = lockedFn ?? null;
    this.tableReview = tableReview ?? null;
    this.originalText = originalText;
    this.callbacks = callbacks;
    this.thresholdFn =
      typeof confidenceThreshold === 'function' ? confidenceThreshold : null;
    const initialThreshold = this.thresholdFn
      ? spans.length
        ? Math.min(...spans.map((s) => this.thresholdFn!(s)))
        : 0.5
      : (confidenceThreshold as number);

    this.spanStates = writable(
      spans.map((s) => {
        const locked = this.lockedFn ? this.lockedFn(s) : false;
        return {
          span: s,
          // A locked span stays selected: company policy decided it, so
          // threshold sliders and manual clicks cannot deselect it.
          enabled:
            locked ||
            (!s.inCodeBlock && s.score >= (this.thresholdFn ? this.thresholdFn(s) : initialThreshold)),
          entityType: s.entity_type,
          manualOverride: false,
          whitelisted: false,
          locked,
        };
      }),
    );
    this.manualSpans = writable<PiiSpan[]>([]);
    this.confidenceThreshold = writable(initialThreshold);
    this.selectedSnippet = writable<string | null>(null);
    this.dismissMenu = writable<DismissMenuState | null>(null);
    this.timings = timings;

    this.totalCount = derived(
      [this.spanStates, this.manualSpans],
      ([states, manuals]) => states.length + manuals.length,
    );
    this.enabledCount = derived(
      [this.spanStates, this.manualSpans],
      ([states, manuals]) => states.filter((s) => s.enabled).length + manuals.length,
    );
    this.highlightedHtml = derived(
      [this.spanStates, this.manualSpans],
      ([states, manuals]) => buildHighlightedHtml(this.originalText, states, manuals),
    );
    this.previewText = derived(
      [this.spanStates, this.manualSpans],
      ([states, manuals]) => {
        const resolver = this.previewResolverFactory
          ? this.previewResolverFactory()
          : null;
        return buildPreview(this.originalText, states, manuals, resolver);
      },
    );
    this.mainIndices = derived(this.spanStates, (states) => {
      const out: number[] = [];
      for (let i = 0; i < states.length; i++) if (!states[i].span.inCodeBlock) out.push(i);
      return out;
    });
    this.codeBlockIndices = derived(this.spanStates, (states) => {
      const out: number[] = [];
      for (let i = 0; i < states.length; i++) if (states[i].span.inCodeBlock) out.push(i);
      return out;
    });
    this.tableView = derived(this.spanStates, (states) =>
      this.tableReview
        ? buildTableView(this.tableReview.table, this.tableReview.cellSpanIndices, states)
        : null,
    );
  }

  /**
   * Effective threshold for a span. The slider acts as a "min confidence"
   * floor — when the adaptive resolver is configured we take the higher of
   * the adaptive value and the slider, so dragging the slider up always
   * tightens the gate (but never loosens it below the adaptive baseline).
   */
  thresholdFor(span: PiiSpan): number {
    const slider = get(this.confidenceThreshold);
    if (!this.thresholdFn) return slider;
    return Math.max(this.thresholdFn(span), slider);
  }

  isBelowThreshold(state: SpanState): boolean {
    return state.span.score < this.thresholdFor(state.span);
  }

  toggle(index: number, enabled: boolean): void {
    this.spanStates.update((states) => {
      if (!states[index] || states[index].locked) return states;
      const next = states.slice();
      next[index] = { ...next[index], enabled, manualOverride: true };
      return next;
    });
  }

  retype(index: number, newType: EntityType): void {
    this.spanStates.update((states) => {
      const state = states[index];
      if (!state || state.locked || state.entityType === newType) return states;
      const next = states.slice();
      next[index] = { ...state, entityType: newType };
      this.callbacks.onFeedback({
        text: state.span.text,
        detectedType: state.entityType,
        correctedType: newType,
        context: this.extractContext(state.span.start, state.span.end),
        timestamp: Date.now(),
      });
      return next;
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
  confirmDismiss(persist: 'none' | 'value' | 'pattern'): void {
    const menu = get(this.dismissMenu);
    if (!menu) return;
    this.dismissMenu.set(null);
    this.dismissSpan(menu.index, persist);
  }

  /**
   * Cell actions delegate to the span actions of the cell's findings, which
   * is what makes a cell behave exactly like one span — dismiss and lock
   * included (ADR 0012 A4).
   */
  toggleCell(row: number, col: number, enabled: boolean): void {
    for (const index of this.cellSpanIndices(row, col)) this.toggle(index, enabled);
  }

  retypeCell(row: number, col: number, newType: EntityType): void {
    for (const index of this.cellSpanIndices(row, col)) this.retype(index, newType);
  }

  openDismissMenuCell(
    row: number,
    col: number,
    anchorRect: DismissMenuState['anchorRect'],
  ): void {
    // Locked findings are not dismissible, so open the menu for one that is.
    const index = this.cellSpanIndices(row, col).find(
      (i) => !get(this.spanStates)[i]?.locked,
    );
    if (index === undefined) return;
    this.openDismissMenu(index, anchorRect);
  }

  dismissCell(row: number, col: number, persist: 'none' | 'value' | 'pattern'): void {
    for (const index of this.cellSpanIndices(row, col)) this.dismissSpan(index, persist);
  }

  /** Dismiss one span; the shared core of the menu and the cell action. */
  private dismissSpan(index: number, persist: 'none' | 'value' | 'pattern'): void {
    let snapshot: SpanState | undefined;
    this.spanStates.update((states) => {
      snapshot = states[index];
      if (!snapshot || snapshot.locked) return states;
      const next = states.slice();
      next[index] = {
        ...snapshot,
        enabled: false,
        manualOverride: true,
        whitelisted: persist !== 'none',
      };
      return next;
    });
    if (!snapshot || snapshot.locked) return;
    const cap = snapshot;
    this.callbacks.onFeedback({
      text: cap.span.text,
      detectedType: cap.span.entity_type,
      correctedType: 'NOT_PII',
      context: this.extractContext(cap.span.start, cap.span.end),
      timestamp: Date.now(),
    });
    if (persist === 'value') this.callbacks.onAddToAllowlist(cap.span.text);
    if (persist === 'pattern') this.callbacks.onEditDetails(cap.span.text);
  }

  removeManual(index: number): void {
    this.manualSpans.update((spans) => spans.filter((_, i) => i !== index));
  }

  addManual(text: string, entityType: EntityType): boolean {
    const startIdx = this.originalText.indexOf(text);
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
    this.callbacks.onFeedback({
      text,
      detectedType: null,
      correctedType: entityType,
      context: this.extractContext(span.start, span.end),
      timestamp: Date.now(),
    });
    this.selectedSnippet.set(null);
    return true;
  }

  setSelectedSnippet(text: string | null): void {
    this.selectedSnippet.set(text);
  }

  setThreshold(value: number): void {
    this.confidenceThreshold.set(value);
    this.spanStates.update((states) =>
      states.map((s) =>
        s.manualOverride || s.locked
          ? s
          : {
              ...s,
              enabled:
                !s.span.inCodeBlock && s.span.score >= this.thresholdFor(s.span),
            },
      ),
    );
  }

  confirm(): PiiSpan[] {
    if (this.destroyed) return [];
    const states = get(this.spanStates);
    const manuals = get(this.manualSpans);
    const approved = states
      .filter((s) => s.enabled)
      .map((s) => withEffectiveLabel(s.span, s.entityType));
    const all = [...approved, ...manuals];
    const cells = this.approvedCells(states);
    this.destroyed = true;
    this.callbacks.onConfirm(all, cells.length > 0 ? cells : undefined);
    return all;
  }

  pasteOriginal(): void {
    if (this.destroyed) return;
    void Promise.resolve(this.callbacks.onPasteOriginal()).catch(() => undefined);
  }

  cancel(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.callbacks.onCancel();
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  private cellSpanIndices(row: number, col: number): number[] {
    return get(this.tableView)?.grid[row]?.[col]?.spanIndices ?? [];
  }

  /**
   * Accepted renderable cells of the table view. A mixed cell counts as
   * accepted: at least one of its findings stays selected, and the whole cell
   * is replaced by a single placeholder either way (ADR 0012 §8).
   */
  private approvedCells(states: readonly SpanState[]): ApprovedCell[] {
    const view = get(this.tableView);
    if (!view) return [];
    const cells: ApprovedCell[] = [];
    for (const line of view.grid) {
      for (const cell of line) {
        if (cell.covered || cell.decision === 'none' || cell.decision === 'rejected') continue;
        const enabled = cell.spanIndices.find((index) => states[index]?.enabled);
        const entityType =
          cell.entityType ?? (enabled === undefined ? null : states[enabled].entityType);
        if (!entityType) continue;
        cells.push({ row: cell.row, col: cell.col, entityType, text: cell.text });
      }
    }
    return cells;
  }

  private extractContext(start: number, end: number): string {
    const startIndex = byteOffsetToStringIndex(this.originalText, start);
    const endIndex = byteOffsetToStringIndex(this.originalText, end);
    const ctxStart = Math.max(0, startIndex - 20);
    const ctxEnd = Math.min(this.originalText.length, endIndex + 20);
    return this.originalText.slice(ctxStart, ctxEnd);
  }
}
