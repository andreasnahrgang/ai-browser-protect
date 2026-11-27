import { LOCAL_AI_ACTIVITY_HEARTBEAT_MS } from '../shared/constants';
import { sendRuntimeMessageBestEffort } from './runtime-messaging';

export type ActivityReporter = {
  report: (visible: boolean, force?: boolean) => void;
  reportVisibility: () => void;
  startHeartbeat: () => void;
};

export function createActivityReporter(isEnabled: () => boolean): ActivityReporter {
  let started = false;
  let lastHeartbeatAt = 0;

  function report(visible: boolean, force = false): void {
    if (visible && !isEnabled()) return;
    const now = Date.now();
    if (visible && !force && now - lastHeartbeatAt < LOCAL_AI_ACTIVITY_HEARTBEAT_MS) return;
    lastHeartbeatAt = now;
    sendRuntimeMessageBestEffort({
      type: 'SUPPORTED_PAGE_ACTIVITY',
      payload: { visible },
    });
  }

  function reportUserActivity(): void {
    if (document.visibilityState !== 'visible') return;
    report(true);
  }

  function reportVisibility(): void {
    report(document.visibilityState === 'visible', true);
  }

  function startHeartbeat(): void {
    if (started) return;
    started = true;
    const options: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointermove', reportUserActivity, options);
    window.addEventListener('pointerdown', reportUserActivity, options);
    window.addEventListener('keydown', reportUserActivity, options);
    window.addEventListener('scroll', reportUserActivity, options);
    window.addEventListener('touchstart', reportUserActivity, options);
    window.addEventListener('paste', reportUserActivity, options);
    window.addEventListener('focus', reportVisibility, options);
    window.addEventListener('blur', () => report(false, true), options);
    window.addEventListener('pagehide', () => report(false, true), options);
    document.addEventListener('visibilitychange', reportVisibility);
    reportVisibility();
  }

  return { report, reportVisibility, startHeartbeat };
}
