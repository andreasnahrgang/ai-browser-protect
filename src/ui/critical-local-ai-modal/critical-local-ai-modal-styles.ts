/** Shared styles for the critical local-AI modal's open shadow root. */

export const MODAL_STYLES = `
  :host { all: initial; }

  .pg-critical-modal-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px;
    background: rgba(10, 13, 28, 0.48);
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }

  .pg-critical-modal {
    width: min(520px, calc(100vw - 48px));
    border-radius: 16px;
    background: #151527;
    color: #f6f7fb;
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: 0 24px 70px rgba(0, 0, 0, 0.38);
    padding: 22px;
    line-height: 1.45;
  }

  .pg-critical-modal[data-theme="light"] {
    background: #ffffff;
    color: #172033;
    border-color: #d7dce8;
    box-shadow: 0 24px 70px rgba(15, 23, 42, 0.18);
  }

  .pg-critical-modal-title {
    margin: 0 0 10px;
    font-size: 18px;
    font-weight: 700;
  }

  .pg-critical-modal-body {
    margin: 0 0 12px;
    font-size: 14px;
  }

  .pg-critical-modal-list {
    margin: 0 0 18px;
    padding-left: 20px;
    font-size: 14px;
  }

  .pg-critical-modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    flex-wrap: wrap;
  }

  .pg-critical-modal-button {
    appearance: none;
    border: 1px solid #3b82f6;
    border-radius: 9px;
    padding: 9px 13px;
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .pg-critical-modal-button-primary {
    background: #3b82f6;
    color: #ffffff;
  }

  .pg-critical-modal-button-secondary {
    background: transparent;
    color: inherit;
    border-color: rgba(255, 255, 255, 0.26);
  }

  .pg-critical-modal[data-theme="light"] .pg-critical-modal-button-secondary {
    border-color: #cbd5e1;
  }
`;
