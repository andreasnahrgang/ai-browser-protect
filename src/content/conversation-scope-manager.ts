import type { SiteAdapter } from './site-adapters/adapter-interface';
import { ConversationFiler } from './conversation-filing';
import { findLooseTokenAnchors } from './banner-anchor';
import { observedTokens, readTranscriptText, visibleTokens } from './transcript-scan';
import { isInEditableRegion } from '../ui/shared/editable-region';
import { attachDeAnonBanner, type AttachedBanner } from '../ui/banner/de-anon-banner';
import { EntityMap } from '../shared/entity-map';
import {
  buildConversationScope,
  emptyScope,
  type ConversationScope,
} from '../shared/conversation-scope';
import {
  loadConversationRecord,
  saveConversationTokens,
  saveSessionConversationPairs,
  moveConversationTokens,
  conversationRecordExists,
  ownedEntries,
  type ConversationRecord,
} from '../shared/storage';
import {
  emptyVaultData,
  loadIdentityVault,
  type IdentityVaultData,
} from '../shared/identity-vault';
import { CONVERSATION_URL_POLL_MS, RESPONSE_DEBOUNCE_MS } from '../shared/constants';
import type { Settings } from '../shared/message-types';

export interface ConversationScopeManagerDeps {
  adapter: SiteAdapter;
  /** Current settings; may be undefined before the first load completes. */
  getSettings: () => Settings | undefined;
}

function normalizeConversationUrl(href: string): string {
  return href.split('?')[0].split('#')[0];
}

/**
 * Owns the conversation ledger and everything derived from it: the entity
 * map this session composes into, the identity vault copy, what may be
 * resolved on the page (the scope), and the de-anonymization banners that
 * display it.
 */
export class ConversationScopeManager {
  /** Storage key for the conversation on screen.
   *
   * Not a constant: chat sites create the conversation on the first send and
   * rewrite the URL in place, and users switch conversations without a page
   * load. `watchConversationUrl` keeps it current. Nothing reads meaning into
   * how a URL is shaped — what a change meant is never asked.
   */
  private conversationUrl = normalizeConversationUrl(window.location.href);

  /**
   * The tab ledger: replacement tokens this page session emitted into a
   * composer.
   *
   * The in-memory map can hold entries restored from storage, and on the "new
   * chat" screen that key is shared with every other tab composing its own
   * first message. Only what this session used is ever filed or persisted —
   * see `ownedEntries`.
   */
  private readonly sessionPlaceholders = new Set<string>();

  /** What storage knows about the conversation on screen. */
  private conversationRecord: ConversationRecord = { tokens: [], originals: {} };

  /** Unaltered, vault-known tokens last seen on the page. */
  private observedOnPage: string[] = [];

  /**
   * What may be resolved on this page, rebuilt whenever any of its three
   * sources moves. Never captured by the surfaces that use it: they hold the
   * resolver and ask again, so a banner attached early is not wrong for the
   * life of the page.
   */
  private scope: ConversationScope = emptyScope();

  /**
   * Banners currently on the page, so their counts can follow the scope.
   * `loose` marks banners placed by the fallback, not on a matched turn.
   */
  private readonly attachedBanners: Array<{ banner: AttachedBanner; loose: boolean }> = [];

  /** Tokens already reported as present but unresolvable; reported once each. */
  private readonly unresolvableReported = new Set<string>();

  /** In-memory copy of the identity vault (see the getter/setter docs). */
  private identityVault: IdentityVaultData = emptyVaultData();

  private entityMap = new EntityMap();

  /**
   * Files this tab's tokens under whichever conversation they turn up in.
   *
   * The transcript is re-read here rather than reused from the last scan: the
   * filer runs after a paste and after a URL change as well as from the scan,
   * and a move is worth being sure about.
   */
  private readonly filer: ConversationFiler;

  constructor(private readonly deps: ConversationScopeManagerDeps) {
    this.filer = new ConversationFiler({
      ledger: () => this.sessionPlaceholders,
      observe: (tokens) =>
        visibleTokens(
          tokens,
          readTranscriptText(document.body, this.deps.adapter.getInputElement()),
        ),
      currentUrl: () => this.conversationUrl,
      move: (from, to, tokens) => moveConversationTokens(from, to, tokens),
      onMoved: (from, to, tokens) => {
        if (this.deps.getSettings()?.debug) {
          console.log(
            `[PG:content] ${tokens.length} token(s) seen at ${to}; moved there from ${from}`,
          );
        }
      },
    });
  }

  /**
   * The in-memory identity vault. Loaded once at init, kept up to date by
   * listening for chrome.storage changes (so an edit made in the options page
   * or another tab is visible here without a reload). The overlay's confirm
   * path writes new records back through `setIdentityVault`.
   */
  getIdentityVault(): IdentityVaultData {
    return this.identityVault;
  }

  setIdentityVault(next: IdentityVaultData): void {
    this.identityVault = next;
  }

  /** Adopt a vault that arrived from a chrome.storage change and re-derive. */
  adoptVaultFromStorage(next: IdentityVaultData): void {
    this.identityVault = next;
    this.rebuildScope();
  }

  getEntityMap(): EntityMap {
    return this.entityMap;
  }

  setEntityMap(next: EntityMap): void {
    this.entityMap = next;
  }

  getScopeSize(): number {
    return this.scope.size;
  }

  getVaultRecordCount(): number {
    return this.identityVault.records.length;
  }

  /** Resolve pasted/clipboard text against the conversation scope. */
  resolveClipboard(text: string): ReturnType<ConversationScope['resolve']> {
    return this.scope.resolve(text);
  }

  /**
   * Restore the identity vault (cross-session, cross-provider) before the
   * conversation record: the record's tokens resolve through it — then read
   * the record for the conversation on screen.
   */
  async initializeScope(): Promise<void> {
    const settings = this.deps.getSettings();
    if (settings?.identityVaultEnabled) {
      this.identityVault = await loadIdentityVault();
    }
    await this.loadConversationScope();
  }

  /**
   * Keep `conversationUrl` in step with same-document navigation.
   *
   * Content scripts run in an isolated world, so patching `history.pushState`
   * here would never observe the page's own calls. Polling the URL is the
   * dependable option; `popstate` is added so back/forward registers at once.
   */
  watchConversationUrl(): void {
    const check = (): void => {
      const next = normalizeConversationUrl(window.location.href);
      if (next === this.conversationUrl) return;
      this.conversationUrl = next;
      void this.adoptConversation(next).catch((err) =>
        console.warn('[PG:content] conversation adoption failed', err),
      );
    };

    window.addEventListener('popstate', check);
    window.setInterval(check, CONVERSATION_URL_POLL_MS);
  }

  /**
   * Pick up whatever is known about the conversation now on screen.
   *
   * Nothing here decides what the URL change meant. The one question asked is
   * whether a record already exists under the incoming URL, and it is asked for
   * a single purpose: a key that has been on screen as its own conversation
   * before is positive proof that this is a switch, and that is the only thing
   * that clears the tab ledger. Every other URL change leaves the ledger
   * standing, so a conversation the site has just named keeps the tokens
   * composed into it.
   */
  private async adoptConversation(next: string): Promise<void> {
    if (await conversationRecordExists(next)) {
      this.sessionPlaceholders.clear();
      this.filer.reset();
      if (this.deps.getSettings()?.debug) {
        console.log(`[PG:content] ${next} is a conversation on record; tab ledger cleared`);
      }
    }
    await this.loadConversationScope();
    this.scanPage();
  }

  /**
   * Read the record for the conversation on screen and rebuild the scope.
   *
   * A read that finishes after the page has moved on is discarded. It could
   * only misdirect what resolves — records hold tokens, not originals — but
   * nothing would come along to correct it.
   */
  private async loadConversationScope(): Promise<void> {
    const url = this.conversationUrl;
    const loaded = await loadConversationRecord(url);
    if (url !== this.conversationUrl) return;

    this.conversationRecord = loaded;
    const settings = this.deps.getSettings();
    if (!settings?.identityVaultEnabled) {
      // With cross-session memory off the record is the only copy of these
      // originals, and it also carries the numbering the anonymizer continues
      // from. With it on, the vault owns both.
      this.entityMap = new EntityMap({
        ...loaded.originals,
        ...ownedEntries(this.entityMap.toStored(), this.sessionPlaceholders),
      });
    }
    this.rebuildScope();
  }

  /** This page session's ledger as `token -> original` pairs. */
  private ledgerEntries(): Record<string, string> {
    return ownedEntries(this.entityMap.toStored(), this.sessionPlaceholders);
  }

  /**
   * Recompose what may be resolved, and let every surface that shows it catch
   * up. Cheap and pure, so it runs on every change rather than being kept in
   * step by hand.
   */
  rebuildScope(): void {
    const settings = this.deps.getSettings();
    this.scope = buildConversationScope({
      recordTokens: this.conversationRecord.tokens,
      recordOriginals: this.conversationRecord.originals,
      ledger: this.ledgerEntries(),
      observed: this.observedOnPage,
      vault: this.identityVault,
      vaultEnabled: settings?.identityVaultEnabled ?? false,
    });
    this.refreshBanners();
  }

  /**
   * Read the page and act on what is there: admit unaltered tokens the vault
   * knows, file this tab's tokens under the conversation they are rendered in,
   * and offer a banner wherever something resolves.
   *
   * Runs on debounced transcript mutation, on URL change and after a paste.
   * Every part of it is idempotent, so no single run has to be the right one.
   */
  private scanPage(): void {
    if (!document.body) return;
    // A profile that has never replaced anything has nothing to observe, file
    // or reveal, and this runs on every page mutation. Leave before the walk.
    if (
      this.sessionPlaceholders.size === 0 &&
      this.identityVault.records.length === 0 &&
      this.scope.size === 0
    ) {
      return;
    }

    const composer = this.deps.adapter.getInputElement();
    const transcript = readTranscriptText(document.body, composer);

    const seen = observedTokens(transcript);
    const admitted = seen.filter((token) => this.vaultKnows(token));
    if (!this.sameTokens(admitted, this.observedOnPage)) {
      this.observedOnPage = admitted;
      this.rebuildScope();
    }
    this.reportUnresolvableTokens(seen);

    void this.filer.run();

    this.attachLooseBanners(composer, transcript);
  }

  /** Whether the identity vault can supply an original for `token`. */
  private vaultKnows(token: string): boolean {
    if (!this.deps.getSettings()?.identityVaultEnabled) return false;
    return this.identityVault.records.some(
      (record) => record.placeholder === token || record.syntheticValue === token,
    );
  }

  private sameTokens(a: readonly string[], b: readonly string[]): boolean {
    if (a.length !== b.length) return false;
    const known = new Set(b);
    return a.every((token) => known.has(token));
  }

  /**
   * Note a token the user can see that this extension will not resolve.
   *
   * Deliberately a `console.debug` and nothing else. It is the one signal that
   * a conversation has drifted out of scope, and it belongs to whoever is
   * debugging that — telling the user about a token nothing can be done with
   * would be noise where the extension is already doing its best.
   */
  private reportUnresolvableTokens(seen: readonly string[]): void {
    for (const token of seen) {
      if (this.scope.has(token) || this.unresolvableReported.has(token)) continue;
      this.unresolvableReported.add(token);
      console.debug(`[PG:content] ${token} is on this page but no original is known for it.`);
    }
  }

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
  private attachLooseBanners(composer: HTMLElement | null, transcript: string): void {
    const turns = this.deps.adapter.getResponseElements();
    if (turns.length > 0) {
      this.detachLooseBanners();
      return;
    }

    // One check over the text already in hand, rather than a walk that asks the
    // same question of every node on the page and finds nothing.
    if (this.scope.size === 0 || !this.scope.mightResolve(transcript)) return;

    const anchors = findLooseTokenAnchors(
      document.body,
      turns,
      composer,
      (text) => this.scope.mightResolve(text) && this.scope.resolve(text).matches.length > 0,
      this.deps.adapter.getUserMessageElements?.() ?? [],
    );
    for (const anchor of anchors) {
      this.attachBanner(anchor, false);
    }
  }

  private detachLooseBanners(): void {
    for (let i = this.attachedBanners.length - 1; i >= 0; i--) {
      const { banner, loose } = this.attachedBanners[i];
      if (!loose) continue;
      banner.detach();
      this.attachedBanners.splice(i, 1);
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
   * and `detachLooseBanners` may remove them later.
   */
  attachBanner(element: HTMLElement, onMatchedTurn: boolean): boolean {
    if (isInEditableRegion(element, this.deps.adapter.getInputElement())) return false;

    const banner = attachDeAnonBanner(element, (text) => this.scope.resolve(text), {
      theme: this.deps.getSettings()?.theme,
      readFormControls: onMatchedTurn,
    });
    if (!banner) return false;
    this.attachedBanners.push({ banner, loose: !onMatchedTurn });
    return true;
  }

  /**
   * Bring every banner up to date with the current scope, and offer one to
   * replies that had nothing resolvable when they arrived.
   *
   * The second half matters as much as the first: a reply that streamed in
   * before its conversation's record finished loading was passed over, and
   * without this it would stay passed over until the next mutation.
   */
  private refreshBanners(): void {
    for (let i = this.attachedBanners.length - 1; i >= 0; i--) {
      const { banner } = this.attachedBanners[i];
      if (!banner.element.isConnected) {
        this.attachedBanners.splice(i, 1);
        continue;
      }
      banner.refresh();
    }

    if (this.scope.size === 0) return;
    for (const element of this.deps.adapter.getResponseElements()) {
      this.attachBanner(element, true);
    }
  }

  /**
   * Record what this session put into the page: every replacement token the
   * just-pasted text actually contains joins the tab ledger.
   */
  noteEmittedPlaceholders(anonymizedText: string): void {
    for (const [replacement] of this.entityMap.entries()) {
      if (anonymizedText.includes(replacement)) {
        this.sessionPlaceholders.add(replacement);
      }
    }
  }

  /**
   * Write this session's tokens under the conversation they were emitted in,
   * then let filing move them if the site renames it.
   *
   * With cross-session memory on, only the tokens are written: the identity
   * vault holds the originals, and a record filed against the wrong
   * conversation then costs precision rather than disclosure. With it off the
   * vault is holding nothing, so the pairs go to session storage — enough to
   * survive a reload and a conversation switch, and gone when the browser
   * closes, which is what the setting's name promises.
   */
  async recordEmittedTokens(): Promise<void> {
    const url = this.conversationUrl;
    const entries = this.ledgerEntries();
    const tokens = Object.keys(entries);
    if (tokens.length === 0) return;

    const settings = this.deps.getSettings();
    if (settings?.identityVaultEnabled) {
      await saveConversationTokens(url, tokens);
    } else {
      await saveSessionConversationPairs(url, entries);
    }
    this.filer.noteFiled(url, tokens);

    // The send that follows a paste is what renames the conversation, so this
    // is the moment filing most often has work to do.
    await this.filer.run();
  }

  /**
   * Follow a change to the cross-session memory setting.
   *
   * Turning it on brings originals back into reach for every token already
   * filed; turning it off takes them out of reach again. Either way what may be
   * resolved on this page changes, and the surfaces showing it have to be told.
   */
  async reloadVaultAndScope(): Promise<void> {
    const settings = this.deps.getSettings();
    this.identityVault = settings?.identityVaultEnabled
      ? await loadIdentityVault()
      : emptyVaultData();
    await this.loadConversationScope();
    this.scanPage();
  }

  /**
   * Watch the whole page rather than the adapter's reply elements.
   *
   * Filing and observation must keep working when the reply selectors rot, so
   * neither may be driven by them. `document.body` is coarse; the debounce and
   * the early exits in `scanPage` are what make it affordable.
   */
  watchTranscript(): void {
    let timer: number | null = null;
    const schedule = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        this.scanPage();
      }, RESPONSE_DEBOUNCE_MS);
    };

    new MutationObserver(schedule).observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    schedule();
  }
}
