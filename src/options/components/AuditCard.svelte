<script lang="ts">
	import type { Writable } from 'svelte/store';
	import type { Settings } from '../../shared/message-types';
	import type { AuditEvent, AuditVerificationResult } from '../../shared/audit/types';
	import CardHeading from '../../popup/components/CardHeading.svelte';
	import Toggle from '../../popup/components/Toggle.svelte';

	let {
		settings,
		events,
		verification,
		busy,
		setEnabled,
		setRetentionDays,
		setMaxEntries,
		refresh,
		verify,
		exportLog,
		clearLog,
		locked = [],
	}: {
		settings: Writable<Settings | null>;
		events: Writable<AuditEvent[]>;
		verification: Writable<AuditVerificationResult | null>;
		busy: Writable<boolean>;
		setEnabled: (enabled: boolean) => Promise<void>;
		setRetentionDays: (days: number) => Promise<void>;
		setMaxEntries: (entries: number) => Promise<void>;
		refresh: () => Promise<void>;
		verify: () => Promise<void>;
		exportLog: () => Promise<void>;
		clearLog: () => Promise<void>;
		locked?: readonly string[];
	} = $props();

	let enabled = $derived($settings?.auditEnabled ?? true);
	let retentionDays = $derived($settings?.auditRetentionDays ?? 90);
	let maxEntries = $derived($settings?.auditMaxEntries ?? 10_000);
	let verifyTone = $derived(
		$verification === null ? 'idle' : $verification.ok ? 'ok' : 'bad',
	);

	const retentionChoices = [0, 30, 90, 180, 365];
	const maxEntryChoices = [1_000, 5_000, 10_000, 50_000];

	function formatTime(ts: number): string {
		return new Date(ts).toLocaleString();
	}

	function confirmClear(): void {
		if (!confirm('Delete the local audit log and its HMAC key? This cannot be undone.')) return;
		void clearLog();
	}

	function summarize(event: AuditEvent): string {
		const parts: string[] = [];
		if (event.spanCount !== undefined) parts.push(`${event.spanCount} span(s)`);
		if (event.recordCount !== undefined) parts.push(`${event.recordCount} record(s)`);
		if (event.categories) {
			parts.push(
				Object.entries(event.categories)
					.map(([key, count]) => `${key}:${count}`)
					.join(' '),
			);
		}
		if (event.ruleIds?.length) parts.push(`${event.ruleIds.length} rule(s)`);
		if (event.policyKeys?.length) parts.push(event.policyKeys.join(', '));
		if (event.reasonCode) parts.push(`reason:${event.reasonCode}`);
		if (event.errorCode) parts.push(`error:${event.errorCode}`);
		return parts.join(' · ') || '—';
	}
</script>

<article class="card" id="audit-section">
	<CardHeading title="Audit log" hint="Local, content-free metadata" />

	<div class="body">
		<p class="intro">
			The audit log records event metadata only: event type, counts, rule IDs, setting
			names, and pseudonymous actor/device identifiers. It never stores prompt text,
			response text, original values, or rule patterns. The log is hash-chained and
			checked against an HMAC checkpoint.
		</p>

		<div class="controls">
			<div class="row">
				<span class="row-label">Keep local audit log</span>
				<Toggle
					size="sm"
					checked={enabled}
					label="Keep local audit log"
					disabled={locked.includes('auditEnabled')}
					onchange={(checked) => setEnabled(checked)}
				/>
			</div>
			<div class="row">
				<span class="row-label">Retention</span>
				<select
					value={String(retentionDays)}
					disabled={locked.includes('auditRetentionDays')}
					onchange={(event) => setRetentionDays(Number(event.currentTarget.value))}
				>
					{#each retentionChoices as days}
						<option value={String(days)}>{days === 0 ? 'No age limit' : `${days} days`}</option>
					{/each}
				</select>
			</div>
			<div class="row">
				<span class="row-label">Maximum entries</span>
				<select
					value={String(maxEntries)}
					disabled={locked.includes('auditMaxEntries')}
					onchange={(event) => setMaxEntries(Number(event.currentTarget.value))}
				>
					{#each maxEntryChoices as entries}
						<option value={String(entries)}>{entries.toLocaleString()}</option>
					{/each}
				</select>
			</div>
		</div>

		<div class="actions">
			<button type="button" class="action-btn" onclick={refresh} disabled={$busy}>Refresh</button>
			<button type="button" class="action-btn" onclick={verify} disabled={$busy}>Verify chain</button>
			<button type="button" class="action-btn" onclick={exportLog} disabled={$busy}>Export JSON</button>
			<button type="button" class="action-btn danger" onclick={confirmClear} disabled={$busy}>Clear log</button>
		</div>

		{#if $verification}
			<p class="verify" data-tone={verifyTone} role="status">
				{#if $verification.ok}
					Chain verified: {$verification.count} event(s), checkpoint intact.
				{:else}
					Verification failed after {$verification.count} event(s):
					{$verification.reason ?? 'unknown reason'}{$verification.firstBadSequence
						? ` (first bad sequence ${$verification.firstBadSequence})`
						: ''}.
				{/if}
			</p>
		{/if}

		{#if $events.length === 0}
			<p class="empty">No audit events recorded yet.</p>
		{:else}
			<div class="table-wrap">
				<table aria-label="Recent audit events">
					<thead>
						<tr>
							<th>Time</th>
							<th>Event</th>
							<th>Severity</th>
							<th>Source</th>
							<th>Details</th>
						</tr>
					</thead>
					<tbody>
						{#each $events.slice(0, 25) as event (event.id)}
							<tr>
								<td class="meta">{formatTime(event.timestamp)}</td>
								<td><code>{event.type}</code></td>
								<td class="meta">{event.severity}</td>
								<td class="meta">{event.source}</td>
								<td class="details">{summarize(event)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if $events.length > 25}
				<p class="empty">Showing the 25 most recent of {$events.length} events.</p>
			{/if}
		{/if}
	</div>
</article>

<style>
	.card { margin-bottom: 12px; overflow: hidden; border: var(--border-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
	.body { display: flex; flex-direction: column; gap: 12px; padding: 14px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 13px; line-height: 1.5; }
	.controls { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); }
	.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.row-label { font-size: 13px; font-weight: 500; }
	select { padding: 4px 8px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-card); color: var(--color-ink); font-size: 12px; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.action-btn { padding: 6px 14px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-ink); font-size: 12px; cursor: pointer; }
	.action-btn:hover { background: var(--color-accent-soft); border-color: var(--color-accent); }
	.action-btn.danger { color: #b91c1c; border-color: rgb(239 68 68 / 35%); }
	.action-btn.danger:hover { background: #fef2f2; border-color: var(--color-danger); }
	.verify { margin: 0; padding: 8px 10px; border-radius: var(--radius-md); font-size: 12px; }
	.verify[data-tone='ok'] { background: rgb(34 197 94 / 10%); color: #166534; border: 1px solid rgb(34 197 94 / 40%); }
	.verify[data-tone='bad'] { background: rgb(239 68 68 / 10%); color: #991b1b; border: 1px solid rgb(239 68 68 / 45%); }
	.empty { margin: 0; color: var(--color-subtle); font-size: 13px; font-style: italic; }
	.table-wrap { max-width: 100%; overflow-x: auto; }
	table { width: 100%; min-width: 640px; border-collapse: collapse; font-size: 12px; }
	thead th { padding: 0 8px 8px; text-align: left; border-bottom: 1px solid var(--color-border); color: var(--color-muted); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
	tbody tr { border-bottom: 1px solid var(--color-border); }
	tbody tr:last-child { border-bottom: none; }
	td { padding: 8px; vertical-align: top; }
	.meta { color: var(--color-muted); white-space: nowrap; }
	.details { color: var(--color-muted); word-break: break-word; }
	code { font-family: var(--font-mono); font-size: 11px; }
</style>
