<script lang="ts">
	import { onMount } from 'svelte';
	import type { Writable } from 'svelte/store';
	import type { RuleDiagnosticsSnapshot } from '../../shared/rule-diagnostics';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		diagnostics,
		refresh,
		clear,
	}: {
		diagnostics: Writable<RuleDiagnosticsSnapshot | null>;
		refresh: () => Promise<void>;
		clear: () => Promise<void>;
	} = $props();

	onMount(() => {
		void refresh();
	});

	function formatTime(ts: number | null): string {
		return ts ? new Date(ts).toLocaleString() : '—';
	}

	function shortId(id: string): string {
		return id.length > 12 ? `${id.slice(0, 8)}…` : id;
	}
</script>

<article class="card" id="rules-section">
	<CardHeading title="Company rules" hint="Local, content-free diagnostics" />

	<div class="body">
		<p class="intro">
			Rule IDs, entity types, hit counts, and the last sync result. No patterns,
			replacement templates, matched text, prompts, or user identifiers are stored here.
		</p>

		<div class="actions">
			<button type="button" class="action-btn" onclick={refresh}>Refresh</button>
			<button type="button" class="action-btn" onclick={clear}>Reset counters</button>
		</div>

		{#if !$diagnostics}
			<p class="empty">No rule diagnostics loaded yet.</p>
		{:else}
			<div class="summary">
				<span>Rules: <strong>{$diagnostics.rulesTotal}</strong></span>
				<span>Enabled: <strong>{$diagnostics.rulesEnabled}</strong></span>
				<span>Skipped: <strong>{$diagnostics.rulesSkipped}</strong></span>
				<span>Hits: <strong>{$diagnostics.hitTotal}</strong></span>
				<span>Errors: <strong>{$diagnostics.errorCount}</strong></span>
				<span>Source: <strong>{$diagnostics.lastSyncSource}</strong></span>
			</div>
			<p class="meta">
				Last sync: {formatTime($diagnostics.lastSyncAt)}
				· Success: {$diagnostics.lastSyncSuccess === null
					? '—'
					: $diagnostics.lastSyncSuccess ? 'yes' : 'no'}
				· Last successful: {formatTime($diagnostics.lastSuccessfulSyncAt)}
			</p>

			{#if $diagnostics.rules.length === 0}
				<p class="empty">No cached company rules. The cache fills after a successful sync.</p>
			{:else}
				<div class="table-wrap">
					<table aria-label="Company rule diagnostics">
						<thead>
							<tr>
								<th>Rule</th>
								<th>Type</th>
								<th>Enabled</th>
								<th>Hits</th>
								<th>Version</th>
								<th>Last synced</th>
							</tr>
						</thead>
						<tbody>
							{#each $diagnostics.rules.slice(0, 100) as rule (rule.id)}
								<tr>
									<td><code title={rule.id}>{shortId(rule.id)}</code></td>
									<td class="meta">{rule.customEntityType ?? rule.entityType}</td>
									<td class="meta">{rule.enabled ? 'yes' : 'no'}</td>
									<td>{rule.hits.toLocaleString()}</td>
									<td class="meta">{rule.version}</td>
									<td class="meta">{formatTime(rule.lastSynced)}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				{#if $diagnostics.rules.length > 100}
					<p class="empty">Showing the first 100 of {$diagnostics.rules.length} rules.</p>
				{/if}
			{/if}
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
	.summary { display: flex; flex-wrap: wrap; gap: 12px; padding: 10px 12px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); font-size: 12px; color: var(--color-muted); }
	.summary strong { color: var(--color-ink); }
	.meta { margin: 0; color: var(--color-muted); font-size: 12px; }
	.empty { margin: 0; color: var(--color-subtle); font-size: 13px; font-style: italic; }
	.table-wrap { max-width: 100%; overflow-x: auto; }
	table { width: 100%; min-width: 620px; border-collapse: collapse; font-size: 12px; }
	thead th { padding: 0 8px 8px; text-align: left; border-bottom: 1px solid var(--color-border); color: var(--color-muted); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
	tbody tr { border-bottom: 1px solid var(--color-border); }
	tbody tr:last-child { border-bottom: none; }
	td { padding: 8px; vertical-align: top; }
	code { font-family: var(--font-mono); font-size: 11px; }
</style>
