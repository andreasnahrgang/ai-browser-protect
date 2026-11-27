<script lang="ts">
	import type { Writable } from 'svelte/store';
	import type { Settings } from '../../shared/message-types';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		settings,
		grant,
	}: {
		settings: Writable<Settings | null>;
		grant: (host: string) => Promise<boolean>;
	} = $props();

	let granted = $state<Record<string, boolean>>({});
	let busy = $state<string | null>(null);

	async function grantHost(host: string): Promise<void> {
		busy = host;
		try {
			granted[host] = await grant(host);
		} finally {
			busy = null;
		}
	}
</script>

{#if ($settings?.customSites?.length ?? 0) > 0}
	<article class="card" id="custom-sites-section">
		<CardHeading title="Custom chat sites" hint="Policy-provided hosts" />

		<div class="body">
			<p class="intro">
				These hosts are listed by managed policy. Chrome requires a one-time
				permission grant per origin; after granting, reload the chat page once.
			</p>

			<ul class="sites">
				{#each $settings?.customSites ?? [] as host (host)}
					<li>
						<code>{host}</code>
						{#if granted[host]}
							<span class="status ok">Access granted</span>
						{:else}
							<button
								type="button"
								class="action-btn"
								disabled={busy === host}
								onclick={() => grantHost(host)}
							>
								{busy === host ? 'Requesting…' : 'Grant access'}
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	</article>
{/if}

<style>
	.card { margin-bottom: 12px; overflow: hidden; border: var(--border-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
	.body { display: flex; flex-direction: column; gap: 12px; padding: 14px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 13px; line-height: 1.5; }
	.sites { display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; list-style: none; }
	.sites li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 10px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); font-size: 12px; }
	.action-btn { padding: 4px 10px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-card); color: var(--color-ink); font-size: 11px; cursor: pointer; }
	.status.ok { color: #166534; font-size: 11px; }
	code { font-family: var(--font-mono); font-size: 11px; }
</style>
