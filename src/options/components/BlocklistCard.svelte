<script lang="ts">
  import type { Readable } from 'svelte/store';
  import type { BlocklistEntry, Settings } from '../../shared/protocol/settings-types';
  import type { EntityType } from '../../shared/protocol/entity-types';

  import type { StatusRead } from '../../shared/protocol/status-read';
  import PatternListCard from './PatternListCard.svelte';

  let {
    settings,
    addEntry,
    removeEntry,
    updateCategory,
  }: {
    settings: Readable<Settings | null>;
    addEntry: (pattern: string, scope: EntityType) => Promise<StatusRead<void>>;
    removeEntry: (index: number) => Promise<StatusRead<void>>;
    updateCategory: (index: number, scope: EntityType) => Promise<StatusRead<void>>;
  } = $props();

  function entryScopeAsCategory(entry: BlocklistEntry): EntityType {
    return entry.scope === 'any' ? 'MISC' : entry.scope;
  }

  let entries = $derived(
    ($settings?.blocklist ?? []).map((entry) => ({
      pattern: entry.pattern,
      addedAt: entry.addedAt,
      source: entry.source,
      category: entryScopeAsCategory(entry),
    })),
  );
</script>

<PatternListCard
  id="blocklist-section"
  title="Blocklist"
  hint="Always flag these strings"
  placeholder="Pattern (e.g. Project Bluebird)"
  inputLabel="Blocklist pattern"
  tableLabel="Blocklist entries"
  categorized
  {entries}
  onAdd={(pattern, category) => addEntry(pattern, category)}
  onRemove={removeEntry}
  onRecategorize={(index, category) => updateCategory(index, category)}
/>
