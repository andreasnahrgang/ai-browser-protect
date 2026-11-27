import { SHADOW_DESIGN_SYSTEM_STYLES } from '../shared/shadow-design-system';

export const SCANNING_INDICATOR_STYLES = `
  ${SHADOW_DESIGN_SYSTEM_STYLES}

  .pg-indicator {
    position: fixed;
    bottom: 80px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483646;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px 8px 12px;
    border-radius: var(--pg-radius-md);
    font-size: 13px;
    line-height: 1.4;
    pointer-events: auto;
    white-space: nowrap;
    animation: pg-design-pop-in 160ms ease-out;
  }

  .pg-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--pg-color-accent);
    box-shadow: 0 0 0 3px rgb(29 78 216 / 18%);
    flex: 0 0 auto;
  }

  .pg-indicator[data-state="warning"] .pg-status-dot {
    background: var(--pg-color-warning);
    box-shadow: 0 0 0 3px rgb(245 158 11 / 20%);
  }

  .pg-label {
    display: inline;
  }

  .pg-ellipsis {
    display: inline-block;
    min-width: 1.6em;
  }

  .pg-ellipsis::after {
    content: '.';
    display: inline-block;
    text-align: left;
    animation: pg-ellipsis-cycle 1.2s steps(1, end) infinite;
  }

  .pg-cancel {
    margin-left: 4px;
    padding: 5px 9px;
  }

  .pg-counter {
    color: inherit;
  }

  @keyframes pg-ellipsis-cycle {
    0%, 33.333% {
      content: '.';
    }

    33.334%, 66.666% {
      content: '..';
    }

    66.667%, 100% {
      content: '...';
    }
  }

  @media (max-width: 420px) {
    .pg-indicator {
      max-width: calc(100vw - 32px);
      white-space: normal;
    }
  }
`;
