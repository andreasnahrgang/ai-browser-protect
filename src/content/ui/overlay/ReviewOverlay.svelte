<script lang="ts">
  import type { EntityType } from '../../../shared/protocol/entity-types';
  import { LIMITS_DISCLAIMER } from '../../../shared/project-links';
  import { nerFailureNote } from '../../../shared/local-ai/status';
  import type { OverlayModel } from './overlay-model';
  import OverlayHeader from './components/OverlayHeader.svelte';
  import TextTabs from './components/TextTabs.svelte';
  import EntityList from './components/EntityList.svelte';
  import ConfidenceSlider from './components/ConfidenceSlider.svelte';
  import MarkOverlay from './components/MarkOverlay.svelte';
  import DismissMenu from './components/DismissMenu.svelte';

  let { model, shadowRoot }: { model: OverlayModel; shadowRoot: ShadowRoot } = $props();

  // Model is created once and passed in as a stable reference for the
  // overlay's lifetime, so destructuring its store fields is safe.
  // svelte-ignore state_referenced_locally
  const {
    totalCount,
    enabledCount,
    highlightedHtml,
    previewText,
    confidenceThreshold,
    selectedSnippet,
    dismissMenu,
    spanStates,
  } = model;

  function toggleSpanByIndex(index: number) {
    const current = $spanStates[index];
    if (!current) return;
    model.toggle(index, !current.enabled);
  }

  /**
   * Character offset of `range`'s start within `container`, counted over the
   * container's text nodes — the same characters `originalText` holds, since
   * `.pg-original-text` renders the original text with inline highlight
   * markup only.
   */
  function selectionStartWithin(container: Element, range: Range): number | null {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let offset = 0;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (node === range.startContainer) {
        return offset + range.startOffset;
      }
      offset += (node.textContent || '').length;
    }
    return null;
  }

  function readSelectionFromOriginal(): { text: string; start: number } | null {
    const sel =
      (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ??
      window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    const container =
      (range.commonAncestorContainer as Element | Text).nodeType === 1
        ? (range.commonAncestorContainer as Element)
        : range.commonAncestorContainer.parentElement;
    if (!container || !container.closest('.pg-original-text')) return null;
    // Trim only the ends, and shift the recorded start accordingly so the
    // model places the mark exactly on the trimmed text the user selected.
    const raw = sel.toString();
    const text = raw.trim();
    if (!text) return null;
    const leading = raw.length - raw.trimStart().length;
    const rawStart = selectionStartWithin(container, range);
    const start = rawStart === null ? null : rawStart + leading;
    return { text, start: start ?? -1 };
  }

  $effect(() => {
    function onSelectionChange() {
      const snippet = readSelectionFromOriginal();
      if (snippet) {
        model.setSelectedSnippet(snippet.text, snippet.start >= 0 ? snippet.start : undefined);
      } else {
        model.setSelectedSnippet(null);
      }
    }
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  });

  function onMarkAdd(text: string, type: EntityType) {
    void model.addManual(text, type);
  }
</script>

<div class="pg-overlay-backdrop">
  <div class="pg-overlay">
    <OverlayHeader
      totalCount={$totalCount}
      timingMs={model.timings?.totalMs}
      degradedNote={model.nerFailure ? nerFailureNote(model.nerFailure) : undefined}
      onClose={() => void model.cancel()}
    />

    <div class="pg-overlay-body">
      <TextTabs
        highlightedHtml={$highlightedHtml}
        previewText={$previewText}
        replacedCount={$enabledCount}
        onToggleSpan={toggleSpanByIndex}
      />

      <article class="pg-card">
        <div class="pg-card-head">
          <span class="pg-card-title">Entities</span>
          <span class="pg-card-badge">{$enabledCount} of {$totalCount}</span>
        </div>
        <div class="pg-card-body">
          <EntityList {model} />
        </div>
        <div class="pg-card-foot">
          <ConfidenceSlider value={$confidenceThreshold} onChange={(v) => model.setThreshold(v)} />
        </div>
      </article>

      {#if $selectedSnippet}
        <MarkOverlay
          snippet={$selectedSnippet}
          onCancel={() => model.setSelectedSnippet(null)}
          onAdd={onMarkAdd}
        />
      {/if}
    </div>

    <p class="pg-disclaimer">{LIMITS_DISCLAIMER}</p>

    <footer class="pg-footer">
      <div class="pg-footer-left">
        <button
          type="button"
          class="pg-btn-link"
          title="Esc"
          onclick={() => void model.pasteOriginal()}>Paste original</button
        >
      </div>
      <div class="pg-footer-right">
        <span class="pg-footer-summary">Replacing {$enabledCount} of {$totalCount} items</span>
        <button
          type="button"
          class="pg-btn pg-btn-primary"
          id="pg-confirm-btn"
          title="Enter"
          onclick={() => void model.confirm()}>Replace &amp; paste</button
        >
      </div>
    </footer>
  </div>

  {#if $dismissMenu}
    <DismissMenu
      menu={$dismissMenu}
      {shadowRoot}
      onChoose={(persist) => void model.confirmDismiss(persist)}
      onClose={() => model.closeDismissMenu()}
    />
  {/if}
</div>
