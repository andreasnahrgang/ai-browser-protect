/**
 * Privacy Guardrail — Shadow host bootstrap (content UI)
 *
 * Every content surface that renders in a closed shadow root repeats the same
 * three steps: create the host div, attach the root, and inline its stylesheet
 * first so the design-system `:host` tokens apply before any surface markup.
 * This module owns that scaffold; each surface keeps its own elements,
 * mounting policy and teardown.
 */

export interface ShadowHostOptions {
  /** Host id, for surfaces the page or tests address by id. */
  id?: string;
  /** Host class, for surfaces that are located by class instead. */
  className?: string;
  /** Stylesheet text inlined into the root before any surface markup. */
  styles: string;
}

export interface ShadowHostParts {
  host: HTMLDivElement;
  shadow: ShadowRoot;
  /** The inlined stylesheet, already the shadow root's first child. Useful to
   *  callers that rebuild the root's children on every render. */
  style: HTMLStyleElement;
}

export function createShadowHost({ id, className, styles }: ShadowHostOptions): ShadowHostParts {
  const host = document.createElement('div');
  if (id !== undefined) host.id = id;
  if (className !== undefined) host.className = className;
  // Closed so page scripts and site CSS cannot reach into the surface.
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = styles;
  shadow.appendChild(style);
  return { host, shadow, style };
}
