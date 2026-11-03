import tokensCss from './shadow-tokens.css';

/**
 * Shared design-system primitives for Shadow DOM UI mounted from content
 * scripts. Shadow roots do not inherit the popup/options stylesheet, so the
 * token file is imported here as text and inlined into each root; its
 * `:host` selector is what publishes the custom properties inside the root.
 * There is no second palette: every value below is a token reference.
 */
export const SHADOW_DESIGN_SYSTEM_STYLES = `
  :host {
    all: initial;
  }

  ${tokensCss}

  .pg-design-surface {
    box-sizing: border-box;
    border: 1px solid var(--color-border-on-dark);
    background: var(--color-header);
    color: var(--color-on-dark);
    box-shadow: var(--shadow-floating);
    font-family: var(--font-sans);
    letter-spacing: 0;
  }

  .pg-design-surface[data-theme="light"] {
    border-color: var(--color-border);
    background: var(--color-card);
    color: var(--color-ink);
    box-shadow: var(--shadow-floating-light);
    --color-focus: var(--color-accent-hover);
  }

  .pg-design-muted {
    color: var(--color-muted-on-dark);
  }

  .pg-design-surface[data-theme="light"] .pg-design-muted {
    color: var(--color-muted);
  }

  .pg-design-button {
    appearance: none;
    box-sizing: border-box;
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-sm);
    background: var(--color-accent);
    color: var(--color-on-accent);
    cursor: pointer;
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
    transition:
      background 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }

  .pg-design-button:hover {
    border-color: var(--color-accent-hover);
    background: var(--color-accent-hover);
  }

  .pg-design-button-subtle {
    border-color: var(--color-border-on-dark-strong);
    background: var(--color-surface-on-dark);
    color: var(--color-on-dark);
  }

  .pg-design-button-subtle:hover {
    border-color: var(--color-border-on-dark-strong);
    background: var(--color-surface-on-dark-strong);
  }

  .pg-design-surface[data-theme="light"] .pg-design-button-subtle {
    border-color: var(--color-border);
    background: var(--color-surface);
    color: var(--color-ink);
  }

  .pg-design-surface[data-theme="light"] .pg-design-button-subtle:hover {
    border-color: var(--color-accent);
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .pg-design-button:focus-visible {
    outline: 2px solid var(--color-focus);
    outline-offset: 2px;
  }

  /* Used by horizontally centered fixed surfaces that set left: 50%. */
  @keyframes pg-design-pop-in {
    from {
      opacity: 0;
      transform: translate(-50%, 8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translate(-50%, 0) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      animation-duration: 1ms !important;
      animation-iteration-count: 1 !important;
      scroll-behavior: auto !important;
      transition-duration: 1ms !important;
    }
  }
`;
