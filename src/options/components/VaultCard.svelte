<script lang="ts">
	import type { Writable } from 'svelte/store';
	import type { ReplacementModeSetting, Settings } from '../../shared/message-types';
	import type { IdentityRecord } from '../../shared/identity-vault';
	import type { OsWrapInfo } from '../../shared/crypto/vault-crypto';
	import { supportsSynthetic } from '../../shared/synthetic-pool';
	import CardHeading from '../../popup/components/CardHeading.svelte';
	import Segmented from '../../popup/components/Segmented.svelte';
	import Toggle from '../../popup/components/Toggle.svelte';

	let {
		settings,
		records,
		lockState,
		osWrap,
		osAvailable,
		setVaultEnabled,
		setDefaultReplacementMode,
		setAutoLockMinutes,
		updateRecord,
		deleteRecord,
		exportVault,
		importVault,
		clearUnpinned,
		setVaultPassphrase,
		unlockVault,
		unlockVaultWithOs,
		enableVaultOsUnlock,
		disableVaultOsUnlock,
		lockVault,
		changeVaultPassphrase,
		removeVaultEncryption,
		resetVault,
		locked = [],
	}: {
		settings: Writable<Settings | null>;
		records: Writable<IdentityRecord[]>;
		lockState: Writable<'unencrypted' | 'locked' | 'unlocked'>;
		osWrap: Writable<OsWrapInfo | null>;
		osAvailable: Writable<boolean>;
		setVaultEnabled: (enabled: boolean) => Promise<void>;
		setDefaultReplacementMode: (mode: ReplacementModeSetting) => Promise<void>;
		setAutoLockMinutes: (minutes: number) => Promise<void>;
		updateRecord: (
			id: string,
			patch: Partial<Pick<IdentityRecord, 'replacementMode' | 'syntheticValue' | 'pinned' | 'notes' | 'entityType'>>,
		) => Promise<void>;
		deleteRecord: (id: string) => Promise<void>;
		exportVault: () => void;
		importVault: (file: File) => Promise<{ imported: number } | { error: string }>;
		clearUnpinned: () => Promise<number>;
		setVaultPassphrase: (passphrase: string) => Promise<void>;
		unlockVault: (passphrase: string) => Promise<void>;
		unlockVaultWithOs: () => Promise<void>;
		enableVaultOsUnlock: () => Promise<void>;
		disableVaultOsUnlock: () => Promise<void>;
		lockVault: () => Promise<void>;
		changeVaultPassphrase: (currentPassphrase: string, nextPassphrase: string) => Promise<void>;
		removeVaultEncryption: (passphrase: string) => Promise<void>;
		resetVault: () => Promise<void>;
		locked?: readonly string[];
	} = $props();

	let vaultEnabled = $derived($settings?.identityVaultEnabled ?? true);
	let defaultMode = $derived<ReplacementModeSetting>($settings?.defaultReplacementMode ?? 'placeholder');
	let autoLockMinutes = $derived($settings?.vaultAutoLockMinutes ?? 15);
	let autoLockChoices = $derived([...new Set([0, 5, 15, 30, 60, 120, autoLockMinutes])].sort((a, b) => a - b));
	let fileInput: HTMLInputElement | null = $state(null);
	let passphrase = $state('');
	let confirmPassphrase = $state('');
	let nextPassphrase = $state('');
	let showAdvanced = $state(false);
	let busy = $state(false);
	let authError = $state<string | null>(null);
	let encryptedState = $derived($lockState);

	async function run(action: () => Promise<void>): Promise<void> {
		busy = true;
		authError = null;
		try {
			await action();
			passphrase = '';
			confirmPassphrase = '';
			nextPassphrase = '';
			showAdvanced = false;
		} catch (error) {
			authError = error instanceof Error ? error.message : String(error);
		} finally {
			busy = false;
		}
	}

	async function encryptVault(): Promise<void> {
		if (passphrase.length < 8) {
			authError = 'Use a passphrase with at least 8 characters.';
			return;
		}
		if (passphrase !== confirmPassphrase) {
			authError = 'The passphrases do not match.';
			return;
		}
		await run(() => setVaultPassphrase(passphrase));
	}

	async function unlock(): Promise<void> {
		if (!passphrase) {
			authError = 'Enter the vault passphrase.';
			return;
		}
		await run(() => unlockVault(passphrase));
	}

	async function changePassphrase(): Promise<void> {
		if (nextPassphrase.length < 8) {
			authError = 'Use a new passphrase with at least 8 characters.';
			return;
		}
		await run(() => changeVaultPassphrase(passphrase, nextPassphrase));
	}

	async function removeEncryption(): Promise<void> {
		if (!passphrase) {
			authError = 'Enter the current passphrase.';
			return;
		}
		if (!confirm('Remove vault encryption and store records as plaintext again?')) return;
		await run(() => removeVaultEncryption(passphrase));
	}

	async function resetLockedVault(): Promise<void> {
		if (!confirm('Delete the locked vault? This cannot be undone and the records cannot be recovered.')) return;
		await run(resetVault);
	}

	function formatRelative(ts: number): string {
		const diff = Date.now() - ts;
		if (diff < 60_000) return 'just now';
		if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
		if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
		const days = Math.floor(diff / 86_400_000);
		if (days < 30) return `${days}d ago`;
		return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
	}

	async function onSyntheticChange(record: IdentityRecord, value: string) {
		const trimmed = value.trim();
		if (!trimmed) {
			await updateRecord(record.id, { replacementMode: 'placeholder', syntheticValue: '' });
		} else {
			await updateRecord(record.id, { syntheticValue: trimmed });
		}
	}

	async function onModeChange(record: IdentityRecord, mode: ReplacementModeSetting) {
		await updateRecord(record.id, { replacementMode: mode });
	}

	async function onImportChange(event: Event) {
		const target = event.currentTarget as HTMLInputElement;
		const file = target.files?.[0];
		if (!file) return;
		const result = await importVault(file);
		target.value = '';
		if ('error' in result) alert(result.error);
		else alert(`Imported ${result.imported} record(s).`);
	}

	async function onClearUnpinned() {
		const count = await new Promise<number>((resolve) => {
			const unpinned = $records.filter((r) => !r.pinned).length;
			if (unpinned === 0) {
				alert('No unpinned records to clear.');
				resolve(0);
				return;
			}
			if (!confirm(`Remove ${unpinned} unpinned record(s)? This cannot be undone.`)) {
				resolve(0);
				return;
			}
			resolve(-1);
		});
		if (count === -1) await clearUnpinned();
	}
</script>

<article class="card" id="vault-section">
	<CardHeading title="Identity vault" hint="Cross-session, cross-provider mappings" />

	<div class="body">
		<p class="intro">
			Each detected identity is stored once and reused everywhere. Toggle
			<em>Synthetic</em> mode to replace placeholders like <code>[PERSON_1]</code>
			with realistic but obviously-fake values such as <code>Jordan Park</code>,
			which often improves LLM response quality. Pin a record to lock its
			replacement against automatic changes.
		</p>

		<div class="encryption" data-state={encryptedState} aria-live="polite">
			<div class="enc-header">
				<strong>Vault encryption</strong>
				<span class="pill" data-state={encryptedState}>
					{encryptedState === 'unlocked' ? 'AES-256-GCM · unlocked' : encryptedState === 'locked' ? 'Encrypted · locked' : 'Not encrypted'}
				</span>
			</div>

			{#if encryptedState === 'unencrypted'}
				<p class="enc-copy">
					Records are stored unencrypted in <code>chrome.storage.local</code>.
					Set a passphrase to encrypt them with AES-256-GCM. The passphrase is never
					stored; it unlocks a random data key held only in browser session storage.
				</p>
				<div class="form-row">
					<input
						type="password"
						class="passphrase"
						placeholder="New passphrase (min. 8 characters)"
						autocomplete="new-password"
						bind:value={passphrase}
						disabled={busy}
					/>
					<input
						type="password"
						class="passphrase"
						placeholder="Repeat passphrase"
						autocomplete="new-password"
						bind:value={confirmPassphrase}
						disabled={busy}
					/>
					<button type="button" class="action-btn" onclick={encryptVault} disabled={busy}>
						Encrypt vault
					</button>
				</div>
			{:else if encryptedState === 'locked'}
				<p class="enc-copy">
					The vault is locked. Records stay encrypted on disk and are not available
					to the extension until you unlock it. If you lose the passphrase, the
					records cannot be recovered.
				</p>
				<div class="form-row">
					<input
						type="password"
						class="passphrase"
						placeholder="Vault passphrase"
						autocomplete="current-password"
						bind:value={passphrase}
						disabled={busy}
					/>
					<button type="button" class="action-btn" onclick={unlock} disabled={busy}>
						Unlock
					</button>
					{#if $osWrap}
						<button type="button" class="action-btn" onclick={() => run(unlockVaultWithOs)} disabled={busy}>
							Unlock with OS keystore
						</button>
					{/if}
					<button type="button" class="action-btn danger" onclick={resetLockedVault} disabled={busy}>
						Reset vault
					</button>
				</div>
			{:else}
				<p class="enc-copy">
					Records are encrypted with AES-256-GCM. The data key is held in browser
					session storage and cleared when you lock the vault or close the browser.
				</p>
				<div class="form-row">
					<button type="button" class="action-btn" onclick={() => run(lockVault)} disabled={busy}>
						Lock now
					</button>
					<button type="button" class="action-btn" onclick={() => (showAdvanced = !showAdvanced)}>
						{showAdvanced ? 'Hide passphrase options' : 'Change or remove passphrase'}
					</button>
				</div>
				<div class="form-row os-row">
					{#if $osWrap}
						<span class="os-status">OS unlock enabled via {$osWrap.provider}.</span>
						<button type="button" class="action-btn" onclick={() => run(disableVaultOsUnlock)} disabled={busy}>
							Disable OS unlock
						</button>
					{:else if $osAvailable}
						<span class="os-status">Unlock with the passphrase only.</span>
						<button type="button" class="action-btn" onclick={() => run(enableVaultOsUnlock)} disabled={busy}>
							Enable OS unlock
						</button>
					{:else}
						<span class="os-status">OS unlock is unavailable on this device or build.</span>
					{/if}
				</div>
				{#if showAdvanced}
					<div class="form-row advanced">
						<input
							type="password"
							class="passphrase"
							placeholder="Current passphrase"
							autocomplete="current-password"
							bind:value={passphrase}
							disabled={busy}
						/>
						<input
							type="password"
							class="passphrase"
							placeholder="New passphrase (min. 8 characters)"
							autocomplete="new-password"
							bind:value={nextPassphrase}
							disabled={busy}
						/>
						<button type="button" class="action-btn" onclick={changePassphrase} disabled={busy}>
							Change passphrase
						</button>
						<button type="button" class="action-btn danger" onclick={removeEncryption} disabled={busy}>
							Remove encryption
						</button>
					</div>
				{/if}
			{/if}

			{#if authError}
				<p class="enc-error" role="alert">{authError}</p>
			{/if}
		</div>

		<div class="controls">
			<div class="row">
				<span class="row-label">Enable cross-session vault</span>
				<Toggle
					size="sm"
					checked={vaultEnabled}
					label="Enable cross-session vault"
					disabled={locked.includes('identityVaultEnabled')}
					onchange={(checked) => setVaultEnabled(checked)}
				/>
			</div>
			<div class="row">
				<span class="row-label">Default mode</span>
				<Segmented
					ariaLabel="Default replacement mode"
					value={defaultMode}
					options={[{ value: 'placeholder', label: 'Placeholder' }, { value: 'synthetic', label: 'Synthetic' }]}
					onchange={(mode) => setDefaultReplacementMode(mode)}
					disabled={locked.includes('defaultReplacementMode')}
				/>
			</div>
			<div class="row">
				<span class="row-label">Auto-lock after inactivity</span>
				<select
					aria-label="Vault auto-lock after inactivity"
					value={String(autoLockMinutes)}
					disabled={locked.includes('vaultAutoLockMinutes')}
					onchange={(event) => setAutoLockMinutes(Number(event.currentTarget.value))}
				>
					{#each autoLockChoices as minutes}
						<option value={String(minutes)}>{minutes === 0 ? 'Never' : `${minutes} min`}</option>
					{/each}
				</select>
			</div>
		</div>

		{#if encryptedState === 'locked'}
			<p class="empty">Unlock the vault to view or edit its records.</p>
		{:else if $records.length === 0}
			<p class="empty">The vault is empty. Records will appear here as you confirm replacements.</p>
		{:else}
			<div class="table-wrap">
				<table class="vault-table" aria-label="Identity vault entries">
					<thead>
						<tr>
							<th>Original</th>
							<th>Type</th>
							<th>Replacement</th>
							<th>Mode</th>
							<th>Used</th>
							<th>Pin</th>
							<th></th>
						</tr>
					</thead>
					<tbody>
						{#each $records as record (record.id)}
							{@const modeDisabled = !supportsSynthetic(record.entityType) || !record.syntheticValue}
							<tr>
								<td class="cell-original" title={record.originalText}>{record.originalText}</td>
								<td class="cell-meta">{record.entityType}</td>
								<td class="cell-replacement">
									{#if record.replacementMode === 'synthetic' && record.syntheticValue}
										<input
											type="text"
											class="synthetic-edit"
											value={record.syntheticValue}
											aria-label={`Synthetic replacement for ${record.originalText}`}
											onchange={(event) => onSyntheticChange(record, event.currentTarget.value)}
										/>
									{:else}
										{record.placeholder}
									{/if}
								</td>
								<td class="cell-mode">
									<select
										aria-label={`Replacement mode for ${record.originalText}`}
										value={modeDisabled ? 'placeholder' : record.replacementMode}
										disabled={modeDisabled}
										title={modeDisabled ? 'Synthetic mode is unavailable for this entity type' : undefined}
										onchange={(event) => onModeChange(record, event.currentTarget.value as ReplacementModeSetting)}
									>
										<option value="placeholder">Placeholder</option>
										<option value="synthetic">Synthetic</option>
									</select>
								</td>
								<td class="cell-meta">{record.usageCount}× · {formatRelative(record.lastSeenAt)}</td>
								<td class="cell-pin">
									<button
										type="button"
										class="pin-btn"
										class:pinned={record.pinned}
										title={record.pinned ? 'Pinned (click to unpin)' : 'Pin record'}
										aria-label={record.pinned ? 'Unpin record' : 'Pin record'}
										onclick={() => updateRecord(record.id, { pinned: !record.pinned })}
									>{record.pinned ? '📌' : '📍'}</button>
								</td>
								<td class="cell-action">
									<button
										type="button"
										class="delete-btn"
										aria-label={`Remove ${record.originalText}`}
										onclick={() => deleteRecord(record.id)}
									>×</button>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}

		{#if encryptedState !== 'locked'}
			<div class="bulk">
				<button type="button" class="action-btn" onclick={exportVault}>Export JSON</button>
				<button type="button" class="action-btn" onclick={() => fileInput?.click()}>Import JSON</button>
				<input type="file" accept="application/json" hidden bind:this={fileInput} onchange={onImportChange} />
				<button type="button" class="action-btn danger" onclick={onClearUnpinned}>Clear unpinned</button>
			</div>
		{/if}
	</div>
</article>

<style>
	.card { margin-bottom: 12px; overflow: hidden; border: var(--border-hairline); border-radius: var(--radius-lg); background: var(--color-card); }
	.body { display: flex; flex-direction: column; gap: 12px; padding: 14px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 13px; line-height: 1.5; }
	.intro code {
		padding: 1px 5px;
		border-radius: 3px;
		background: var(--color-surface);
		color: var(--color-ink);
		font-family: var(--font-mono);
		font-size: 12px;
	}
	.encryption {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 12px;
		border: var(--border-hairline);
		border-radius: var(--radius-md);
		background: var(--color-surface);
	}
	.encryption[data-state='locked'] { border-color: rgb(245 158 11 / 55%); }
	.encryption[data-state='unencrypted'] { border-color: rgb(239 68 68 / 40%); }
	.enc-header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.enc-header strong { font-size: 13px; }
	.pill {
		padding: 2px 7px;
		border-radius: 999px;
		border: var(--border-hairline);
		background: var(--color-card);
		color: var(--color-muted);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.pill[data-state='unencrypted'] { color: #b91c1c; border-color: rgb(239 68 68 / 40%); }
	.pill[data-state='locked'] { color: #92400e; border-color: rgb(245 158 11 / 45%); }
	.pill[data-state='unlocked'] { color: #166534; border-color: rgb(34 197 94 / 40%); }
	.enc-copy { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.5; }
	.enc-copy code {
		padding: 1px 4px;
		border-radius: 3px;
		background: var(--color-card);
		color: var(--color-ink);
		font-family: var(--font-mono);
		font-size: 11px;
	}
	.form-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
	.form-row.advanced { padding-top: 8px; border-top: 1px dashed var(--color-border); }
	.os-row { padding-top: 8px; border-top: 1px dashed var(--color-border); }
	.os-status { flex: 1 1 220px; color: var(--color-muted); font-size: 12px; }
	.passphrase {
		flex: 1 1 220px;
		min-width: 0;
		padding: 6px 8px;
		border: var(--border-hairline);
		border-radius: var(--radius-md);
		background: var(--color-card);
		color: var(--color-ink);
		font-size: 12px;
	}
	.passphrase:focus { outline: none; border-color: var(--color-accent); }
	.enc-error { margin: 0; color: #b91c1c; font-size: 12px; }
	.controls { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-surface); }	.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
	.row-label { font-size: 13px; font-weight: 500; }
	.controls select { padding: 4px 8px; border: var(--border-hairline); border-radius: var(--radius-md); background: var(--color-card); color: var(--color-ink); font-size: 12px; }
	.empty { margin: 0; color: var(--color-subtle); font-size: 13px; font-style: italic; }

	.table-wrap { max-width: 100%; overflow-x: auto; }
	.vault-table { width: 100%; min-width: 760px; border-collapse: collapse; table-layout: fixed; font-size: 12px; }
	.vault-table thead th {
		padding: 0 8px 8px;
		text-align: left;
		border-bottom: 1px solid var(--color-border);
		color: var(--color-muted);
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}
	.vault-table tbody tr { border-bottom: 1px solid var(--color-border); }
	.vault-table tbody tr:last-child { border-bottom: none; }
	.vault-table th:nth-child(1), .vault-table td:nth-child(1) { width: 22%; }
	.vault-table th:nth-child(2), .vault-table td:nth-child(2) { width: 11%; }
	.vault-table th:nth-child(3), .vault-table td:nth-child(3) { width: 22%; }
	.vault-table th:nth-child(4), .vault-table td:nth-child(4) { width: 16%; }
	.vault-table th:nth-child(5), .vault-table td:nth-child(5) { width: 15%; }
	.vault-table th:nth-child(6), .vault-table td:nth-child(6) { width: 60px; text-align: center; }
	.vault-table th:nth-child(7), .vault-table td:nth-child(7) { width: 40px; }

	.cell-original {
		padding: 9px 8px;
		color: var(--color-ink);
		font-family: var(--font-mono);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cell-replacement {
		padding: 9px 8px;
		color: var(--color-muted);
		font-family: var(--font-mono);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.cell-meta { padding: 9px 8px; color: var(--color-muted); white-space: nowrap; }
	.cell-mode select {
		padding: 4px 6px;
		border: var(--border-hairline);
		border-radius: 4px;
		background: var(--color-surface);
		color: var(--color-ink);
		font-size: 12px;
		cursor: pointer;
	}
	.cell-mode select:disabled { opacity: 0.5; cursor: not-allowed; }
	.cell-pin { text-align: center; }
	.cell-action { padding: 4px 4px 4px 8px; text-align: right; }

	.synthetic-edit {
		width: 100%;
		padding: 4px 6px;
		border: var(--border-hairline);
		border-radius: 4px;
		background: var(--color-surface);
		color: var(--color-ink);
		font-family: inherit;
		font-size: 12px;
	}
	.synthetic-edit:focus { outline: none; border-color: var(--color-accent); background: white; }

	.pin-btn {
		padding: 2px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--color-subtle);
		font-size: 14px;
		cursor: pointer;
	}
	.pin-btn:hover { color: var(--color-ink); background: var(--color-surface); }
	.pin-btn.pinned { color: #d97706; }

	.delete-btn {
		padding: 2px 6px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: var(--color-subtle);
		font-size: 18px;
		line-height: 1;
		cursor: pointer;
	}
	.delete-btn:hover { color: var(--color-danger); background: rgb(239 68 68 / 8%); }

	.bulk { display: flex; gap: 8px; flex-wrap: wrap; }
	.action-btn {
		padding: 6px 14px;
		border: var(--border-hairline);
		border-radius: var(--radius-md);
		background: var(--color-surface);
		color: var(--color-ink);
		font-size: 12px;
		cursor: pointer;
	}
	.action-btn:hover { background: var(--color-accent-soft); border-color: var(--color-accent); }
	.action-btn.danger { color: #b91c1c; border-color: rgb(239 68 68 / 35%); }
	.action-btn.danger:hover { background: #fef2f2; border-color: var(--color-danger); }
</style>
