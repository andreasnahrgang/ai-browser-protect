import { PRODUCT_NAME } from '../../shared/build-flags';
import type { ThemeSetting } from '../../shared/message-types';
import { MODAL_STYLES } from './critical-local-ai-modal-styles';

export interface CriticalLocalAiModalCallbacks {
  onDismiss: () => Promise<void> | void;
  onOpenSettings: () => Promise<void> | void;
}

export class CriticalLocalAiModal {
  private host: HTMLDivElement;
  private shadow: ShadowRoot;
  private mounted = false;
  private dismissed = false;

  constructor(
    private readonly theme: ThemeSetting,
    private readonly callbacks: CriticalLocalAiModalCallbacks,
  ) {
    this.host = document.createElement('div');
    this.host.id = 'pg-critical-local-ai-modal-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });
    this.shadow.innerHTML = `
      <style>${MODAL_STYLES}</style>
      <div class="pg-critical-modal-backdrop" role="presentation">
        <section class="pg-critical-modal" role="dialog" aria-modal="true" aria-labelledby="pg-critical-modal-title">
          <h2 class="pg-critical-modal-title" id="pg-critical-modal-title">Local AI detection is off to protect this browser</h2>
          <p class="pg-critical-modal-body">
            ${PRODUCT_NAME} detected critical browser-reported memory and turned off Local AI detection once to reduce the risk of browser slowdowns or freezes.
          </p>
          <ul class="pg-critical-modal-list">
            <li>Pattern detection remains active for structured personal data.</li>
            <li>Names, organizations, locations, and context-only PII may be missed while Local AI detection is off.</li>
            <li>You can review this setting and re-enable Local AI detection if you accept the performance risk.</li>
          </ul>
          <div class="pg-critical-modal-actions">
            <button class="pg-critical-modal-button pg-critical-modal-button-secondary" type="button" data-action="dismiss">Keep pattern detection only</button>
            <button class="pg-critical-modal-button pg-critical-modal-button-primary" type="button" data-action="settings">Open settings</button>
          </div>
        </section>
      </div>
    `;
    // Theme is an attribute value, never template markup.
    const modal = this.shadow.querySelector('.pg-critical-modal');
    if (modal) (modal as HTMLElement).dataset.theme = this.theme;
    this.shadow.querySelector('[data-action="dismiss"]')?.addEventListener('click', () => {
      void this.dismiss();
    });
    this.shadow.querySelector('[data-action="settings"]')?.addEventListener('click', () => {
      void this.openSettings();
    });
  }

  show(): void {
    if (this.mounted || this.dismissed) return;
    document.body.appendChild(this.host);
    this.mounted = true;
  }

  isMounted(): boolean {
    return this.mounted;
  }

  async dismiss(): Promise<void> {
    if (this.dismissed) return;
    this.dismissed = true;
    await this.callbacks.onDismiss();
    this.dispose();
  }

  async openSettings(): Promise<void> {
    if (this.dismissed) return;
    await this.callbacks.onOpenSettings();
    await this.dismiss();
  }

  dispose(): void {
    if (!this.mounted) return;
    this.host.remove();
    this.mounted = false;
  }
}
