import { PRODUCT_NAME } from './build-flags';
import type { ComposerMatchState, NerStatus, SystemCompatibilityStatus } from './message-types';
import {
  chipReasonMessage,
  chipReasonMessageForStatus,
  deriveChipReason,
  type ChipLevel,
  type ChipMessage,
  type ChipReason,
} from './page-status-chip-reason';

export type PageProtectionLevel = ChipLevel;

export type PageProtectionReason =
  | ChipReason
  | 'protected'
  | 'generic-composer'
  | 'extension-disabled'
  | 'composer-unverified'
  | 'paste-blocked';

export interface PageProtectionStatus {
  level: PageProtectionLevel;
  reason: PageProtectionReason;
  message: ChipMessage;
}

export interface PageProtectionInputs {
  enabled: boolean;
  composerMatch: ComposerMatchState | null;
  status?: SystemCompatibilityStatus | null;
  nerStatus?: NerStatus | null;
  /** Set when fail-closed just blocked a paste on this page. */
  pasteBlocked?: boolean;
}

const PROTECTED_MESSAGE: ChipMessage = {
  level: 'protected',
  title: 'Protection active',
  detail: 'Text pasted here is reviewed locally before it reaches the chat.',
};

const GENERIC_MESSAGE: ChipMessage = {
  level: 'degraded',
  title: 'Message box changed',
  detail:
    'Protection is active on the box you paste into, but the site markup no longer matches what '
    + `${PRODUCT_NAME} knows. Reload the page if this persists.`,
};

const DISABLED_MESSAGE: ChipMessage = {
  level: 'unprotected',
  title: 'Protection is off',
  detail:
    `${PRODUCT_NAME} is disabled. Pasted text is not reviewed. Enable it in the extension `
    + 'settings.',
};

const UNVERIFIED_MESSAGE: ChipMessage = {
  level: 'degraded',
  title: 'Message box not verified yet',
  detail:
    `${PRODUCT_NAME} has not found this page’s message box yet. Protection starts when the box `
    + 'appears or when you paste.',
};

const PASTE_BLOCKED_MESSAGE: ChipMessage = {
  level: 'unprotected',
  title: 'Paste blocked',
  detail:
    `${PRODUCT_NAME} blocked this paste because this page’s message box could not be verified. `
    + 'Reload the page or contact your administrator.',
};

function withLevel(message: ChipMessage, level: ChipLevel): ChipMessage {
  return { ...message, level };
}

/**
 * The one-time critical Local AI modal owns the page while it is pending.
 * Suppressing the chip avoids a "Protection active" chip sitting behind a
 * modal that says Local AI was just switched off. The chip returns as soon as
 * the modal is dismissed and the next status arrives.
 */
export function shouldSuppressPageChip(status?: SystemCompatibilityStatus | null): boolean {
  return status?.localAiState === 'off-low-memory-auto'
    && status.tier === 'critical'
    && status.criticalModal === 'pending';
}

/**
 * Single page-level protection state for the status chip.
 *
 * Order matters: a disabled extension or a missing message box is unprotected
 * regardless of the model state; a generic composer or a degraded model is
 * degraded; and only a known composer with a healthy pipeline is protected.
 */
export function derivePageProtectionStatus(inputs: PageProtectionInputs): PageProtectionStatus {
  if (!inputs.enabled) {
    return { level: 'unprotected', reason: 'extension-disabled', message: DISABLED_MESSAGE };
  }

  if (inputs.pasteBlocked) {
    return { level: 'unprotected', reason: 'paste-blocked', message: PASTE_BLOCKED_MESSAGE };
  }

  if (inputs.composerMatch === 'none') {
    return {
      level: 'unprotected',
      reason: 'composer-not-found',
      message: withLevel(chipReasonMessage('composer-not-found'), 'unprotected'),
    };
  }

  if (inputs.composerMatch === 'generic') {
    return { level: 'degraded', reason: 'generic-composer', message: GENERIC_MESSAGE };
  }

  const degradedReason = deriveChipReason({
    status: inputs.status,
    nerStatus: inputs.nerStatus,
  });
  if (degradedReason) {
    return {
      level: 'degraded',
      reason: degradedReason,
      message: withLevel(chipReasonMessageForStatus(degradedReason, inputs.status), 'degraded'),
    };
  }

  if (inputs.composerMatch === null) {
    return { level: 'degraded', reason: 'composer-unverified', message: UNVERIFIED_MESSAGE };
  }

  return { level: 'protected', reason: 'protected', message: PROTECTED_MESSAGE };
}
