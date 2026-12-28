<script lang="ts">
	import { onMount } from 'svelte';
	import type { Writable } from 'svelte/store';
	import type { SiemConfigValidation, SiemStatus } from '../../shared/message-types';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		status,
		error,
		validation,
		validationError,
		refresh,
		validate,
	}: {
		status: Writable<SiemStatus | null>;
		error: Writable<string | null>;
		validation: Writable<SiemConfigValidation | null>;
		validationError: Writable<string | null>;
		refresh: () => Promise<void>;
		validate: () => Promise<void>;
	} = $props();

	onMount(() => {
		void refresh();
	});

	let current = $derived($status);
	let check = $derived($validation);

	function formatTime(value?: string): string {
		if (!value) return '—';
		const date = new Date(value);
		return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
	}
</script>

<article class="card" id="siem-section">
	<CardHeading title="SIEM forwarding" hint="Read-only host status" />

	<div class="body">
		<p class="intro">
			Metadata-only audit forwarding runs in the native messaging host. Configuration
			(opt-in, auth mode, endpoint, certificate) comes from managed policy and the host
			installer; this page only reads the host status and never shows tokens, paths or
			key material.
		</p>

		<div class="actions">
			<button type="button" class="action-btn" onclick={refresh}>Refresh status</button>
			<button type="button" class="action-btn" onclick={validate}>Validate host config</button>
		</div>

		{#if $error}
			<p class="error" role="status">SIEM status unavailable: {$error}</p>
		{/if}

		{#if $validationError}
			<p class="error" role="status">SIEM validation unavailable: {$validationError}</p>
		{/if}
		{#if check}
			<p class="summary" role="status">
				<strong>{check.valid ? 'Host config valid' : 'Host config invalid'}</strong>
			</p>
			{#if check.errors?.length || check.warnings?.length}
				<dl class="facts">
					{#if check.errors?.length}
						<dt>Errors</dt>
						<dd class="mono">{check.errors.join(', ')}</dd>
					{/if}
					{#if check.warnings?.length}
						<dt>Warnings</dt>
						<dd class="mono">{check.warnings.join(', ')}</dd>
					{/if}
				</dl>
			{/if}
		{:else if !$validationError}
			<p class="empty">No host config validation loaded yet.</p>
		{/if}

		{#if current}
			<dl class="facts">
				<dt>Forwarding</dt>
				<dd>{current.enabled ? 'Enabled' : 'Off'}</dd>
				<dt>Auth mode</dt>
				<dd>{current.authMode}</dd>
				<dt>Endpoint host</dt>
				<dd class="mono">{current.endpointHost || '—'}</dd>
				<dt>Client certificate</dt>
				<dd>
					{#if current.certPresent}
						{current.certSubject || 'present'} · expires {formatTime(current.certNotAfter)}
						({current.certDaysLeft} days left)
					{:else}
						not present
					{/if}
				</dd>
				{#if current.rotationWarning}
					<dt>Rotation</dt>
					<dd class="warn">Certificate expires within 30 days</dd>
				{/if}
				<dt>Spool</dt>
				<dd>{current.spoolEntries} event(s) waiting · {current.spoolDropped} dropped</dd>
				<dt>Last error</dt>
				<dd class="mono">{current.lastErrorKind || '—'}</dd>
				<dt>Next retry</dt>
				<dd>{formatTime(current.nextRetry)}</dd>
			</dl>
		{:else if !$error}
			<p class="empty">No SIEM status loaded yet.</p>
		{/if}
	</div>
</article>

<style>
	.card { margin-bottom: 12px; overflow: hidden; border: var(--border-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
	.body { display: flex; flex-direction: column; gap: 12px; padding: 14px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 13px; line-height: 1.5; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.action-btn { padding: 6px 14px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-ink); font-size: 12px; cursor: pointer; }
	.action-btn:hover { background: var(--color-accent-soft); border-color: var(--color-accent); }
	.facts { display: grid; grid-template-columns: max-content 1fr; gap: 6px 12px; margin: 0; font-size: 12px; }
	dt { color: var(--color-muted); }
	dd { margin: 0; }
	.mono { font-family: var(--font-mono); font-size: 11px; }
	.warn { color: #92400e; font-weight: 600; }
	.summary { margin: 0; font-size: 12px; }
	.summary strong { font-weight: 600; }
	.error { margin: 0; color: #991b1b; font-size: 12px; }
	.empty { margin: 0; color: var(--color-subtle); font-size: 13px; font-style: italic; }
</style>
