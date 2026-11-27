<script lang="ts">
	import type { RuleTestMatch } from '../../shared/rule-test-console';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		testRules,
	}: {
		testRules: (text: string) => Promise<{ matches: RuleTestMatch[]; error?: string }>;
	} = $props();

	let text = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);
	let matches = $state<RuleTestMatch[]>([]);
	let tested = $state(false);

	async function run(): Promise<void> {
		if (!text.trim()) return;
		busy = true;
		error = null;
		tested = true;
		try {
			const result = await testRules(text);
			matches = result.matches;
			error = result.error ?? null;
		} finally {
			busy = false;
		}
	}

	function clear(): void {
		text = '';
		matches = [];
		error = null;
		tested = false;
	}

	function shortId(id: string): string {
		return id.length > 12 ? `${id.slice(0, 8)}…` : id;
	}
</script>

<article class="card" id="rule-test-section">
	<CardHeading title="Rule test console" hint="Local sample, no data leaves the browser" />

	<div class="body">
		<p class="intro">
			Paste or type synthetic text and run the active company rules. Detection runs in the
			local WASM matcher; nothing is uploaded, logged as content, or stored. Use synthetic
			examples, not real personal data.
		</p>

		<textarea
			bind:value={text}
			rows="5"
			placeholder="Example: Project PRJ-ABC-1234 and ticket INC0012345"
			aria-label="Synthetic sample text"
		></textarea>

		<div class="actions">
			<button type="button" class="action-btn primary" onclick={run} disabled={busy || !text.trim()}>
				{busy ? 'Testing…' : 'Test rules'}
			</button>
			<button type="button" class="action-btn" onclick={clear} disabled={busy}>Clear</button>
		</div>

		{#if error}
			<p class="error" role="status">Could not test: {error}</p>
		{:else if tested && matches.length === 0}
			<p class="empty">No matches for this sample.</p>
		{:else if matches.length > 0}
			<div class="table-wrap">
				<table aria-label="Rule test matches">
					<thead>
						<tr>
							<th>Type</th>
							<th>Placeholder</th>
							<th>Rule</th>
							<th>Score</th>
							<th>Match</th>
						</tr>
					</thead>
					<tbody>
						{#each matches as match, index (index)}
							<tr>
								<td>{match.label}</td>
								<td><code>{match.placeholder}</code></td>
								<td class="meta">{match.ruleId ? shortId(match.ruleId) : '—'}</td>
								<td class="meta">{(match.score * 100).toFixed(0)}%</td>
								<td class="match">{match.matchedText}</td>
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
	textarea { width: 100%; box-sizing: border-box; resize: vertical; min-height: 92px; padding: 10px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-ink); font-family: var(--font-mono); font-size: 12px; line-height: 1.5; }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.action-btn { padding: 6px 14px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); color: var(--color-ink); font-size: 12px; cursor: pointer; }
	.action-btn.primary { background: var(--color-accent); border-color: var(--color-accent); color: #fff; }
	.action-btn:disabled { opacity: 0.55; cursor: default; }
	.error { margin: 0; padding: 8px 10px; border-radius: var(--radius-md); background: rgb(239 68 68 / 10%); color: #991b1b; border: 1px solid rgb(239 68 68 / 45%); font-size: 12px; }
	.empty { margin: 0; color: var(--color-subtle); font-size: 13px; font-style: italic; }
	.table-wrap { max-width: 100%; overflow-x: auto; }
	table { width: 100%; min-width: 560px; border-collapse: collapse; font-size: 12px; }
	thead th { padding: 0 8px 8px; text-align: left; border-bottom: 1px solid var(--color-border); color: var(--color-muted); font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
	tbody tr { border-bottom: 1px solid var(--color-border); }
	tbody tr:last-child { border-bottom: none; }
	td { padding: 8px; vertical-align: top; }
	.meta { color: var(--color-muted); white-space: nowrap; }
	.match { color: var(--color-ink); word-break: break-word; }
	code { font-family: var(--font-mono); font-size: 11px; }
</style>
