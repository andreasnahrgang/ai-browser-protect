<script lang="ts">
	import type { CategoriesModel, ProtectionModel, VaultModel } from '../popup-model.svelte';
	import CategoryChipsCard from './CategoryChipsCard.svelte';
	import IdentityVaultCard from './IdentityVaultCard.svelte';
	import LegalCard from './LegalCard.svelte';
	import MaintenanceCard from './MaintenanceCard.svelte';
	import ProtectionStatusCard from './ProtectionStatusCard.svelte';

	let {
		protection,
		categories,
		vault,
		openPrivacyPolicy,
		openTermsOfUse,
		openImpressum,
		openSupport,
		locked = []
	}: {
		protection: ProtectionModel;
		categories: CategoriesModel;
		vault: VaultModel;
		openPrivacyPolicy: () => void;
		openTermsOfUse: () => void;
		openImpressum: () => void;
		openSupport?: () => void;
		locked?: readonly string[];
	} = $props();
</script>

<div class="protect-stack">
	<ProtectionStatusCard
		enabled={protection.enabled}
		wasmStatus={protection.wasmStatus}
		nerStatus={protection.nerStatus}
		cpuFallback={protection.cpuFallback}
		resourceSummary={protection.resourceSummary}
		composerMatch={protection.composerMatch}
		packPill={protection.packPill}
	/>
	<CategoryChipsCard
		categories={categories.categories}
		enabledCount={categories.enabledCount}
		toggleCategory={categories.toggleCategory}
		{locked}
	/>
	<IdentityVaultCard
		memoryEnabled={vault.memoryEnabled}
		consistentReplacementMode={vault.consistentReplacementMode}
		mappingCount={vault.mappingCount}
		vaultLocked={vault.vaultLocked}
		setMemoryEnabled={vault.setMemoryEnabled}
		setReplacementMode={vault.setReplacementMode}
		openVaultOptions={vault.openVaultOptions}
		{locked}
	/>
	<MaintenanceCard
		restoreDefaults={categories.restoreDefaults}
		clearMappings={vault.clearMappings}
		restoreDefaultsDisabled={locked.includes('groupsEnabled')}
	/>
	<LegalCard {openPrivacyPolicy} {openTermsOfUse} {openImpressum} {openSupport} />
</div>

<style>
	.protect-stack {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
</style>
