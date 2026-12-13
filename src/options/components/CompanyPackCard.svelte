<script lang="ts">
	import { onMount } from 'svelte';
	import type { Writable } from 'svelte/store';
	import type { CompanySecretsPackStatus } from '../../shared/company-secrets';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		packStatus,
		refresh,
	}: {
		packStatus: Writable<CompanySecretsPackStatus | null>;
		refresh: () => Promise<void>;
	} = $props();

	onMount(() => {
		void refresh();
	});

	let status = $derived($packStatus);

	let rollbackError = $state('');

	async function rollback(): Promise<void> {
		if (!confirm('Restore the last known good company rules?')) return;
		rollbackError = '';
		try {
			const response = await chrome.runtime.sendMessage({ type: 'ROLLBACK_COMPANY_RULES' });
			if (response?.type === 'ROLLBACK_COMPANY_RULES_RESULT' && !response.payload.success) {
				rollbackError = response.payload.error ?? 'Rollback failed.';
			}
		} catch (error) {
			rollbackError = error instanceof Error ? error.message : String(error);
		}
		await refresh();
	}

	let tone = $derived.by(() => {
		if (!status) return 'muted';
		return status.rejectionCode ? 'danger' : 'ok';
	});

	function formatTime(ts: number): string {
		return ts ? new Date(ts).toLocaleString() : '—';
	}

	function signatureLabel(state: CompanySecretsPackStatus['signatureState']): string {
		switch (state) {
			case 'verified': return 'Verified';
			case 'unknown': return 'Unknown key';
			case 'invalid': return 'Invalid signature';
			case 'revoked': return 'Revoked';
			case 'unsupported': return 'Unsupported schema';
			case 'malformed': return 'Malformed';
		}
	}
</script>

<article class="card" id="company-pack-section">
	<CardHeading title="Company rules pack" hint="Signed tenant artifact" />

	<div class="body">
		<p class="intro">
			The tenant's company rules arrive as a signed pack. The native host verifies
			the signature against the trusted key installed on this machine and checks
			the revocation list before any rule is applied. The pack file cannot declare
			its own trust.
		</p>

		<div class="actions">
			<button type="button" class="action-btn" onclick={refresh}>Refresh</button>
			<button type="button" class="action-btn" onclick={rollback}>Roll back</button>
		</div>

		{#if rollbackError}
			<p class="empty">{rollbackError}</p>
		{/if}

		{#if !status}
			<p class="empty">
				No signed pack is active. The extension runs the rules it was installed with,
				if any.
			</p>
		{:else}
			<div class="summary" data-tone={tone} role="status" aria-label="Company rules pack status">
				<strong>
					{#if status.rejectionCode}
						{#if status.versionUnsupported}
							This build is too old for the pack.
						{:else}
							The pack was not applied.
						{/if}
					{:else}
						{status.packId} {status.packVersion}
					{/if}
				</strong>
				{#if status.rejectionReason}
					<span>{status.rejectionReason}</span>
				{/if}
			</div>

			<dl class="facts">
				{#if status.rejectionCode}
					<dt>Failure code</dt>
					<dd class="mono">{status.rejectionCode}</dd>
				{:else}
					<dt>Publisher</dt>
					<dd>{status.publisher || '—'}</dd>
					{#if status.tenantId}
						<dt>Tenant</dt>
						<dd class="mono">{status.tenantId}</dd>
					{/if}
					<dt>Signature</dt>
					<dd>{signatureLabel(status.signatureState)}</dd>
					<dt>Rules</dt>
					<dd>{status.enabledCount} enabled of {status.ruleCount}</dd>
					{#if status.severityCounts}
						<dt>Severity</dt>
						<dd>
							{status.severityCounts.high} high ·
							{status.severityCounts.medium} medium ·
							{status.severityCounts.low} low
						</dd>
					{/if}
					{#if status.minExtensionVersion}
						<dt>Needs extension</dt>
						<dd class="mono">{status.minExtensionVersion}</dd>
					{/if}
				{/if}
				<dt>Reported</dt>
				<dd>{formatTime(status.receivedAt)}</dd>
			</dl>
		{/if}

		<p class="note">
			The status carries no rule pattern and no matched text — only the pack's name,
			its counts and how its signature was established.
		</p>
	</div>
</article>

<style>
	.body { display: flex; flex-direction: column; gap: 10px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.45; }
	.actions { display: flex; gap: 8px; }
	.empty { margin: 0; color: var(--color-muted); font-size: 12px; }
	.summary { display: flex; flex-direction: column; gap: 3px; padding: 10px 12px; border: 1px solid var(--color-border); border-radius: 10px; font-size: 12px; line-height: 1.35; }
	.summary strong { font-size: 13px; }
	.summary[data-tone='ok'] { border-color: rgb(34 197 94 / 45%); background: rgb(34 197 94 / 10%); color: #065f46; }
	.summary[data-tone='danger'] { border-color: rgb(239 68 68 / 55%); background: rgb(239 68 68 / 12%); color: #991b1b; }
	.summary[data-tone='muted'] { border-color: rgb(148 163 184 / 45%); background: rgb(148 163 184 / 10%); color: #334155; }
	.facts { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 0; font-size: 12px; }
	.facts dt { color: var(--color-muted); }
	.facts dd { margin: 0; }
	.mono { font-family: var(--font-mono); }
	.note { margin: 0; color: var(--color-muted); font-size: 11px; line-height: 1.4; }
</style>
