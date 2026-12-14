<script lang="ts">
	import { onMount } from 'svelte';
	import CardHeading from '../../popup/components/CardHeading.svelte';
	import {
		BASELINE_EXTENDED_RULE_IDS,
		COMPANY_SECRET_STORAGE_KEYS,
		filterRulesByBaseline,
		type CompanySecretRule,
		type CompanySecretsBaseline,
	} from '../../shared/company-secrets';

	type EntityType = CompanySecretRule['entityType'];
	type Severity = NonNullable<CompanySecretRule['severity']>;

	let {
		locked = [],
		managedBaseline,
	}: {
		locked?: readonly string[];
		managedBaseline?: CompanySecretsBaseline;
	} = $props();

	const BASELINE_OPTIONS: ReadonlyArray<{ value: CompanySecretsBaseline; label: string }> = [
		{ value: 'none', label: 'Nur eigene Regeln' },
		{ value: 'core10', label: '10 Kernbegriffe' },
		{ value: 'extended20', label: '20 Begriffe' },
	];
	const ALL_BASELINE_REFS = BASELINE_EXTENDED_RULE_IDS.map((id) => ({ id }));

	let managedLocked = $derived(locked.includes('companySecrets'));
	let storedBaseline = $state<CompanySecretsBaseline | null>(null);
	let baseline = $derived(
		managedLocked ? (managedBaseline ?? 'core10') : (storedBaseline ?? 'core10'),
	);
	let activeBaselineCount = $derived(filterRulesByBaseline(ALL_BASELINE_REFS, baseline).length);

	let rules = $state<CompanySecretRule[]>([]);
	let busy = $state(false);
	let statusText = $state('');
	let statusTone = $state<'ok' | 'danger' | 'muted'>('muted');

	let name = $state('');
	let pattern = $state('');
	let entityType = $state<EntityType>('CUSTOM_SECRET');
	let severity = $state<Severity>('high');
	let replacement = $state('[FIRMA-GEHEIM]');
	let priority = $state(120);

	let jsonInput = $state('');

	onMount(() => {
		void load();
	});

	async function load(): Promise<void> {
		const stored = await chrome.storage.local.get(COMPANY_SECRET_STORAGE_KEYS.DEV_RULES);
		const bundle = stored[COMPANY_SECRET_STORAGE_KEYS.DEV_RULES];
		rules = Array.isArray(bundle?.rules) ? bundle.rules : [];
		const syncArea = chrome.storage?.sync;
		if (!syncArea?.get) return;
		const syncStored: Record<string, unknown> = await syncArea.get(COMPANY_SECRET_STORAGE_KEYS.CONFIG);
		const config = syncStored[COMPANY_SECRET_STORAGE_KEYS.CONFIG] as { baseline?: unknown } | undefined;
		const storedValue = config?.baseline;
		if (storedValue === 'none' || storedValue === 'core10' || storedValue === 'extended20') {
			storedBaseline = storedValue;
		}
	}

	async function selectBaseline(next: CompanySecretsBaseline): Promise<void> {
		if (managedLocked) return;
		const previous = storedBaseline;
		storedBaseline = next;
		statusText = '';
		try {
			const syncArea = chrome.storage?.sync;
			if (!syncArea?.get || !syncArea.set) return;
			const stored = await syncArea.get(COMPANY_SECRET_STORAGE_KEYS.CONFIG);
			const current = stored?.[COMPANY_SECRET_STORAGE_KEYS.CONFIG];
			const config = current && typeof current === 'object' ? current : {};
			await syncArea.set({
				[COMPANY_SECRET_STORAGE_KEYS.CONFIG]: { ...config, baseline: next },
			});
		} catch (error) {
			storedBaseline = previous;
			statusText = error instanceof Error ? error.message : String(error);
			statusTone = 'danger';
		}
	}

	function slug(value: string): string {
		return value
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '') || 'regel';
	}

	function addRule(): void {
		if (!name.trim() || !pattern.trim()) {
			statusText = 'Name und Muster sind erforderlich.';
			statusTone = 'danger';
			return;
		}
		rules = [
			...rules,
			{
				id: `${slug(name)}-${Date.now().toString(36)}`,
				pattern: pattern.trim(),
				entityType,
				replacementTemplate: replacement.trim() || '[FIRMA-GEHEIM]',
				priority: Number(priority) || 120,
				enabled: true,
				source: 'pack',
				lastSynced: Date.now(),
				version: 1,
				severity,
				displayLabel: name.trim(),
			},
		];
		name = '';
		pattern = '';
		statusText = '';
	}

	function removeRule(id: string): void {
		rules = rules.filter((rule) => rule.id !== id);
	}

	function loadExample(): void {
		const now = Date.now();
		rules = [
			{
				id: 'dev-projektcode',
				pattern: 'PRJ-[0-9]{4}',
				entityType: 'PROJECT_CODE',
				replacementTemplate: '[PROJEKTCODE]',
				priority: 120,
				enabled: true,
				source: 'pack',
				lastSynced: now,
				version: 1,
				severity: 'high',
				displayLabel: 'Projektcode',
			},
			{
				id: 'dev-ticket',
				pattern: 'TICKET-[A-Z]{2,4}-[0-9]{3,6}',
				entityType: 'TICKET_ID',
				replacementTemplate: '[TICKET-ID]',
				priority: 120,
				enabled: true,
				source: 'pack',
				lastSynced: now,
				version: 1,
				severity: 'medium',
				displayLabel: 'Ticket-ID',
			},
			{
				id: 'dev-intern',
				pattern: 'INT-[A-Z0-9]{6,}',
				entityType: 'INTERNAL_REF',
				replacementTemplate: '[INTERNE-REFERENZ]',
				priority: 120,
				enabled: true,
				source: 'pack',
				lastSynced: now,
				version: 1,
				severity: 'high',
				displayLabel: 'Interne Referenz',
			},
		];
		statusText = 'Beispielregeln geladen. Noch nicht angewendet.';
		statusTone = 'muted';
	}

	function importJson(): void {
		try {
			const parsed = JSON.parse(jsonInput);
			const imported = Array.isArray(parsed) ? parsed : parsed?.rules;
			if (!Array.isArray(imported)) {
				throw new Error('JSON enthält kein rules-Array.');
			}
			rules = imported;
			jsonInput = '';
			statusText = `${imported.length} Regeln übernommen. Noch nicht angewendet.`;
			statusTone = 'muted';
		} catch (error) {
			statusText = error instanceof Error ? error.message : String(error);
			statusTone = 'danger';
		}
	}

	async function apply(): Promise<void> {
		busy = true;
		statusText = '';
		try {
			const response = await chrome.runtime.sendMessage({
				type: 'APPLY_DEV_COMPANY_RULES',
				payload: { bundle: { schemaVersion: 2, rules } },
			});
			const payload = response?.payload;
			if (payload?.success) {
				statusText = `${payload.applied ?? 0} Regeln aktiv, ${payload.skipped ?? 0} deaktiviert übersprungen.`;
				statusTone = 'ok';
			} else {
				statusText = payload?.error ?? 'Regeln konnten nicht angewendet werden.';
				statusTone = 'danger';
			}
		} catch (error) {
			statusText = error instanceof Error ? error.message : String(error);
			statusTone = 'danger';
		} finally {
			busy = false;
		}
	}

	async function clear(): Promise<void> {
		if (!confirm('Dev-Regeln entfernen und Company-Regeln zurücksetzen?')) return;
		busy = true;
		try {
			const response = await chrome.runtime.sendMessage({ type: 'CLEAR_DEV_COMPANY_RULES' });
			if (response?.payload?.success) {
				rules = [];
				statusText = 'Dev-Regeln entfernt.';
				statusTone = 'ok';
			} else {
				statusText = response?.payload?.error ?? 'Zurücksetzen fehlgeschlagen.';
				statusTone = 'danger';
			}
		} catch (error) {
			statusText = error instanceof Error ? error.message : String(error);
			statusTone = 'danger';
		} finally {
			busy = false;
		}
	}
</script>

<article class="card" id="company-secrets-dev-section">
	<CardHeading
		title="Company Secrets (Dev)"
		hint="Lokale Regeln ohne Signatur – nur für Tests"
	/>

	<div class="body">
		<p class="intro">
			Regeln hier werden nur in diesem Browserprofil gespeichert und sofort auf die
			Erkennung angewendet. Sie ersetzen für den Test eine signierte Firmen-Packung.
			Nur synthetische Testdaten verwenden.
		</p>

		<fieldset
			class="baseline"
			disabled={managedLocked}
			aria-describedby={managedLocked ? 'company-secrets-managed-hint' : undefined}
		>
			<legend>Basisbegriffe</legend>
			<div class="baseline-options">
				{#each BASELINE_OPTIONS as option (option.value)}
					<label>
						<input
							type="radio"
							name="company-secrets-baseline"
							value={option.value}
							checked={baseline === option.value}
							onchange={() => void selectBaseline(option.value)}
						/>
						<span>{option.label}</span>
					</label>
				{/each}
			</div>
		</fieldset>

		{#if managedLocked}
			<p class="managed-hint" id="company-secrets-managed-hint">
				<span aria-hidden="true">🔒</span> durch Administrator gesetzt
			</p>
		{/if}

		<p class="baseline-status" role="status">
			{activeBaselineCount} von {BASELINE_EXTENDED_RULE_IDS.length} Basisbegriffen aktiv
		</p>

		<div class="form-grid">
			<label>
				<span>Name</span>
				<input bind:value={name} placeholder="Projektcode" disabled={managedLocked} />
			</label>
			<label>
				<span>Muster (Regex)</span>
				<input bind:value={pattern} placeholder="PRJ-[0-9]{4}" disabled={managedLocked} />
			</label>
			<label>
				<span>Typ</span>
				<select bind:value={entityType} disabled={managedLocked}>
					<option value="PROJECT_CODE">Projektcode</option>
					<option value="TICKET_ID">Ticket-ID</option>
					<option value="INTERNAL_REF">Interne Referenz</option>
					<option value="CUSTOM_SECRET">Eigenes Geheimnis</option>
				</select>
			</label>
			<label>
				<span>Ersetzung</span>
				<input bind:value={replacement} placeholder="[PROJEKTCODE]" disabled={managedLocked} />
			</label>
			<label>
				<span>Schweregrad</span>
				<select bind:value={severity} disabled={managedLocked}>
					<option value="high">high</option>
					<option value="medium">medium</option>
					<option value="low">low</option>
				</select>
			</label>
			<label>
				<span>Priorität (100–200)</span>
				<input type="number" min="100" max="200" bind:value={priority} disabled={managedLocked} />
			</label>
		</div>

		<div class="actions">
			<button type="button" class="action-btn" disabled={managedLocked} onclick={addRule}>
				Regel hinzufügen
			</button>
			<button type="button" class="action-btn" disabled={managedLocked} onclick={loadExample}>
				Beispielregeln
			</button>
		</div>

		{#if rules.length === 0}
			<p class="empty">Noch keine Dev-Regeln angelegt.</p>
		{:else}
			<ul class="rule-list">
				{#each rules as rule (rule.id)}
					<li>
						<label class="rule-main">
							<input type="checkbox" bind:checked={rule.enabled} disabled={managedLocked} />
							<span class="rule-name">{rule.displayLabel ?? rule.id}</span>
							<code>{rule.pattern}</code>
						</label>
						<span class="rule-meta">{rule.entityType} · {rule.severity ?? 'high'}</span>
						<button
							type="button"
							class="link-btn"
							disabled={managedLocked}
							onclick={() => removeRule(rule.id)}
						>
							Entfernen
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		<div class="actions">
			<button type="button" class="action-btn primary" disabled={busy || managedLocked} onclick={apply}>
				Regeln anwenden
			</button>
			<button type="button" class="action-btn" disabled={busy || managedLocked} onclick={clear}>
				Zurücksetzen
			</button>
		</div>

		{#if statusText}
			<p class="status" data-tone={statusTone} role="status">{statusText}</p>
		{/if}

		<details class="json-import">
			<summary>JSON importieren (Packung oder Regel-Array)</summary>
			<textarea
				bind:value={jsonInput}
				rows="5"
				placeholder={'{ "schemaVersion": 2, "rules": [ … ] }'}
				disabled={managedLocked}
			></textarea>
			<button type="button" class="action-btn" disabled={managedLocked} onclick={importJson}>
				JSON übernehmen
			</button>
		</details>

		<p class="note">
			Muster werden mit der sicheren Regex-Engine geprüft. Ein ungültiges Muster lehnt
			den gesamten Satz ab – die zuletzt aktiven Regeln bleiben dann bestehen.
			Zum Testen der Erkennung die Karte „Rule test“ weiter oben verwenden.
		</p>
	</div>
</article>

<style>
	.body { display: flex; flex-direction: column; gap: 12px; }
	.intro { margin: 0; color: var(--color-muted); font-size: 12px; line-height: 1.45; }
	.baseline { margin: 0; padding: 0; border: none; display: flex; flex-direction: column; gap: 6px; }
	.baseline legend { padding: 0; font-size: 12px; color: var(--color-muted); }
	.baseline-options { display: flex; flex-wrap: wrap; gap: 12px; font-size: 12px; }
	.baseline-options label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
	.baseline input[type='radio'] { margin: 0; padding: 0; border: none; background: none; accent-color: #0f766e; }
	.baseline:disabled .baseline-options label { opacity: 0.7; cursor: default; }
	.managed-hint { margin: 0; color: var(--color-muted); font-size: 12px; }
	.baseline-status { margin: 0; font-size: 12px; color: var(--color-muted); }
	.form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
	.form-grid label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
	.form-grid span { color: var(--color-muted); }
	input, select, textarea {
		font: inherit;
		font-size: 12px;
		padding: 6px 8px;
		border: 1px solid var(--color-border);
		border-radius: 8px;
		background: var(--color-surface, #fff);
		color: inherit;
	}
	textarea { width: 100%; box-sizing: border-box; font-family: var(--font-mono); }
	.actions { display: flex; flex-wrap: wrap; gap: 8px; }
	.action-btn {
		font: inherit;
		font-size: 12px;
		padding: 6px 12px;
		border: 1px solid var(--color-border);
		border-radius: 8px;
		background: var(--color-surface, #fff);
		cursor: pointer;
	}
	.action-btn.primary { background: #0f766e; border-color: #0f766e; color: #fff; }
	.action-btn:disabled { opacity: 0.6; cursor: default; }
	.empty { margin: 0; color: var(--color-muted); font-size: 12px; }
	.rule-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
	.rule-list li {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 6px 8px;
		border: 1px solid var(--color-border);
		border-radius: 8px;
		font-size: 12px;
	}
	.rule-main { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
	.rule-name { font-weight: 600; }
	.rule-main code {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--color-muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.rule-meta { color: var(--color-muted); white-space: nowrap; }
	.link-btn {
		font: inherit;
		font-size: 11px;
		border: none;
		background: none;
		color: #b91c1c;
		cursor: pointer;
		padding: 0;
	}
	.link-btn:disabled { opacity: 0.5; cursor: default; }
	.status { margin: 0; font-size: 12px; padding: 8px 10px; border-radius: 8px; }
	.status[data-tone='ok'] { background: rgb(34 197 94 / 10%); color: #065f46; }
	.status[data-tone='danger'] { background: rgb(239 68 68 / 10%); color: #991b1b; }
	.status[data-tone='muted'] { background: rgb(148 163 184 / 12%); color: #334155; }
	.json-import { font-size: 12px; display: flex; flex-direction: column; gap: 8px; }
	.json-import summary { cursor: pointer; color: var(--color-muted); }
	.note { margin: 0; color: var(--color-muted); font-size: 11px; line-height: 1.4; }
</style>
