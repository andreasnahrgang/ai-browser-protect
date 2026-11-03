<script lang="ts">
  import type { CategoriesModel, VaultModel } from '../view-models';

  type MaintenanceCardProps = Pick<CategoriesModel, 'restoreDefaults'> &
    Pick<VaultModel, 'clearConversationRecords'>;

  let { restoreDefaults, clearConversationRecords }: MaintenanceCardProps = $props();
</script>

<div class="maint-row">
  <button type="button" onclick={() => void restoreDefaults()}>Restore defaults</button>
  <button type="button" onclick={() => void clearConversationRecords()}>Clear mappings</button>
</div>

<style>
  .maint-row {
    display: flex;
    gap: 8px;
  }
  button {
    flex: 1;
    padding: 9px;
    border: 1px solid var(--color-border-strong);
    border-radius: 8px;
    background: white;
    color: var(--color-muted-strong);
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
  }
</style>
