/**
 * Privacy Guardrail — Review Overlay (Svelte 5 + Shadow DOM)
 *
 * Thin imperative wrapper around the Svelte ReviewOverlay component.
 * Owns the host element, the closed shadow root, the global keyboard
 * shortcuts (Esc / Enter), and the lifecycle of the mounted Svelte
 * component. The Svelte component reads from an OverlayModel instance
 * which holds reactive state and forwards user actions to the
 * OverlayCallbacks supplied by the content script.
 */

import { mount, unmount } from 'svelte';
import overlayShellCss from './styles/shell.css';
import overlayHighlightsCss from './styles/highlights.css';
import overlayPaletteCss from './styles/palette.css';
import overlayMenusCss from './styles/menus.css';
import overlayFooterCss from './styles/footer.css';
import overlayMarkCss from './styles/mark-overlay.css';
import ReviewOverlayComponent from './ReviewOverlay.svelte';
import { createShadowHost } from '../shared/shadow-host';
import {
  OverlayModel,
  type OverlayCallbacks,
  type OverlayModelOptions,
  type ThresholdResolver,
} from './overlay-model';

/**
 * The overlay's shadow-root styles, assembled in source order from the split
 * stylesheets. Tokens come from the shell file's leading `@import`, so it must
 * stay first.
 */
const overlayCss = [
  overlayShellCss,
  overlayHighlightsCss,
  overlayPaletteCss,
  overlayMenusCss,
  overlayFooterCss,
  overlayMarkCss,
].join('\n');

/**
 * Everything the model needs except the threshold, which the host calls a
 * resolver because it names a per-span rule rather than a number.
 */
export type ReviewOverlayHostOptions = Omit<OverlayModelOptions, 'threshold'> & {
  thresholdResolver: ThresholdResolver;
};

/**
 * Shadow DOM overlay for reviewing and correcting PII detections.
 *
 * The overlay renders in a single light style shared with the popup and
 * options page, so it takes no theme option.
 */
export class ReviewOverlayHost {
  private host: HTMLElement;
  private shadow: ShadowRoot;
  private model: OverlayModel;
  private callbacks: OverlayCallbacks;
  // The Svelte 5 mount() return value is opaque; we type it as unknown
  // and pass it back to unmount() during dispose().
  private app: ReturnType<typeof mount> | null = null;
  private keyboardHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor({ callbacks, thresholdResolver, ...modelOptions }: ReviewOverlayHostOptions) {
    // Wrap the supplied callbacks so navigation actions (confirm /
    // pasteOriginal / cancel) tear down the overlay first and then hand the
    // caller's promise back to the model, which awaits it.
    this.callbacks = {
      ...callbacks,
      onConfirm: (approved) => {
        this.dispose();
        return callbacks.onConfirm(approved);
      },
      onPasteOriginal: () => {
        this.dispose();
        return callbacks.onPasteOriginal();
      },
      onCancel: () => {
        this.dispose();
        return callbacks.onCancel();
      },
    };

    this.model = new OverlayModel({
      ...modelOptions,
      callbacks: this.callbacks,
      threshold: thresholdResolver,
    });

    const { host, shadow } = createShadowHost({
      id: 'pg-review-overlay-host',
      styles: overlayCss,
    });
    this.host = host;
    this.shadow = shadow;

    this.app = mount(ReviewOverlayComponent, {
      target: this.shadow,
      props: { model: this.model, shadowRoot: this.shadow },
    });

    this.attachKeyboardShortcuts();
  }

  /** Show the overlay in the DOM. */
  show(): void {
    document.body.appendChild(this.host);
  }

  isMounted(): boolean {
    return this.host.isConnected;
  }

  /** Remove the overlay from the DOM. Idempotent. */
  dispose(): void {
    if (this.keyboardHandler) {
      document.removeEventListener('keydown', this.keyboardHandler);
      this.keyboardHandler = null;
    }
    if (this.app) {
      try {
        unmount(this.app);
      } catch {
        // Already unmounted — ignore.
      }
      this.app = null;
    }
    if (this.host.isConnected) {
      this.host.remove();
    }
  }

  private attachKeyboardShortcuts(): void {
    this.keyboardHandler = (e: KeyboardEvent) => {
      if (this.model.isDisposed()) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        void this.model.confirm();
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        void this.model.cancel();
      }
    };
    document.addEventListener('keydown', this.keyboardHandler);
  }
}
