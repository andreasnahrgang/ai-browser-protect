import type { SiteAdapter } from './site-adapters/adapter-interface';
import { isTextFormControl } from './site-adapters/adapter-interface';
import type {
  CancelDetectionRequest,
  CellScanInput,
  CellScanResult,
  ComposerMatchState,
  DetectPiiRequest,
  DetectionCanceledResponse,
  PiiResultResponse,
  PiiSpan,
} from '../shared/message-types';
import { MIN_PASTE_LENGTH } from '../shared/constants';
import { blocksOriginalPaste, requiresPasteConfirmation } from '../shared/enforcement';
import type { EnforcementMode } from '../shared/enforcement';
import { detectionOptionsFromSettings } from '../shared/detection-config';
import { loadSettings } from '../shared/storage';
import { sendRuntimeMessageBestEffort } from './runtime-messaging';
import { parsePastedTable, type ParsedTable } from './structured/table-parser';
import { renderTableTsv } from './structured/table-redaction';

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return String(error);
}

function isExtensionReloadError(message: string): boolean {
  const normalized = message.toLowerCase();
  return (
    normalized.includes('extension context invalidated') ||
    normalized.includes('context invalidated') ||
    normalized.includes('receiving end does not exist')
  );
}

export type CanceledPasteDecision = 'paste-original' | 'drop';

/**
 * How this page's message box was found for a paste.
 *
 * `adapter` — the site adapter resolved it, the intended case.
 * `generic` — the adapter did not, and the paste target itself was taken as
 *   the message box. Protection held; what the adapter knows about this site
 *   has gone stale.
 * `none` — neither. Text reached the page unreviewed, or reviewed text had
 *   nowhere to land.
 */
export type ComposerMatch = ComposerMatchState;

export interface PasteInterceptorCallbacks {
  onAnalyzing: () => void;
  onNoPii: (text: string) => void;
  onPiiDetected: (text: string, spans: PiiSpan[], timings?: { totalMs: number }) => void;
  /**
   * Structured paste (ADR 0012): the parsed table and the per-cell scan.
   * `complete` mirrors the WASM flag — false means at least one cell is not
   * fully checked and the table must never be presented as clean.
   */
  onTableDetected: (
    table: ParsedTable,
    cells: CellScanResult[],
    complete: boolean,
    timings?: { totalMs: number },
  ) => void;
  /** Visible label for a fallback; a fallback is never silent (ADR 0012 §6). */
  onTableFallback?: (message: string) => void;
  onError: (error: string) => void;
  onCanceled: (explicitUserCancel?: boolean) => void;
  onExplicitCancelDecision?: (text: string) => Promise<CanceledPasteDecision> | CanceledPasteDecision;
  /**
   * Reports how the page's message box was found, each time it matters.
   *
   * `adapter` is proof on its own and clears any standing warning — a
   * supported site can stop matching for one route or one moment of a page's
   * build and match again afterwards. The other two are only reported for a
   * paste that mattered: enough text to have been reviewed, aimed at
   * something that could have accepted it.
   */
  onComposerLookup?: (match: ComposerMatch) => void;
  /** Fail-closed blocked a paste because the message box could not be verified. */
  onFailClosedBlocked?: () => void;
  /** Block mode refused an unreviewed bypass path (drop/IME) or a failed detection. */
  onBypassBlocked?: (kind: 'drop' | 'ime' | 'detection-error') => void;
  /** Warn mode saw an unreviewed bypass path but allowed it. */
  onBypassWarned?: (kind: 'drop' | 'ime' | 'detection-error') => void;
}

export interface PasteInterceptorOptions {
  /** Delays detection until the content script has restored its local state. */
  waitForReady?: () => Promise<void>;
}

/**
 * Saved cursor/selection state so we can restore it after async detection.
 * `<textarea>` composers (ChatGPT's current client) keep their caret on
 * `selectionStart`/`selectionEnd`, which no DOM Range can describe, so the
 * two cases are tracked separately.
 */
type SavedSelection =
  | { kind: 'range'; range: Range; inputElement: HTMLElement }
  | {
      kind: 'formControl';
      start: number;
      end: number;
      inputElement: HTMLTextAreaElement | HTMLInputElement;
    };

/**
 * Manages paste event interception on a monitored LLM chat page.
 */
export class PasteInterceptor {
  private adapter: SiteAdapter;
  private callbacks: PasteInterceptorCallbacks;
  private enabled = true;
  private failClosed = false;
  private enforcementMode: EnforcementMode = 'assistive';
  private lastImeWarningAt = 0;
  private requestCounter = 0;
  private activeRequestId: string | null = null;
  private canceledRequestIds = new Set<string>();
  private savedSelection: SavedSelection | null = null;
  private activePasteText: string | null = null;
  private waitForReady: () => Promise<void>;

  constructor(
    adapter: SiteAdapter,
    callbacks: PasteInterceptorCallbacks,
    options: PasteInterceptorOptions = {},
  ) {
    this.adapter = adapter;
    this.callbacks = callbacks;
    this.waitForReady = options.waitForReady ?? (() => Promise.resolve());
  }

  /** Start listening for paste events on the input element. */
  start(): void {
    // Capture on window so a page-level document listener cannot insert the
    // clipboard contents before the asynchronous review flow holds the paste.
    window.addEventListener('paste', this.handlePaste, true);
    window.addEventListener('drop', this.handleDrop, true);
    window.addEventListener('beforeinput', this.handleBeforeInput, true);
  }

  /** Stop listening for paste events. */
  stop(): void {
    window.removeEventListener('paste', this.handlePaste, true);
    window.removeEventListener('drop', this.handleDrop, true);
    window.removeEventListener('beforeinput', this.handleBeforeInput, true);
  }

  /** Enable or disable interception. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Block editable pastes that cannot be tied to a verified message box. */
  setFailClosed(failClosed: boolean): void {
    this.failClosed = failClosed;
  }

  setEnforcementMode(mode: EnforcementMode): void {
    this.enforcementMode = mode;
  }

  cancelActiveDetection(): void {
    if (!this.activeRequestId) return;

    const requestId = this.activeRequestId;
    const text = this.activePasteText;
    this.canceledRequestIds.add(requestId);
    this.activeRequestId = null;

    const request: CancelDetectionRequest = {
      type: 'CANCEL_DETECTION',
      payload: { requestId },
    };
    sendRuntimeMessageBestEffort(request);

    this.callbacks.onCanceled(true);
    void this.resolveExplicitCancellation(text);
  }

  private handlePaste = (event: ClipboardEvent): void => {
    if (!this.enabled) return;

    const target = composedTarget(event);
    const adapterInput = this.adapter.getInputElement();

    // A successful lookup is evidence about the adapter regardless of where
    // this paste is aimed, so it is reported before anything else and clears
    // a standing warning even for a paste this interceptor will ignore.
    if (adapterInput) this.callbacks.onComposerLookup?.('adapter');

    const adapterOwnsTarget =
      !!adapterInput && (adapterInput === target || adapterInput.contains(target as Node | null));

    let inputElement: HTMLElement;
    let degraded = false;

    if (adapterOwnsTarget) {
      inputElement = adapterInput as HTMLElement;
    } else if (isPlausibleComposerTarget(target)) {
      // The adapter either found nothing or found something this paste is not
      // going into. Both are the same situation from here: a plausible
      // message box in front of us that the adapter does not vouch for.
      // Taking it is what keeps a vendor redesign from leaving pastes
      // unreviewed; saying so is what keeps that invisible from being fine.
      inputElement = editableHostOf(target) ?? (target as HTMLElement);
      degraded = true;
    } else {
      if (this.failClosed && isEditablePasteTarget(target)) {
        // The page is a supported chat, the target accepts text, but neither
        // the adapter nor the plausible-composer heuristic can vouch for it.
        // Policy fail-closed means this paste must not proceed unreviewed.
        event.preventDefault();
        event.stopPropagation();
        // Only downgrade the page state when the adapter had nothing either.
        // A page with a known composer where the user pasted into some other
        // field is blocked, but its message box is still recognized.
        if (!adapterInput) this.callbacks.onComposerLookup?.('none');
        this.callbacks.onFailClosedBlocked?.();
        return;
      }
      // A stray Ctrl+V, or a paste into a search or settings field. Neither
      // says anything about this page's message box.
      return;
    }

    const text = event.clipboardData?.getData('text/plain') ?? '';

    // Same ClipboardEvent, same paste: Spreadsheet and Word sources ship
    // text/html next to the flat text (ADR 0012 §2). Only a parsed table takes
    // the cell path; everything else stays on today's text path. A small table
    // can ship a short plain text, so the table check runs before the length
    // gate (ADR 0012 §5 uses its own minimum size).
    const html = event.clipboardData?.getData('text/html') ?? '';
    const parsed = html ? parsePastedTable(html, text) : null;
    if (parsed?.kind !== 'table' && (!text || text.length < MIN_PASTE_LENGTH)) return;

    if (degraded) this.callbacks.onComposerLookup?.('generic');

    this.saveSelection(inputElement);

    // Block the default paste
    event.preventDefault();
    event.stopPropagation();

    if (parsed?.kind === 'table') {
      void this.processPaste(text, parsed);
      return;
    }

    if (parsed?.kind === 'fallback' && parsed.reason !== 'no-table') {
      if (blocksOriginalPaste(this.enforcementMode) && parsed.reason === 'parse-error') {
        // Fail closed: an unreadable table must not become an unreviewed insert.
        this.callbacks.onError('Table could not be read. Paste blocked by policy.');
        return;
      }
      this.callbacks.onTableFallback?.(parsed.message);
    }

    void this.processPaste(text);
  };

  private saveSelection(inputElement: HTMLElement): void {
    this.savedSelection = null;
    if (isTextFormControl(inputElement)) {
      this.savedSelection = {
        kind: 'formControl',
        start: inputElement.selectionStart ?? inputElement.value.length,
        end: inputElement.selectionEnd ?? inputElement.value.length,
        inputElement,
      };
      return;
    }
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      this.savedSelection = {
        kind: 'range',
        range: selection.getRangeAt(0).cloneRange(),
        inputElement,
      };
    }
  }

  private handleDrop = (event: DragEvent): void => {
    if (!this.enabled) return;

    const text = event.dataTransfer?.getData('text/plain');
    if (!text || text.length < MIN_PASTE_LENGTH) return;

    const target = composedTarget(event);
    const adapterInput = this.adapter.getInputElement();
    const adapterOwnsTarget =
      !!adapterInput && (adapterInput === target || adapterInput.contains(target as Node | null));
    if (!adapterOwnsTarget && !isPlausibleComposerTarget(target)) {
      if (this.failClosed && isEditablePasteTarget(target)) {
        event.preventDefault();
        event.stopPropagation();
        if (!adapterInput) this.callbacks.onComposerLookup?.('none');
        this.callbacks.onFailClosedBlocked?.();
      }
      return;
    }

    const inputElement = adapterOwnsTarget
      ? adapterInput as HTMLElement
      : editableHostOf(target) ?? (target as HTMLElement);

    event.preventDefault();
    event.stopPropagation();
    if (!adapterOwnsTarget) this.callbacks.onComposerLookup?.('generic');
    else this.callbacks.onComposerLookup?.('adapter');
    this.saveSelection(inputElement);
    void this.processPaste(text);
  };

  private handleBeforeInput = (event: InputEvent): void => {
    if (!this.enabled) return;
    if (event.inputType !== 'insertCompositionText' && event.inputType !== 'insertFromComposition') {
      return;
    }

    const target = composedTarget(event);
    const adapterInput = this.adapter.getInputElement();
    const adapterOwnsTarget = !!adapterInput
      && (adapterInput === target || adapterInput.contains(target as Node | null));
    if (!adapterOwnsTarget && !isPlausibleComposerTarget(target)) return;

    if (this.enforcementMode === 'block') {
      event.preventDefault();
      event.stopPropagation();
      this.callbacks.onBypassBlocked?.('ime');
      return;
    }

    if (this.enforcementMode === 'warn' && Date.now() - this.lastImeWarningAt > 10_000) {
      this.lastImeWarningAt = Date.now();
      this.callbacks.onBypassWarned?.('ime');
    }
  };

  private async processPaste(text: string, table?: ParsedTable): Promise<void> {
    try {
      await this.waitForReady();
    } catch (error) {
      this.callbacks.onError(getErrorMessage(error));
      this.handleFailedDetectionPaste(text);
      return;
    }

    // Settings can disable interception while the synchronous guard holds an
    // initial page-load paste. Restore that paste once the preference is known.
    if (!this.enabled) {
      this.pasteOriginal(table ? renderTableTsv(table, [], { annotate: false }) : text);
      return;
    }

    this.callbacks.onAnalyzing();
    await this.analyze(text, table);
  }

  private async analyze(text: string, table?: ParsedTable): Promise<void> {
    const requestId = `pg_${++this.requestCounter}_${Date.now()}`;
    this.activeRequestId = requestId;
    // The cancel path pastes this back, so a table has to come back as TSV.
    this.activePasteText = table ? renderTableTsv(table, [], { annotate: false }) : text;

    try {
      const settings = await loadSettings();
      if (this.canceledRequestIds.delete(requestId)) {
        return;
      }

      const request: DetectPiiRequest = {
        type: 'DETECT_PII',
        payload: {
          text,
          requestId,
          config: detectionOptionsFromSettings(settings),
          ...(table ? { cells: cellScanInputs(table) } : {}),
        },
      };

      const response: PiiResultResponse | DetectionCanceledResponse =
        await chrome.runtime.sendMessage(request);

      if (this.canceledRequestIds.delete(requestId)) {
        this.activeRequestId = null;
        return;
      }

      if (response?.type === 'DETECTION_CANCELED') {
        this.activeRequestId = null;
        this.activePasteText = null;
        this.savedSelection = null;
        this.callbacks.onCanceled(false);
        return;
      }

      if (!response || response.type !== 'PII_RESULT') {
        this.callbacks.onError('Invalid response from detection pipeline');
        // Assistive mode pastes the original so the user isn't stuck; block
        // mode must still refuse.
        this.handleFailedDetectionPaste(text);
        return;
      }

      if (response.error) {
        this.savedSelection = null;
        this.callbacks.onError(
          response.error === 'text-too-long'
            ? 'Text is too long to scan. Reduce the paste and try again.'
            : 'Detection failed. The paste was not inserted.',
        );
        return;
      }

      const { spans, timings } = response.payload;

      if (table) {
        const cells = response.payload.cells;
        if (!cells) {
          this.callbacks.onError('Invalid response from detection pipeline');
          this.handleFailedDetectionPaste(text);
          return;
        }
        const complete = response.payload.cellsComplete === true;
        // An incomplete table is never "clean", even with zero findings (ADR 0012 §7).
        if (spans.length === 0 && complete) {
          this.callbacks.onNoPii(renderTableTsv(table, [], { annotate: false }));
        } else {
          this.callbacks.onTableDetected(table, cells, complete, timings);
        }
        return;
      }

      if (spans.length === 0) {
        this.callbacks.onNoPii(text);
      } else {
        this.callbacks.onPiiDetected(text, spans, timings);
      }
    } catch (err) {
      if (this.canceledRequestIds.delete(requestId)) {
        this.activeRequestId = null;
        return;
      }

      const errorMessage = getErrorMessage(err);

      if (isExtensionReloadError(errorMessage)) {
        console.warn('[PG:content] Extension reloaded; refresh this page to reattach Privacy Guardrail.');
        this.savedSelection = null;
        this.callbacks.onError('Extension reloaded. Refresh this page and paste again.');
        return;
      }

      console.error('[PG:content] Detection error:', err);
      this.callbacks.onError(errorMessage);
      this.handleFailedDetectionPaste(text);
    } finally {
      if (this.activeRequestId === requestId) {
        this.activeRequestId = null;
        this.activePasteText = null;
      }
    }
  }

  private async resolveExplicitCancellation(text: string | null): Promise<void> {
    try {
      if (text && this.callbacks.onExplicitCancelDecision) {
        const decision = await this.callbacks.onExplicitCancelDecision(text);
        if (decision === 'paste-original') {
          this.pasteOriginal(text);
          return;
        }
      }
    } catch (error) {
      console.error('[PG:content] Cancel decision failed:', error);
    } finally {
      this.activePasteText = null;
      this.savedSelection = null;
    }
  }

  /** Restore the saved cursor position so text inserts at the original caret. */
  private restoreSelection(): void {
    const saved = this.savedSelection;
    if (!saved) return;
    this.savedSelection = null;

    saved.inputElement.focus();

    if (saved.kind === 'formControl') {
      try {
        saved.inputElement.setSelectionRange(saved.start, saved.end);
      } catch {
        // Input types such as `email` reject setSelectionRange; the insert
        // still lands, just at the caret the browser chose on focus.
      }
      return;
    }

    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(saved.range);
    }
  }

  /**
   * A failed detection must not bypass enforcement: block mode never inserts
   * the original, warn mode only after an explicit warning.
   */
  private handleFailedDetectionPaste(text: string): void {
    if (blocksOriginalPaste(this.enforcementMode)) {
      this.callbacks.onBypassBlocked?.('detection-error');
      return;
    }
    if (requiresPasteConfirmation(this.enforcementMode)) {
      this.callbacks.onBypassWarned?.('detection-error');
    }
    this.pasteOriginal(text);
  }

  /** Insert original text into input (fallback on error). */
  pasteOriginal(text: string): void {
    this.insertIntoComposer(text);
  }

  /** Insert anonymized text into input. */
  pasteAnonymized(text: string): void {
    this.insertIntoComposer(text);
  }

  /**
   * Insert into the message box the paste came from.
   *
   * The target comes from the selection saved at paste time, not from a fresh
   * adapter lookup. Review is asynchronous, and asking the adapter again
   * afterwards means the insert can land somewhere else than the text was
   * taken from — or nowhere, if the adapter has stopped matching in between,
   * which is exactly when reviewed text must not be dropped.
   *
   * The adapter is consulted only when there is no saved selection, which is
   * an insert with no paste behind it.
   */
  private insertIntoComposer(text: string): void {
    const input = this.savedSelection?.inputElement ?? this.adapter.getInputElement();
    if (!input) {
      // The review ran and its result has nowhere to land. That used to be a
      // bare `if (input)` with no else, which is the same silence this signal
      // exists to end.
      this.callbacks.onComposerLookup?.('none');
      return;
    }

    this.restoreSelection();
    this.adapter.insertText(input, text);
  }
}

/**
 * The paste's real target.
 *
 * `event.target` is retargeted at the shadow host for a composer inside a
 * shadow root, which reads as "the message box is missing" when it is merely
 * encapsulated. `composedPath()[0]` is the node the user actually typed into.
 */
function composedTarget(event: Event): EventTarget | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  return path[0] ?? event.target;
}

/** Cell address as transport data only; the PiiSpan never carries it (ADR 0012 §3). */
function cellScanInputs(table: ParsedTable): CellScanInput[] {
  return table.cells.map((cell) => ({
    index: cell.row * table.cols + cell.col,
    text: cell.text,
  }));
}

/**
 * The editable element `target` belongs to: itself for a form control, the
 * `contenteditable` host for a node inside a rich editor. Insertion has to
 * address the host, not the paragraph the caret happened to be in.
 */
function editableHostOf(target: EventTarget | null): HTMLElement | null {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return null;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') return element;
  return element.closest<HTMLElement>(
    '[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]',
  ) ?? (element.isContentEditable ? element : null);
}

/**
 * True when this paste target could plausibly be this page's message box —
 * the precondition for taking a paste the adapter did not vouch for.
 *
 * Two things are excluded. A target that accepts no text at all: a stray
 * Ctrl+V outside any field still reaches this listener, and says nothing
 * about the adapter. And a single-line `<input>`: every composer on every
 * supported site is a textarea or a contenteditable, so a paste into a search
 * or settings field is not evidence that the site's message box moved.
 *
 * Duck-typed rather than `instanceof`-checked so it also holds for elements
 * from another realm, matching `isTextFormControl`.
 */
function isPlausibleComposerTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.closest !== 'function') return false;
  if (element.tagName === 'TEXTAREA') return true;
  // `isContentEditable` is the direct answer — and the only one that holds
  // for `contenteditable="plaintext-only"` or an inner node of an editable
  // host — but it is not implemented everywhere the tests run, so the
  // attribute lookup backs it up.
  if (element.isContentEditable) return true;
  return element.closest(
    '[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]',
  ) !== null;
}

/**
 * Whether a paste target accepts typed text. Used only by fail-closed: a paste
 * into a search field or settings input on a chat page is still a paste that
 * cannot be reviewed, while a paste into a button or checkbox is not.
 */
function isEditablePasteTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;

  if (element instanceof HTMLInputElement) {
    return ![
      'button',
      'checkbox',
      'color',
      'file',
      'hidden',
      'image',
      'radio',
      'range',
      'reset',
      'submit',
    ].includes(element.type);
  }

  if (element instanceof HTMLTextAreaElement) return true;
  if (element.isContentEditable) return true;
  return typeof element.closest === 'function'
    && element.closest('[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]') !== null;
}
