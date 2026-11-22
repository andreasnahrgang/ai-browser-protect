<script lang="ts">
  import type { AppModels, SettingsModel } from '../view-models';
  import CategoryChipsCard from './CategoryChipsCard.svelte';
  import IdentityVaultCard from './IdentityVaultCard.svelte';
  import LegalCard from './LegalCard.svelte';
  import MaintenanceCard from './MaintenanceCard.svelte';
  import ProtectionStatusCard from './ProtectionStatusCard.svelte';

  type ProtectTabProps = Pick<AppModels, 'protection' | 'categories' | 'vault'> &
    Pick<SettingsModel, 'openPrivacyPolicy' | 'openTermsOfUse' | 'openImpressum'>;

  let {
    protection,
    categories,
    vault,
    openPrivacyPolicy,
    openTermsOfUse,
    openImpressum,
  }: ProtectTabProps = $props();
</script>

<div class="protect-stack">
  <ProtectionStatusCard
    enabled={protection.enabled}
    wasmStatus={protection.wasmStatus}
    nerStatus={protection.nerStatus}
    companySecrets={protection.companySecrets}
    cpuFallback={protection.cpuFallback}
    resourceSummary={protection.resourceSummary}
    composerMatch={protection.composerMatch}
    lastStatusError={protection.lastStatusError}
  />
  <CategoryChipsCard
    categories={categories.categories}
    enabledCount={categories.enabledCount}
    toggleCategory={categories.toggleCategory}
  />
  <IdentityVaultCard
    vaultEnabled={vault.vaultEnabled}
    replacementMode={vault.replacementMode}
    savedIdentityCount={vault.savedIdentityCount}
    setVaultEnabled={vault.setVaultEnabled}
    setDefaultReplacementMode={vault.setDefaultReplacementMode}
    openVaultOptions={vault.openVaultOptions}
  />
  <MaintenanceCard
    restoreDefaults={categories.restoreDefaults}
    clearConversationRecords={vault.clearConversationRecords}
  />
  <LegalCard {openPrivacyPolicy} {openTermsOfUse} {openImpressum} />
</div>

<style>
  .protect-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
