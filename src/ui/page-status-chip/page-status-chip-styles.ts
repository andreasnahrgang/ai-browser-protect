/** Shared styles for the page status chip's closed shadow root. */

export const CHIP_STYLES = `
  :host { all: initial; }

  .pg-chip {
    position: fixed;
    bottom: 16px;
    left: 16px;
    z-index: 2147483645;
    max-width: min(320px, calc(100vw - 32px));
    background: #1a1a2e;
    color: #e0e0e0;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-size: 12px;
    line-height: 1.4;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    pointer-events: auto;
  }

  .pg-chip[data-theme="light"] {
    background: #ffffff;
    color: #1f2933;
    border-color: #e4e6eb;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.10);
  }

  .pg-chip-header {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .pg-chip-title {
    font-weight: 600;
    flex: 1;
  }

  .pg-chip-toggle {
    appearance: none;
    background: transparent;
    border: 0;
    color: inherit;
    cursor: pointer;
    font: inherit;
    font-size: 14px;
    line-height: 1;
    padding: 2px 6px;
    border-radius: 4px;
    opacity: 0.75;
  }

  .pg-chip-toggle:hover { opacity: 1; }

  .pg-chip-toggle:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  .pg-chip-detail {
    font-size: 12px;
    opacity: 0.85;
  }

  .pg-chip[data-minimized="true"] {
    padding: 6px 10px;
    cursor: pointer;
  }

  .pg-chip[data-minimized="true"] .pg-chip-detail {
    display: none;
  }

  .pg-chip[data-level="protected"] {
    padding: 6px 10px;
    border-color: rgba(34, 197, 94, 0.5);
  }

  .pg-chip[data-level="protected"] .pg-chip-detail,
  .pg-chip[data-level="protected"] .pg-chip-toggle {
    display: none;
  }

  .pg-chip[data-level="unprotected"] {
    border-color: rgba(239, 68, 68, 0.65);
  }

  .pg-chip[data-level="degraded"] {
    border-color: rgba(245, 158, 11, 0.55);
  }
`;
