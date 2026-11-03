<script lang="ts">
  // Same alert on both surfaces; one copy keeps the wording and styling from
  // drifting while each App decides where it sits in its own layout.
  let { loadError, saveError }: { loadError: string | null; saveError: string | null } = $props();
</script>

{#if loadError}
  <p class="load-error" role="alert">Could not load settings: {loadError}</p>
{/if}
{#if saveError}
  <p class="load-error" role="alert">Could not save settings: {saveError}</p>
{/if}

<style>
  .load-error {
    margin: 0 0 10px;
    padding: 8px 10px;
    border: 1px solid var(--color-danger);
    border-radius: var(--radius-md);
    background: rgb(239 68 68 / 8%);
    color: var(--color-danger);
    font-size: 12px;
  }
</style>
