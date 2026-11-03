import type { SiteAdapter } from '../site-adapters/site-adapter';
import { ConversationFiler } from './conversation-filer';
import { ConversationBannerCoordinator } from './conversation-banner-coordinator';
import {
  normalizeConversationUrl,
  watchConversationUrl as pollConversationUrl,
  watchTranscript as observeTranscript,
} from './conversation-page-watcher';
import { observedTokens, readTranscriptText, visibleTokens } from './transcript-scan';
import { EntityMap } from '../../shared/detection/placeholder/entity-map';
import { serializeAfter } from '../../shared/persistence/mutation-chain';
import { createDebugLogger, createLogger, fireAndForget } from '../../shared/logging';
import {
  buildConversationScope,
  emptyScope,
  type ConversationScope,
} from '../../shared/detection/conversation-scope';
import {
  loadConversationRecord,
  saveConversationTokens,
  saveSessionConversationPairs,
  moveConversationTokens,
  conversationRecordExists,
  ownedEntries,
  type ConversationRecord,
} from '../../shared/persistence/conversation-records';
import {
  anonymize,
  anonymizeWithVault as anonymizeAgainstVault,
  type AnonymizeResult,
  type VaultAnonymizeResult,
} from '../../shared/detection/placeholder/anonymizer';
import {
  emptyVaultData,
  loadIdentityVault,
  parseIdentityVault,
  recordVaultUsage,
  type IdentityVaultData,
} from '../../shared/persistence/identity-vault';
import type { PiiSpan } from '../../shared/protocol/message-types';
import type { ReplacementMode, Settings } from '../../shared/protocol/settings-types';
import {
  adoptStorageChange,
  readGuarded,
  StorageReadGuard,
} from '../../shared/persistence/storage-read-guard';

const logger = createLogger('PG:content');

export interface ConversationSessionManagerDeps {
  adapter: SiteAdapter;
  /** Current settings; seeded with the defaults before the first load resolves. */
  getSettings: () => Settings;
}

/**
 * Owns everything this page session knows about the conversation on screen:
 * the filed token ledger, the entity map and identity vault an anonymisation
 * pass writes through, what may be resolved on the page (the scope), and the
 * banners that show it. Banner placement is delegated to
 * {@link ConversationBannerCoordinator} so DOM mutation stays out of the ledger.
 */
export class ConversationSessionManager {
  /** Storage key for the conversation on screen.
   *
   * Not a constant: chat sites create the conversation on the first send and
   * rewrite the URL in place, and users switch conversations without a page
   * load. `watchConversationUrl` keeps it current. Nothing reads meaning into
   * how a URL is shaped — what a change meant is never asked.
   */
  private conversationUrl = normalizeConversationUrl(window.location.href);

  /**
   * Replacement tokens this page session emitted into a composer.
   *
   * The in-memory map can hold entries restored from storage, and on the "new
   * chat" screen that key is shared with every other tab composing its own
   * first message. Only what this session used is ever filed or persisted —
   * see `ownedEntries`.
   */
  private readonly emittedReplacements = new Set<string>();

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

  /** Tokens already reported as present but unresolvable; reported once each. */
  private readonly unresolvableReported = new Set<string>();

  /** In-memory copy of the identity vault (see the getter/setter docs). */
  private identityVault: IdentityVaultData = emptyVaultData();

  // A vault change observed before the initial read resolves must win over
  // that read, which was started from an older snapshot.
  private readonly vaultReadGuard = new StorageReadGuard();

  /** Fire-and-forget persistence/adoption work queued by this manager. */
  private pending: Promise<void> = Promise.resolve();

  /**
   * Settles after the work queued so far finishes. The manager never delays a
   * paste or a URL change on storage, so callers that need the stored result
   * (tests, unload paths) await this instead of guessing at tick counts.
   */
  whenIdle(): Promise<void> {
    return this.pending;
  }

  private queue(work: Promise<unknown>): void {
    this.pending = serializeAfter(this.pending, () => work).tail;
  }

  private entityMap = new EntityMap();

  /**
   * Files this tab's tokens under whichever conversation they turn up in.
   *
   * The transcript is re-read here rather than reused from the last scan: the
   * filer runs after a paste and after a URL change as well as from the scan,
   * and a move is worth being sure about.
   */
  private readonly filer: ConversationFiler;

  /** Page-side banner lifecycle, kept separate from the ledger. */
  private readonly banners: ConversationBannerCoordinator;

  /** Verbose breadcrumbs, gated by the live `debug` setting on every call. */
  private readonly debugLog = createDebugLogger('PG:content', () => this.deps.getSettings().debug);

  constructor(private readonly deps: ConversationSessionManagerDeps) {
    this.banners = new ConversationBannerCoordinator({
      adapter: deps.adapter,
      getSettings: deps.getSettings,
      getScope: () => this.scope,
    });
    this.filer = new ConversationFiler({
      emittedReplacements: () => this.emittedReplacements,
      observe: (tokens) =>
        visibleTokens(
          tokens,
          readTranscriptText(document.body, this.deps.adapter.getInputElement()),
        ),
      currentUrl: () => this.conversationUrl,
      move: (from, to, tokens) => moveConversationTokens(from, to, tokens),
      onMoved: (from, to, tokens) => {
        this.debugLog.debug(`${tokens.length} token(s) seen at ${to}; moved there from ${from}`);
      },
    });
  }

  /**
   * Read-only copy of the in-memory vault, for previews and presence checks.
   *
   * Loaded once at init and kept up to date from chrome.storage changes (so an
   * edit made in the options page or another tab is visible here without a
   * reload). Callers get a deep copy — records included — because this manager
   * is the only owner of vault state: writes go through
   * {@link anonymizePasteWithVault}, which also persists what the pass touched.
   */
  getVaultSnapshot(): IdentityVaultData {
    return {
      ...this.identityVault,
      records: this.identityVault.records.map((record) => ({ ...record })),
      counters: { ...this.identityVault.counters },
    };
  }

  /**
   * Whether a synthetic value from this vault occurs inside `text`.
   *
   * The manager owns both the vault and its enabled gate, so callers holding
   * page text ask one question here instead of copying the whole vault and
   * re-implementing the policy. Substring rather than token equality: a
   * response can echo a synthetic value inside a sentence of its own.
   */
  hasKnownSynthetic(text: string): boolean {
    if (!this.deps.getSettings().identityVaultEnabled) return false;
    return this.identityVault.records.some(
      (record) => record.syntheticValue !== '' && text.includes(record.syntheticValue),
    );
  }

  /**
   * Run one vault-backed anonymisation pass against the live vault, adopt the
   * resulting entity map, and persist the records this pass referenced.
   *
   * Persistence is queued rather than awaited — the paste must not wait on
   * storage — but it lives here so a caller cannot mutate the vault and
   * forget to save it.
   */
  anonymizePasteWithVault(
    originalText: string,
    spans: PiiSpan[],
    defaultMode: ReplacementMode,
  ): VaultAnonymizeResult {
    const result = anonymizeAgainstVault(
      originalText,
      spans,
      this.identityVault,
      defaultMode,
      this.entityMap,
    );
    this.entityMap = result.entityMap;
    this.queue(
      recordVaultUsage(result.recordsTouched, result.vaultData.counters).catch((err) =>
        logger.error('vault save failed', err),
      ),
    );
    return result;
  }

  /** Adopt a vault that arrived from a chrome.storage change and re-derive. */
  adoptVaultFromStorage(change: chrome.storage.StorageChange): void {
    adoptStorageChange(change, this.vaultReadGuard, parseIdentityVault, (vault) => {
      this.identityVault = vault;
      this.rebuildAndSyncBanners();
    });
  }

  /**
   * Run one vault-off anonymisation pass against this session's entity map and
   * adopt what the pass produced.
   *
   * The twin of {@link anonymizePasteWithVault}: callers ask for a pass and get
   * its result, while adopting the map stays here. Nothing outside this class
   * can install an entity map the scope was not derived from.
   */
  anonymizePasteWithEntityMap(originalText: string, spans: PiiSpan[]): AnonymizeResult {
    const result = anonymize(originalText, spans, this.entityMap);
    this.entityMap = result.entityMap;
    return result;
  }

  getEntityMap(): EntityMap {
    return this.entityMap;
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
    if (this.deps.getSettings().identityVaultEnabled) {
      await this.adoptStoredVault();
    }
    await this.loadConversationScope();
  }

  /**
   * Read the stretch of vault storage that belongs to this session, unless a
   * storage event adopted something newer while the read was in flight.
   */
  private adoptStoredVault(): Promise<void> {
    return readGuarded(this.vaultReadGuard, loadIdentityVault, (vault) => {
      this.identityVault = vault;
    });
  }

  /** Keep `conversationUrl` in step with same-document navigation. */
  watchConversationUrl(): void {
    pollConversationUrl(
      () => this.conversationUrl,
      (next) => {
        this.conversationUrl = next;
        this.queue(
          this.adoptConversation(next).catch((err) =>
            logger.warn('conversation adoption failed', err),
          ),
        );
      },
    );
  }

  /**
   * Pick up whatever is known about the conversation now on screen.
   *
   * Nothing here decides what the URL change meant. The one question asked is
   * whether a record already exists under the incoming URL, and it is asked for
   * a single purpose: a key that has been on screen as its own conversation
   * before is positive proof that this is a switch, and that is the only thing
   * that clears the emitted replacements. Every other URL change leaves them
   * standing, so a conversation the site has just named keeps the tokens
   * composed into it.
   */
  private async adoptConversation(next: string): Promise<void> {
    if (await conversationRecordExists(next)) {
      this.emittedReplacements.clear();
      this.filer.reset();
      this.debugLog.debug(`${next} is a conversation on record; emitted replacements cleared`);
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
    if (!this.deps.getSettings().identityVaultEnabled) {
      // With cross-session memory off the record is the only copy of these
      // originals, and it also carries the numbering the anonymizer continues
      // from. With it on, the vault owns both.
      this.entityMap = new EntityMap({
        ...loaded.originals,
        ...ownedEntries(this.entityMap.toStored(), this.emittedReplacements),
      });
    }
    this.rebuildAndSyncBanners();
  }

  /** This page session's emitted replacements as `token -> original` pairs. */
  private emittedReplacementEntries(): Record<string, string> {
    return ownedEntries(this.entityMap.toStored(), this.emittedReplacements);
  }

  /**
   * Recompose the scope and bring the page's banners in line with it.
   *
   * The two steps are one invariant — a scope change the page does not show,
   * or a banner refresh against a scope that is not current, is a bug — so
   * mutation sites call this instead of stitching the pair together. The
   * scope rebuild itself stays pure and private: no production path has a
   * reason to compute the scope without showing it.
   */
  rebuildAndSyncBanners(): void {
    this.scope = buildConversationScope({
      recordTokens: this.conversationRecord.tokens,
      recordOriginals: this.conversationRecord.originals,
      ledger: this.emittedReplacementEntries(),
      observed: this.observedOnPage,
      vault: this.identityVault,
      vaultEnabled: this.deps.getSettings().identityVaultEnabled,
    });
    this.banners.sync();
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
      this.emittedReplacements.size === 0 &&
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
      this.rebuildAndSyncBanners();
    }
    this.reportUnresolvableTokens(seen);

    void fireAndForget(this.filer.run(), 'conversation filing', logger);

    this.banners.attachLoose(composer, transcript);
  }

  /** Whether the identity vault can supply an original for `token`. */
  private vaultKnows(token: string): boolean {
    if (!this.deps.getSettings().identityVaultEnabled) return false;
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
   * Note tokens the user can see that this extension will not resolve.
   *
   * Deliberately a debug-level log and nothing else. It is the one signal that
   * a conversation has drifted out of scope, and it belongs to whoever is
   * debugging that — telling the user about a token nothing can be done with
   * would be noise where the extension is already doing its best.
   *
   * Nothing derived from the page is logged. The token text is conversation
   * content, and even a count of it would let anyone reading the console
   * measure what the user has on screen — the fixed line carries the signal
   * without carrying the evidence.
   */
  private reportUnresolvableTokens(seen: readonly string[]): void {
    let newlyUnresolvable = 0;
    for (const token of seen) {
      if (this.scope.has(token) || this.unresolvableReported.has(token)) continue;
      this.unresolvableReported.add(token);
      newlyUnresolvable += 1;
    }
    if (newlyUnresolvable > 0) {
      this.debugLog.debug('Placeholders with no known original appeared on this page.');
    }
  }

  /**
   * Attach a banner on a page element and remember it so its count can follow
   * the scope. The banner coordinator owns placement and fallback semantics.
   */
  attachBanner(element: HTMLElement, onMatchedTurn: boolean): boolean {
    return this.banners.attach(element, onMatchedTurn);
  }

  /**
   * Record what this session put into the page: the replacement tokens the
   * anonymizer applied, one per span.
   *
   * The applied list is passed in rather than the rendered text: a
   * replacement can occur inside another (a synthetic name inside a synthetic
   * email), so searching the text would file tokens this pass never used.
   */
  noteEmittedReplacements(replacements: readonly string[]): void {
    for (const replacement of replacements) {
      this.emittedReplacements.add(replacement);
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
  async persistEmittedReplacements(): Promise<void> {
    const url = this.conversationUrl;
    const entries = this.emittedReplacementEntries();
    const tokens = Object.keys(entries);
    if (tokens.length === 0) return;

    if (this.deps.getSettings().identityVaultEnabled) {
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
    if (this.deps.getSettings().identityVaultEnabled) {
      await this.adoptStoredVault();
    } else {
      this.identityVault = emptyVaultData();
    }
    await this.loadConversationScope();
    this.scanPage();
  }

  /** Watch the page for transcript mutation and rescan after the debounce. */
  watchTranscript(): void {
    observeTranscript(() => this.scanPage());
  }
}
