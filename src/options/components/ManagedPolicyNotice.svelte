<script lang="ts">
	import type { Writable } from 'svelte/store';
	import type { Settings } from '../../shared/message-types';
	import type { ManagedPolicyState } from '../../shared/managed-policy';

	let { policy }: { policy: Writable<ManagedPolicyState> } = $props();

	const LABELS: Partial<Record<keyof Settings, string>> = {
		enabled: 'Master protection',
		debug: 'Debug logging',
		minConfidence: 'Minimum confidence',
		sensitivityMode: 'Sensitivity mode',
		groupThresholds: 'Group thresholds',
		contextBoost: 'Context boost',
		contextWindow: 'Context window',
		curatedUrls: 'Monitored chat sites',
		allowlist: 'Allowlist',
		blocklist: 'Blocklist',
		nerProvider: 'Local AI detection',
		nerModel: 'NER model',
		nerWebGpuDtype: 'WebGPU precision',
		groupsEnabled: 'Detection groups',
		defaultReplacementMode: 'Replacement mode',
		identityVaultEnabled: 'Identity vault',
		theme: 'Theme',
		clipboardInterceptEnabled: 'Clipboard interception',
		skipCodeBlocks: 'Skip code blocks',
		failClosed: 'Fail-closed paste blocking',
		typingReview: 'Typing review',
		auditEnabled: 'Local audit log',
		auditRetentionDays: 'Audit retention (days)',
		auditMaxEntries: 'Audit maximum entries',
		vaultAutoLockMinutes: 'Vault auto-lock (minutes)',
		cancelDetectionBehavior: 'Paste scan cancellation',
		localAiUnloadTimeoutMs: 'Local AI idle timeout',
		keepLocalAiLoadedWhileActive: 'Keep Local AI loaded',
		autoWarmLocalAiOnActiveSupportedPage: 'Auto-warm Local AI',
		companySecrets: 'Company secrets',
		siem: 'SIEM forwarding',
	};
</script>

{#if $policy.active || $policy.errors.length > 0}
	<section class="managed" aria-live="polite" id="managed-policy-section">
		<div class="badge">Enterprise policy</div>
		<h2>Managed by your organization</h2>
		{#if $policy.active}
			<p>These settings are controlled by policy and cannot be changed here:</p>
			<ul>
				{#each $policy.locked as key}
					<li>{LABELS[key] ?? key}</li>
				{/each}
			</ul>
		{/if}
		{#if $policy.errors.length > 0}
			<p class="error">
				{$policy.errors.length}
				{#if $policy.errors.length === 1}policy value was{:else}policy values were{/if}
				rejected:
			</p>
			<ul class="error-list">
				{#each $policy.errors as error}
					<li>{error}</li>
				{/each}
			</ul>
		{/if}
	</section>
{/if}

<style>
	.managed {
		margin-bottom: 12px;
		padding: 14px;
		border: 1px solid #2563eb;
		border-radius: var(--radius-lg);
		background: color-mix(in srgb, #2563eb 10%, var(--color-card));
	}
	.badge {
		display: inline-block;
		margin-bottom: 6px;
		padding: 2px 7px;
		border-radius: 999px;
		background: #2563eb;
		color: white;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.5px;
		text-transform: uppercase;
	}
	h2 {
		margin: 0 0 6px;
		font-size: 14px;
		font-weight: 600;
	}
	p {
		margin: 0 0 6px;
		color: var(--color-muted);
		font-size: 12px;
		line-height: 1.5;
	}
	ul {
		margin: 0;
		padding-left: 18px;
		font-size: 12px;
		line-height: 1.6;
	}
	.error {
		margin-top: 10px;
		color: #b91c1c;
		font-weight: 600;
	}
	.error-list {
		color: #b91c1c;
	}
</style>
