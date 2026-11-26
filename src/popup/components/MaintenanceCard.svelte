<script lang="ts">
	let { restoreDefaults, clearMappings, restoreDefaultsDisabled = false }: { restoreDefaults: () => void; clearMappings: () => void; restoreDefaultsDisabled?: boolean } = $props();
</script>

<div class="maint-row">
	<button type="button" onclick={restoreDefaults} disabled={restoreDefaultsDisabled}>Restore defaults</button>
	<button type="button" onclick={clearMappings}>Clear mappings</button>
</div>

<style>
	.maint-row { display: flex; gap: 8px; }
	button { flex: 1; padding: 9px; border: 1px solid var(--color-border-strong); border-radius: 8px; background: white; color: #475569; font-size: 11px; font-weight: 500; cursor: pointer; }
</style>
