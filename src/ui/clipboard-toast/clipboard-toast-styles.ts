import { SHADOW_DESIGN_SYSTEM_STYLES } from '../shared/shadow-design-system';

export const CLIPBOARD_TOAST_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-toast {
    position: fixed;
    bottom: 132px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483646;
    display: inline-flex;
    align-items: center;
    gap: 12px;
    width: max-content;
    max-width: min(480px, calc(100vw - 32px));
    padding: 10px 12px;
    border-radius: var(--pg-radius-md);
    font-size: 13px;
    line-height: 1.4;
    pointer-events: auto;
    animation: pg-design-pop-in 160ms ease-out;
  }

  .pg-toast-status {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--pg-color-success);
    box-shadow: 0 0 0 3px rgb(34 197 94 / 16%);
    flex: 0 0 auto;
  }

  .pg-toast-msg {
    flex: 1;
    min-width: 0;
  }

  .pg-toast-btn {
    padding: 6px 10px;
    white-space: nowrap;
  }

  .pg-toast-btn[hidden] {
    display: none;
  }

  @media (max-width: 520px) {
    .pg-toast {
      align-items: flex-start;
      width: calc(100vw - 32px);
    }

    .pg-toast-btn {
      white-space: normal;
      text-align: left;
    }
  }
`;
