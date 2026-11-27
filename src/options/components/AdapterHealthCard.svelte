<script lang="ts">
	import { onMount } from 'svelte';
	import type { Writable } from 'svelte/store';
	import type { AdapterHealthReport } from '../../shared/adapter-health';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		reports,
		refresh,
	}: {
		reports: Writable<Record<string, AdapterHealthReport>>;
		refresh: () => Promise<void>;
	} = $props();

	onMount(() => {
		void refresh();
	});

	let rows = $derived(
		Object.values($reports).sort((a, b) => b.checkedAt - a.checkedAt),
	);

	function formatTime(ts: number): string {
		return new Date(ts).toLocaleString();
	}
</script>

<article class="card" id="adapter-health-section">
	<CardHeading title="Site adapter health" hint="Local selector canaries" />

	<div class="body">
		<p class="intro">
			Each supported chat page reports whether its adapter still finds a composer.
			Reports stay local; a missing composer means the page falls back to the
			generic/fail-closed path.
		</p>

		<div class="actions">
			<button type="button" class="action-btn" onclick={refresh}>Refresh</button>
		</div>

		{#if rows.length === 0}
			<p class="empty">No reports yet. Open a supported chat page once.</p>
		{:else}
			<div class="table-wrap">
				<table aria-label="Site adapter health">
					<thead>
						<tr>
							<th>Host</th>
							<th>Adapter</th>
							<th>Status</th>
							<th>Responses</th>
							<th>User messages</th>
							<th>Checked</th>
						</tr>
					</thead>
					<tbody>
						{#each rows as report (report.host)}
							<tr>
								<td><code>{report.host}</code></td>
								<td class="meta">{report.adapter}</td>
								<td class:bad={report.status !== 'ok'}>{report.status}</td>
								<td class="meta">{report.responseCount}</td>
								<td class="meta">{report.userMessageCount}</td>
								<td class="meta">{formatTime(report.checkedAt)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</div>
</article>

<style>
	.card { margin-bottom: 12px; overflow: hidden; border: var(--border-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
	.body { display: flex; flex-direction: column; gap: 12px; padding: 14px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 13px; line-height: 1.5; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.action-btn { padding: 6px 14px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-ink); font-size: 12px; cursor: pointer; }
	.empty { margin: 0; color: var(--color-subtle); font-size: 13px; font-style: italic; }
	.table-wrap { max-width: 100%; overflow-x: auto; }
	table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 12px; }
	thead th { padding: 0 8px 8px; text-align: left; border-bottom: 1px solid var(--color-border); color: var(--color-muted); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
	tbody tr { border-bottom: 1px solid var(--color-border); }
	tbody tr:last-child { border-bottom: none; }
	td { padding: 8px; vertical-align: top; }
	.meta { color: var(--color-muted); white-space: nowrap; }
	.bad { color: #991b1b; }
	code { font-family: var(--font-mono); font-size: 11px; }
</style>
