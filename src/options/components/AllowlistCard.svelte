<script lang="ts">
  import type { Readable } from 'svelte/store';
  import type { Settings } from '../../shared/protocol/settings-types';

  import type { StatusRead } from '../../shared/protocol/status-read';
  import PatternListCard from './PatternListCard.svelte';

  let {
    settings,
    addEntry,
    removeEntry,
  }: {
    settings: Readable<Settings | null>;
    addEntry: (pattern: string) => Promise<StatusRead<void>>;
    removeEntry: (index: number) => Promise<StatusRead<void>>;
  } = $props();

  let card: PatternListCard | undefined = $state();

  export function prefill(value: string): void {
    card?.prefill(value);
  }
</script>

<PatternListCard
  bind:this={card}
  id="allowlist-section"
  title="Allowlist"
  hint="Never flag these strings"
  placeholder="Pattern (e.g. Smith, acme-*)"
  inputLabel="Allowlist pattern"
  tableLabel="Allowlist entries"
  entries={$settings?.allowlist ?? []}
  onAdd={(pattern) => addEntry(pattern)}
  onRemove={removeEntry}
/>
