<script lang="ts">
	import type { Writable } from 'svelte/store';
	import type { Settings, TypingReviewMode } from '../../shared/message-types';
	import CardHeading from '../../popup/components/CardHeading.svelte';

	let {
		settings,
		setMode,
		locked = [],
	}: {
		settings: Writable<Settings | null>;
		setMode: (mode: TypingReviewMode) => Promise<void>;
		locked?: readonly string[];
	} = $props();

	const choices: Array<{ value: TypingReviewMode; label: string; hint: string }> = [
		{ value: 'off', label: 'Off', hint: 'No typing review or pre-send check' },
		{ value: 'assistive', label: 'Assistive', hint: 'Review before sending, original on request' },
		{ value: 'warn', label: 'Warn', hint: 'Ask for confirmation before sending detected data' },
		{ value: 'block', label: 'Block', hint: 'Hold detected data; never auto-send' },
	];

	let mode = $derived($settings?.typingReview ?? 'off');
	let disabled = $derived(locked.includes('typingReview'));
</script>

<article class="card" id="typing-review-section">
	<CardHeading title="Typing review" hint="Checks typed messages before they are sent" />

	<div class="body">
		<p class="intro">
			Detection runs locally after typing pauses. Nothing is stored or audited
			unless the pre-send check blocks or an override is used.
		</p>

		<label class="row">
			<span class="row-label">Before sending</span>
			<select
				value={mode}
				disabled={disabled}
				onchange={(event) => setMode(event.currentTarget.value as TypingReviewMode)}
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
