<script lang="ts">
  import { ENTITY_TYPES, isEntityType, type EntityType } from '../../shared/protocol/entity-types';
  import CardHeading from '../../ui/shared/components/CardHeading.svelte';
  import { formatShortDate } from '../format-date';
  import type { StatusRead } from '../../shared/protocol/status-read';

  interface PatternListEntry {
    pattern: string;
    addedAt: number;
    source: string;
    /** Set for lists that classify their entries (the blocklist). */
    category?: EntityType;
  }

  let {
    id,
    title,
    hint,
    placeholder,
    inputLabel,
    tableLabel,
    entries,
    categorized = false,
    onAdd,
    onRemove,
    onRecategorize,
  }: {
    id: string;
    title: string;
    hint: string;
    placeholder: string;
    inputLabel: string;
    tableLabel: string;
    entries: readonly PatternListEntry[];
    /** Adds the category picker to the form and a category column to the rows. */
    categorized?: boolean;
    onAdd: (pattern: string, category: EntityType) => Promise<StatusRead<void>>;
    onRemove: (index: number) => Promise<StatusRead<void>>;
    onRecategorize?: (index: number, category: EntityType) => Promise<StatusRead<void>>;
  } = $props();

  let inputValue = $state('');
  let category = $state<EntityType>('MISC');
  let inputEl: HTMLInputElement | null = $state(null);
  let error = $state<string | null>(null);

  export function prefill(value: string): void {
    inputValue = value;
    inputEl?.focus();
  }

  function report(result: StatusRead<void>): void {
    error = result.ok ? null : result.error;
  }

  async function handleSubmit(event: Event) {
    event.preventDefault();
    const result = await onAdd(inputValue, category);
    if (!result.ok) {
      error = result.error;
      return;
    }
    inputValue = '';
    category = 'MISC';
    error = null;
  }

  async function handleRemove(index: number) {
    report(await onRemove(index));
  }

  async function handleCategoryChange(index: number, next: EntityType) {
    if (!onRecategorize) return;
    report(await onRecategorize(index, next));
  }
</script>

<article class="pg-card" {id}>
  <CardHeading {title} {hint} />

  <div class="pg-list-body">
    <form class="pg-list-form" autocomplete="off" onsubmit={handleSubmit}>
      <input
        type="text"
        class="pg-list-input"
        {placeholder}
        aria-label={inputLabel}
        aria-invalid={error !== null}
        bind:value={inputValue}
        bind:this={inputEl}
        oninput={() => (error = null)}
      />
      {#if categorized}
        <select class="select" aria-label="Category" bind:value={category}>
          {#each ENTITY_TYPES as et (et)}
            <option value={et}>{et === 'MISC' ? 'MISC (default)' : et}</option>
          {/each}
        </select>
      {/if}
      <button type="submit" class="pg-list-add">Add</button>
    </form>

    {#if error}
      <p class="pg-list-error" role="alert">{error}</p>
    {/if}

    {#if entries.length === 0}
      <p class="pg-list-empty">No entries yet.</p>
    {:else}
      <table class="pg-list-table" aria-label={tableLabel}>
        <thead>
          <tr>
            <th>Pattern</th>
            {#if categorized}<th>Category</th>{/if}
            <th>Added</th>
            <th>Source</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each entries as entry, i (i + ':' + entry.pattern)}
            <tr>
              <td class="pg-list-cell-pattern">{entry.pattern}</td>
              {#if categorized}
                <td class="cell-category">
                  <select
                    aria-label={`Category for ${entry.pattern}`}
                    value={entry.category ?? 'MISC'}
                    onchange={(event) => {
                      const next = event.currentTarget.value;
                      if (isEntityType(next)) handleCategoryChange(i, next);
                    }}
                  >
                    {#each ENTITY_TYPES as et (et)}
                      <option value={et}>{et}</option>
                    {/each}
                  </select>
                </td>
              {/if}
              <td class="pg-list-cell-meta">{formatShortDate(entry.addedAt)}</td>
              <td class="pg-list-cell-meta">{entry.source}</td>
              <td class="pg-list-cell-action">
                <button
                  type="button"
                  class="pg-list-delete"
                  aria-label={`Remove ${entry.pattern}`}
                  onclick={() => handleRemove(i)}>×</button
                >
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
</article>

<style>
  .select {
    padding: 8px 10px;
    border: var(--border-hairline);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: 13px;
    cursor: pointer;
    white-space: nowrap;
  }
  .cell-category select {
    padding: 4px 8px;
    border: var(--border-hairline);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: 12px;
    cursor: pointer;
  }
</style>
