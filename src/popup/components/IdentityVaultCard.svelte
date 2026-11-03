<script lang="ts">
  import type { VaultModel } from '../view-models';
  import CardHeading from '../../ui/shared/components/CardHeading.svelte';
  import Segmented from '../../ui/shared/components/Segmented.svelte';
  import Toggle from '../../ui/shared/components/Toggle.svelte';

  type IdentityVaultCardProps = Pick<
    VaultModel,
    | 'vaultEnabled'
    | 'replacementMode'
    | 'savedIdentityCount'
    | 'setVaultEnabled'
    | 'setDefaultReplacementMode'
    | 'openVaultOptions'
  >;

  let {
    vaultEnabled,
    replacementMode,
    savedIdentityCount,
    setVaultEnabled,
    setDefaultReplacementMode,
    openVaultOptions,
  }: IdentityVaultCardProps = $props();
</script>

<article class="pg-card">
  <CardHeading title="Identity vault" />
  <div class="row">
    <div class="row-label">Cross-session vault</div>
    <Toggle
      size="sm"
      checked={$vaultEnabled}
      label="Cross-session vault"
      onchange={(checked) => setVaultEnabled(checked)}
    />
  </div>
  <div class="divider"></div>
  <div class="row">
    <div class="row-label">New identities</div>
    <Segmented
      ariaLabel="Replacement mode for new identities"
      value={$replacementMode}
      options={[
        { value: 'placeholder', label: 'Placeholder' },
        { value: 'synthetic', label: 'Synthetic' },
      ]}
      onchange={(mode) => setDefaultReplacementMode(mode)}
    />
  </div>
  <div class="divider"></div>
  <button type="button" class="link-row" onclick={openVaultOptions}>
    <span class="row-label">Manage vault</span>
    <span class="right"
      ><span class="count">{$savedIdentityCount} saved</span><svg
        width="10"
        height="10"
        viewBox="0 0 10 10"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"><path d="M3.5 2 6.5 5 3.5 8" /></svg
      ></span
    >
  </button>
</article>

<style>
  .row,
  .link-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
  }
  .link-row {
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--color-ink);
    cursor: pointer;
  }
  .row-label {
    font-size: 13px;
    font-weight: 500;
  }
  .divider {
    height: 1px;
    background: var(--color-border);
  }
  .right {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .count {
    color: var(--color-muted);
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
  }
  svg {
    opacity: 0.6;
  }
</style>
