<script lang="ts">
	import { onMount } from 'svelte';
	import DFKILogo from '../popup/components/DFKILogo.svelte';
	import PGLogo from '../popup/components/PGLogo.svelte';
	import { createOptionsModel } from './options-model.svelte';
	import { isEnterpriseBuild, PRODUCT_NAME } from '../shared/build-flags';
	import AllowlistCard from './components/AllowlistCard.svelte';
import AuditCard from './components/AuditCard.svelte';
	import SiemStatusCard from './components/SiemStatusCard.svelte';
	import RuleDiagnosticsCard from './components/RuleDiagnosticsCard.svelte';
	import RuleTestCard from './components/RuleTestCard.svelte';
	import BlocklistCard from './components/BlocklistCard.svelte';
	import CancelDetectionCard from './components/CancelDetectionCard.svelte';
	import EnforcementCard from './components/EnforcementCard.svelte';
	import TypingReviewCard from './components/TypingReviewCard.svelte';
	import CustomSitesCard from './components/CustomSitesCard.svelte';
	import AdapterHealthCard from './components/AdapterHealthCard.svelte';
	import CompanyPackCard from './components/CompanyPackCard.svelte';
	import CompanySecretsDevCard from './components/CompanySecretsDevCard.svelte';
	import CodeBlocksCard from './components/CodeBlocksCard.svelte';
	import DebugSystemCheckCard from './components/DebugSystemCheckCard.svelte';
	import ManagedPolicyNotice from './components/ManagedPolicyNotice.svelte';
	import PublicSupportCard from './components/PublicSupportCard.svelte';
	import SensitivityCard from './components/SensitivityCard.svelte';
	import SystemCompatibilityCard from './components/SystemCompatibilityCard.svelte';
	import VaultCard from './components/VaultCard.svelte';

	const model = createOptionsModel();
	const managed = model.managed;
	const enterprise = isEnterpriseBuild();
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
		<div class="brand-row">
			<div class="logo-box"><PGLogo size={24} /></div>
			<div class="brand-copy">
				<h1>
					{#if enterprise}{PRODUCT_NAME}{:else}Privacy Guardrail <span class="beta-badge" title="Public beta — features may change">BETA</span>{/if}
				</h1>
				<p>Extension Settings</p>
			</div>
			{#if !enterprise}
				<a
					class="dfki-mark"
					href="https://www.dfki.de"
					target="_blank"
					rel="noopener noreferrer"
					aria-label="by DFKI"
					title="by DFKI"
				>
					<span class="dfki-by">by</span>
					<DFKILogo height={32} />
				</a>
			{/if}
		</div>
	</header>

	<main class="content">
		<ManagedPolicyNotice policy={managed} />

		<SystemCompatibilityCard
			settings={model.settings}
			status={model.systemCompatibility}
			warmupState={model.localAiWarmupState}
			setLocalAiDetection={model.setLocalAiDetection}
			retryLocalAi={model.retryLocalAi}
			rerunSystemCheck={model.rerunSystemCheck}
			setNerModelChoice={model.setNerModelChoice}
			setLocalAiUnloadTimeoutMs={model.setLocalAiUnloadTimeoutMs}
			setKeepLocalAiLoadedWhileActive={model.setKeepLocalAiLoadedWhileActive}
			setAutoWarmLocalAiOnActiveSupportedPage={model.setAutoWarmLocalAiOnActiveSupportedPage}
			locked={$managed.locked}
		/>

		<SensitivityCard
			settings={model.settings}
			groupNames={model.groupNames}
			setSensitivityMode={model.setSensitivityMode}
			setGlobalThreshold={model.setGlobalThreshold}
			setGroupThreshold={model.setGroupThreshold}
			locked={$managed.locked}
		/>

		<AllowlistCard
			bind:this={allowlistCard}
			settings={model.settings}
			error={model.allowlistError}
			addEntry={model.addAllowlistEntry}
			removeEntry={model.removeAllowlistEntry}
			clearError={model.clearAllowlistError}
			locked={$managed.locked}
		/>

		<BlocklistCard
			settings={model.settings}
			error={model.blocklistError}
			addEntry={model.addBlocklistEntry}
			removeEntry={model.removeBlocklistEntry}
			updateCategory={model.updateBlocklistCategory}
			clearError={model.clearBlocklistError}
			locked={$managed.locked}
		/>

		<VaultCard
			settings={model.settings}
			records={model.vaultRecords}
			lockState={model.vaultLockState}
			osWrap={model.vaultOsWrap}
			osAvailable={model.vaultOsAvailable}
			setVaultEnabled={model.setVaultEnabled}
			setDefaultReplacementMode={model.setDefaultReplacementMode}
			setAutoLockMinutes={model.setVaultAutoLockMinutes}
			updateRecord={model.updateVaultRecord}
			deleteRecord={model.deleteVaultRecord}
			exportVault={model.exportVault}
			importVault={model.importVault}
			clearUnpinned={model.clearUnpinned}
			setVaultPassphrase={model.setVaultPassphrase}
			unlockVault={model.unlockVault}
			unlockVaultWithOs={model.unlockVaultWithOs}
			enableVaultOsUnlock={model.enableVaultOsUnlock}
			disableVaultOsUnlock={model.disableVaultOsUnlock}
			lockVault={model.lockVault}
			changeVaultPassphrase={model.changeVaultPassphrase}
			removeVaultEncryption={model.removeVaultEncryption}
			resetVault={model.resetVault}
			locked={$managed.locked}
		/>

		<AuditCard
			settings={model.settings}
			events={model.auditEvents}
			verification={model.auditVerification}
			busy={model.auditBusy}
			setEnabled={model.setAuditEnabled}
			setRetentionDays={model.setAuditRetentionDays}
			setMaxEntries={model.setAuditMaxEntries}
			refresh={model.refreshAudit}
			verify={model.verifyAudit}
			exportLog={model.exportAudit}
			clearLog={model.clearAudit}
			locked={$managed.locked}
		/>

		<SiemStatusCard
			status={model.siemStatus}
			error={model.siemError}
			validation={model.siemValidation}
			validationError={model.siemValidationError}
			refresh={model.refreshSiemStatus}
			validate={model.validateSiemConfig}
		/>

		<RuleDiagnosticsCard
			diagnostics={model.ruleDiagnostics}
			refresh={model.refreshRuleDiagnostics}
			clear={model.clearRuleDiagnostics}
		/>

		<RuleTestCard testRules={model.testRules} />

		<CustomSitesCard settings={model.settings} grant={model.grantCustomSite} />

		<AdapterHealthCard reports={model.adapterHealth} refresh={model.refreshAdapterHealth} />

		<CompanyPackCard packStatus={model.packStatus} refresh={model.refreshPackStatus} />

		{#if !enterprise}
			<CompanySecretsDevCard
				locked={$managed.locked}
				managedBaseline={$managed.policy.companySecrets?.baseline}
			/>
		{/if}

		<EnforcementCard
			settings={model.settings}
			setMode={model.setEnforcementMode}
			locked={$managed.locked}
		/>

		<TypingReviewCard
			settings={model.settings}
			setMode={model.setTypingReview}
			locked={$managed.locked}
		/>

		<CancelDetectionCard
			settings={model.settings}
			setValue={model.setCancelDetectionBehavior}
			locked={$managed.locked}
		/>

		<CodeBlocksCard settings={model.settings} setValue={model.setSkipCodeBlocks} locked={$managed.locked} />

		<PublicSupportCard />

		<DebugSystemCheckCard
			settings={model.settings}
			status={model.systemCompatibility}
			setDebug={model.setDebug}
			applyScenario={model.applyDebugSystemCheckScenario}
			clearOverride={model.clearDebugSystemCheck}
			locked={$managed.locked}
		/>
	</main>
</div>

<style>
	:global(html), :global(body) {
		margin: 0;
		min-height: 100vh;
		background: var(--color-surface);
		color: var(--color-ink);
		font-family: var(--font-sans);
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

	.brand-row {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.logo-box {
		width: 36px;
		height: 36px;
		display: grid;
		place-items: center;
		border-radius: 8px;
		flex-shrink: 0;
	}
	.brand-copy { flex: 1; min-width: 0; }
	.brand-copy h1 {
		margin: 0;
		font-size: 20px;
		font-weight: 300;
		letter-spacing: -0.1px;
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.beta-badge {
		display: inline-block;
		padding: 2px 7px;
		border-radius: 999px;
		background: var(--color-glow, #f59e0b);
		color: #fff;
		text-shadow: 0 0 1px #000;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.6px;
		line-height: 1.4;
		text-transform: uppercase;
		vertical-align: middle;
	}
	.brand-copy p {
		margin: 2px 0 0;
		color: rgb(255 255 255 / 65%);
		font-size: 12px;
	}
	.dfki-mark {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: rgb(255 255 255 / 80%);
		text-decoration: none;
		flex-shrink: 0;
	}
	.dfki-mark:hover, .dfki-mark:focus-visible { color: white; outline: none; }
	.dfki-by {
		font-size: 10px;
		font-weight: 400;
		letter-spacing: 0.3px;
		color: rgb(255 255 255 / 60%);
		text-transform: lowercase;
	}

	.content { padding: 0 24px; }
</style>
