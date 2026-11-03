import type { SiteAdapter } from '../site-adapters/site-adapter';
import { findLooseTokenAnchors } from './banner-anchor';
import { isInEditableRegion } from '../ui/shared/editable-region';
import { attachDeAnonBanner, type AttachedBanner } from '../ui/de-anon-banner';
import type { ConversationScope } from '../../shared/detection/conversation-scope';
import type { Settings } from '../../shared/protocol/settings-types';

export interface ConversationBannerCoordinatorDeps {
  adapter: SiteAdapter;
  /** Current settings; seeded with the defaults before the first load resolves. */
  getSettings: () => Settings;
  /**
   * Current scope, read on each call rather than captured: a banner attached
   * early must resolve against what the page knows now, not what it knew then.
   */
  getScope: () => ConversationScope;
}

/**
 * Owns the de-anonymization banners on the page: where they attach, which of
 * them are loose fallbacks, and how their counts follow the current scope.
 *
 * Kept apart from the conversation ledger because this half mutates the DOM
 * while the ledger half is pure. The manager asks it to attach or refresh; it
 * never asks the ledger to remember banner state.
 */
export class ConversationBannerCoordinator {
  /**
   * Banners currently on the page. `loose` marks banners placed by the
   * fallback, not on a matched turn.
   */
  private readonly attached: Array<{ banner: AttachedBanner; loose: boolean }> = [];

  constructor(private readonly deps: ConversationBannerCoordinatorDeps) {}

  /**
   * Offer a banner on any region holding a resolvable token, but only when the
   * adapter's reply selectors match nothing on the page.
   *
   * This is what a rotted selector costs: precision. The banner lands on a
   * block the token sits in rather than on the reply the site knows it to be
   * part of, and it reads inert text only — but it appears, which is the whole
   * difference between a redesign costing polish and costing the feature.
   *
   * If the adapter finds any replies, we trust it to find all of them. A token
   * outside them is then in the user's message, a sidebar title or similar, not
   * in a reply. So the fallback stays off, and its banners from before the first
   * reply matched are removed.
   */
  attachLoose(composer: HTMLElement | null, transcript: string): void {
    const turns = this.deps.adapter.getResponseElements();
    if (turns.length > 0) {
      this.detachLoose();
      return;
    }

    const scope = this.deps.getScope();
    // One check over the text already in hand, rather than a walk that asks the
    // same question of every node on the page and finds nothing.
    if (scope.size === 0 || !scope.mightResolve(transcript)) return;

    const anchors = findLooseTokenAnchors(
      document.body,
      turns,
      composer,
      (text) => scope.mightResolve(text) && scope.resolve(text).matches.length > 0,
      this.deps.adapter.getUserMessageElements?.() ?? [],
    );
    for (const anchor of anchors) {
      this.attach(anchor, false);
    }
  }

  private detachLoose(): void {
    for (let i = this.attached.length - 1; i >= 0; i--) {
      const { banner, loose } = this.attached[i];
      if (!loose) continue;
      banner.detach();
      this.attached.splice(i, 1);
    }
  }

  /**
   * Attach a banner, remembering it so its count can follow the scope.
   *
   * The composer is refused here as well as inside the banner. The banner knows
   * what an editable element looks like; only the adapter knows which element
   * this site's message box is, and a turn selector that has rotted onto it
   * must not end up with a reveal control over text the user is about to send.
   *
   * Only banners on a matched turn read form controls. The others are loose,
   * and {@link detachLoose} may remove them later.
   */
  attach(element: HTMLElement, onMatchedTurn: boolean): boolean {
    if (isInEditableRegion(element, this.deps.adapter.getInputElement())) return false;

    const banner = attachDeAnonBanner(element, (text) => this.deps.getScope().resolve(text), {
      theme: this.deps.getSettings().theme,
      readFormControls: onMatchedTurn,
    });
    if (!banner) return false;
    this.attached.push({ banner, loose: !onMatchedTurn });
    return true;
  }

  /**
   * Bring page surfaces up to date with the current scope, and offer a banner
   * to replies that had nothing resolvable when they arrived.
   *
   * The second half matters as much as the first: a reply that streamed in
   * before its conversation's record finished loading was passed over, and
   * without this it would stay passed over until the next mutation.
   *
   * Mutates the DOM by attaching banners, so the ledger rebuilds the scope
   * separately rather than hiding this inside it.
   */
  sync(): void {
    for (let i = this.attached.length - 1; i >= 0; i--) {
      const { banner } = this.attached[i];
      if (!banner.element.isConnected) {
        this.attached.splice(i, 1);
        continue;
      }
      banner.refresh();
    }

    if (this.deps.getScope().size === 0) return;
    for (const element of this.deps.adapter.getResponseElements()) {
      this.attach(element, true);
    }
  }
}
