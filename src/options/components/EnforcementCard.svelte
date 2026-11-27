<script lang="ts">
	import type { Writable } from 'svelte/store';
	import type { EnforcementMode, Settings } from '../../shared/message-types';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		settings,
		setMode,
		locked = [],
	}: {
		settings: Writable<Settings | null>;
		setMode: (mode: EnforcementMode) => Promise<void>;
		locked?: readonly string[];
	} = $props();

	const choices: Array<{ value: EnforcementMode; label: string; hint: string }> = [
		{ value: 'assistive', label: 'Assistive', hint: 'Review, then allow the original on request' },
		{ value: 'warn', label: 'Warn', hint: 'Ask for confirmation before the original' },
		{ value: 'block', label: 'Block', hint: 'Never paste the original; replace or cancel' },
	];

	let mode = $derived($settings?.enforcementMode ?? 'assistive');
	let disabled = $derived(locked.includes('enforcementMode'));
</script>

<article class="card" id="enforcement-section">
	<CardHeading title="Enforcement" hint="What happens when personal data is detected" />

	<div class="body">
		<p class="intro">
			Per-site overrides can be delivered by managed policy. A policy-locked mode
			cannot be changed locally.
		</p>

		<label class="row">
			<span class="row-label">Default mode</span>
			<select
				value={mode}
				disabled={disabled}
				onchange={(event) => setMode(event.currentTarget.value as EnforcementMode)}
			>
				{#each choices as choice}
					<option value={choice.value}>{choice.label} — {choice.hint}</option>
				{/each}
			</select>
		</label>
	</div>
</article>

<style>
	.card { margin-bottom: 12px; overflow: hidden; border: var(--border-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
	.body { display: flex; flex-direction: column; gap: 12px; padding: 14px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 13px; line-height: 1.5; }
	.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.row-label { font-size: 13px; font-weight: 500; }
	select { max-width: 360px; padding: 4px 8px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-card); color: var(--color-ink); font-size: 12px; }
</style>
