<script lang="ts">
  import { onMount } from 'svelte';
  import AppHeader from '../ui/shared/components/AppHeader.svelte';
  import LoadErrorAlert from '../ui/shared/components/LoadErrorAlert.svelte';
  import { createOptionsModel } from './options-model';
  import AllowlistCard from './components/AllowlistCard.svelte';
  import BlocklistCard from './components/BlocklistCard.svelte';
  import CancelDetectionCard from './components/CancelDetectionCard.svelte';
  import CodeBlocksCard from './components/CodeBlocksCard.svelte';
  import DebugSystemCheckCard from './components/DebugSystemCheckCard.svelte';
  import PublicSupportCard from './components/PublicSupportCard.svelte';
  import SensitivityCard from './components/SensitivityCard.svelte';
  import SystemCompatibilityCard from './components/SystemCompatibilityCard.svelte';
  import CompanySecretsCard from './components/CompanySecretsCard.svelte';
  import VaultCard from './components/VaultCard.svelte';

  const model = createOptionsModel();
  const { loadError, saveError } = model;
  let allowlistCard: AllowlistCard | undefined = $state();

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    const prefill = params.get('allowlist');
    if (prefill) {
      queueMicrotask(() => {
        allowlistCard?.prefill(prefill);
        document.getElementById('allowlist-section')?.scrollIntoView({ behavior: 'smooth' });
      });
    }
    const hash = window.location.hash.replace(/^#/, '');
    if (hash) {
      requestAnimationFrame(() => {
        document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  });
</script>

<div class="page">
  <header class="page-header">
    <AppHeader subtitle="Extension Settings" byline />
  </header>

  <main class="content">
    <LoadErrorAlert loadError={$loadError} saveError={$saveError} />
    <SystemCompatibilityCard
      settings={model.settings}
      status={model.systemCompatibility}
      warmupState={model.localAiWarmupState}
      error={model.compatibilityError}
      setLocalAiDetection={model.setLocalAiDetection}
      retryLocalAi={model.retryLocalAi}
      rerunSystemCheck={model.rerunSystemCheck}
      setNerModelChoice={model.setNerModelChoice}
      setLocalAiUnloadTimeoutMs={model.setLocalAiUnloadTimeoutMs}
      setKeepLocalAiLoadedWhileActive={model.setKeepLocalAiLoadedWhileActive}
      setAutoWarmLocalAiOnActiveSupportedPage={model.setAutoWarmLocalAiOnActiveSupportedPage}
    />

    <CompanySecretsCard
      status={model.companySecretsStatus}
      rules={model.companySecretsRules}
      error={model.companySecretsError}
      refresh={model.refreshCompanySecrets}
    />

    <SensitivityCard
      settings={model.settings}
      groupNames={model.groupNames}
      setSensitivityMode={model.setSensitivityMode}
      setGlobalSensitivity={model.setGlobalSensitivity}
      setGroupSensitivity={model.setGroupSensitivity}
    />

    <AllowlistCard
      bind:this={allowlistCard}
      settings={model.settings}
      addEntry={model.addAllowlistEntry}
      removeEntry={model.removeAllowlistEntry}
    />

    <BlocklistCard
      settings={model.settings}
      addEntry={model.addBlocklistEntry}
      removeEntry={model.removeBlocklistEntry}
      updateCategory={model.updateBlocklistCategory}
    />

    <VaultCard
      settings={model.settings}
      records={model.vaultRecords}
      setVaultEnabled={model.setVaultEnabled}
      setDefaultReplacementMode={model.setDefaultReplacementMode}
      updateVaultRecord={model.updateVaultRecord}
      removeVaultRecord={model.removeVaultRecord}
      exportVault={model.exportVault}
      importVault={model.importVault}
      clearUnpinned={model.clearUnpinned}
      confirm={model.confirmAction}
    />

    <CancelDetectionCard settings={model.settings} setValue={model.setCancelDetectionBehavior} />

    <CodeBlocksCard settings={model.settings} setValue={model.setSkipCodeBlocks} />

    <PublicSupportCard />

    <DebugSystemCheckCard
      settings={model.settings}
      status={model.systemCompatibility}
      setDebug={model.setDebug}
      applyScenario={model.applyDebugSystemCheckScenario}
      clearOverride={model.clearDebugSystemCheck}
    />
  </main>
</div>

<style>
  :global(html),
  :global(body) {
    margin: 0;
    min-height: 100vh;
    background: var(--color-surface);
    color: var(--color-ink);
    font-family: var(--font-sans);
  }

  /* Card shell shared by every options card component. */
  :global(.pg-card) {
    margin-bottom: 12px;
    overflow: hidden;
    border: var(--border-hairline);
    border-radius: var(--radius-lg);
    background: var(--color-card);
  }

  /* Entry tables shared by the allowlist and blocklist cards. */
  :global(.pg-list-table) {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  :global(.pg-list-table thead th) {
    padding: 0 8px 8px;
    text-align: left;
    border-bottom: 1px solid var(--color-border);
    color: var(--color-muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  :global(.pg-list-table thead th:last-child) {
    width: 36px;
  }
  :global(.pg-list-table tbody tr) {
    border-bottom: 1px solid var(--color-border);
  }
  :global(.pg-list-table tbody tr:last-child) {
    border-bottom: none;
  }

  /* Entry editor and cells shared by the allowlist, blocklist and vault cards. */
  :global(.pg-list-body) {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
  }
  :global(.pg-list-form) {
    display: flex;
    gap: 8px;
  }
  :global(.pg-list-input) {
    flex: 1;
    padding: 8px 12px;
    border: var(--border-hairline);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: 13px;
    outline: none;
    transition: border-color 120ms ease;
  }
  :global(.pg-list-input:focus) {
    border-color: var(--color-accent);
  }
  :global(.pg-list-input[aria-invalid='true']) {
    border-color: var(--color-danger);
  }
  :global(.pg-list-input::placeholder) {
    color: var(--color-subtle);
  }
  :global(.pg-list-add) {
    padding: 8px 16px;
    border: 0;
    border-radius: var(--radius-md);
    background: var(--color-accent);
    color: white;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
  }
  :global(.pg-list-add:hover) {
    background: var(--color-accent-hover);
  }
  :global(.pg-list-error) {
    margin: 0;
    color: var(--color-danger);
    font-size: 12px;
  }
  :global(.pg-list-empty) {
    margin: 0;
    color: var(--color-subtle);
    font-size: 13px;
    font-style: italic;
  }
  :global(.pg-list-cell-pattern) {
    padding: 9px 8px;
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: 12px;
  }
  :global(.pg-list-cell-meta) {
    padding: 9px 8px;
    color: var(--color-muted);
    font-size: 12px;
    white-space: nowrap;
  }
  :global(.pg-list-cell-action) {
    padding: 4px 4px 4px 8px;
    text-align: right;
  }
  :global(.pg-list-delete) {
    padding: 2px 6px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--color-subtle);
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    transition:
      color 120ms ease,
      background 120ms ease;
  }
  :global(.pg-list-delete:hover) {
    color: var(--color-danger);
    background: rgb(239 68 68 / 8%);
  }

  .page {
    max-width: 760px;
    margin: 0 auto;
    padding: 0 0 64px;
  }

  .page-header {
    margin: 0 -24px 24px;
    padding: 16px 24px;
    background: var(--color-header);
    color: white;
  }
  @media (min-width: 808px) {
    .page-header {
      margin-left: 0;
      margin-right: 0;
      padding-left: 20px;
      padding-right: 20px;
      border-radius: 0 0 var(--radius-lg) var(--radius-lg);
    }
  }

  .content {
    padding: 0 24px;
  }
</style>
