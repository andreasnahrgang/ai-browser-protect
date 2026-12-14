import { editableHostOf, isPlausibleComposerTarget } from './paste-target';

/**
 * The composer's last observed state. In-memory only, never persisted.
 * `hash` is an FNV-1a change detector, not a digest.
 */
export interface ComposerSnapshot {
  readonly text: string;
  readonly hash: string;
  readonly length: number;
  readonly at: number;
  readonly generation: number;
  /** True while the current text owes a detection (ADR 0020). */
  readonly dirty: boolean;
}

export interface ComposerObserverOptions {
  /** Maps a DOM event to the page's composer; the default accepts any
   *  plausible textarea/contenteditable. Adapters supply the precise target. */
  resolveComposer?: (event: Event) => HTMLElement | null;
  now?: () => number;
}

// `beforeinput` and the composition pair cover IME input, where some browsers
// deliver the final text only with `compositionend`. No `keydown`/`keyup`:
// key values are never read (ADR 0020).
const OBSERVED_EVENTS = ['input', 'beforeinput', 'compositionstart', 'compositionend'] as const;

function targetOf(event: Event): EventTarget | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  return path[0] ?? event.target;
}

function defaultComposerResolver(event: Event): HTMLElement | null {
  const target = targetOf(event);
  if (!isPlausibleComposerTarget(target)) return null;
  return editableHostOf(target);
}

function readComposerText(composer: HTMLElement): string {
  if (composer.tagName === 'TEXTAREA' || composer.tagName === 'INPUT') {
    return (composer as HTMLTextAreaElement).value;
  }
  // jsdom has no innerText; textContent is the fallback.
  return composer.innerText ?? composer.textContent ?? '';
}

/**
 * Debounced typing review source: keeps the composer's latest text snapshot
 * so the review can run after typing settles and the send gate can bind its
 * one-time token to a hash. No history, no storage, no audit (ADR 0020).
 */
export class ComposerObserver {
  private readonly resolveComposer: (event: Event) => HTMLElement | null;
  private readonly now: () => number;
  private snapshot: ComposerSnapshot | null = null;
  private pendingSuppression: number | null = null;
  private reviewedHash: string | null = null;
  private readonly listeners = new Set<(snapshot: ComposerSnapshot) => void>();
  private running = false;

  constructor(options: ComposerObserverOptions = {}) {
    this.resolveComposer = options.resolveComposer ?? defaultComposerResolver;
    this.now = options.now ?? (() => Date.now());
  }

  /** Capture listeners on window, like the paste path, so page listeners
   *  cannot hide the user's input from the review. */
  start(): void {
    if (this.running) return;
    this.running = true;
    for (const type of OBSERVED_EVENTS) {
      window.addEventListener(type, this.handleEvent, true);
    }
  }

  /** Removes every listener and drops the snapshot (disable/unload rule). */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    for (const type of OBSERVED_EVENTS) {
      window.removeEventListener(type, this.handleEvent, true);
    }
    this.snapshot = null;
    this.pendingSuppression = null;
    this.reviewedHash = null;
  }

  getSnapshot(): ComposerSnapshot | null {
    return this.snapshot;
  }

  /** Called after every new snapshot; returns its unsubscribe function.
   *  Subscribers survive stop() and simply receive nothing while stopped. */
  subscribe(listener: (snapshot: ComposerSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** FNV-1a over UTF-16 code units; 32-bit hex, for hash comparison only. */
  hash(text: string): string {
    let value = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      value ^= text.charCodeAt(i);
      value = Math.imul(value, 0x01000193);
    }
    return (value >>> 0).toString(16).padStart(8, '0');
  }

  /** The next text change is our own replacement of `generation`, not typing. */
  suppressNext(generation: number): void {
    if (this.snapshot?.generation !== generation) return;
    this.pendingSuppression = generation;
  }

  /** The text with `hash` has been reviewed; no detection is owed for it. */
  markReviewed(hash: string): void {
    this.reviewedHash = hash;
    if (!this.snapshot) return;
    this.snapshot = { ...this.snapshot, dirty: this.snapshot.hash !== hash };
  }

  private handleEvent = (event: Event): void => {
    const composer = this.resolveComposer(event);
    if (!composer) return;

    const text = readComposerText(composer);
    const previous = this.snapshot;
    if (previous && previous.text === text) return;

    const suppressed = previous !== null && this.pendingSuppression === previous.generation;
    this.pendingSuppression = null;

    const hash = this.hash(text);
    if (suppressed) this.reviewedHash = hash;

    this.snapshot = {
      text,
      hash,
      length: text.length,
      at: this.now(),
      generation: previous === null ? 1 : previous.generation + 1,
      dirty: hash !== this.reviewedHash,
    };
    this.notifyListeners(this.snapshot);
  };

  private notifyListeners(snapshot: ComposerSnapshot): void {
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // A failing subscriber must not break observation for the others.
      }
    }
  }
}
