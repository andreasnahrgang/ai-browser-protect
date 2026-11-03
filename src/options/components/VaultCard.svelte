<script lang="ts">
  import type { Readable } from 'svelte/store';
  import {
    isReplacementMode,
    type ReplacementMode,
    type Settings,
  } from '../../shared/protocol/settings-types';

  import type { IdentityRecord } from '../../shared/persistence/identity-vault';
  import { supportsSynthetic } from '../../shared/persistence/synthetic-pool';
  import CardHeading from '../../ui/shared/components/CardHeading.svelte';
  import Segmented from '../../ui/shared/components/Segmented.svelte';
  import Toggle from '../../ui/shared/components/Toggle.svelte';
  import { formatShortDate } from '../format-date';
  import type { OptionsConfirm } from '../options-confirm-dialog';
  import type { StatusRead } from '../../shared/protocol/status-read';
  import type { VaultCleanupSummary, VaultImportSummary } from '../options-model';

  let {
    settings,
    records,
    setVaultEnabled,
    setDefaultReplacementMode,
    updateVaultRecord,
    removeVaultRecord,
    exportVault,
    importVault,
    clearUnpinned,
    confirm,
  }: {
    settings: Readable<Settings | null>;
    records: Readable<IdentityRecord[]>;
    setVaultEnabled: (enabled: boolean) => Promise<void>;
    setDefaultReplacementMode: (mode: ReplacementMode) => Promise<void>;
    updateVaultRecord: (
      id: string,
      patch: Partial<
        Pick<
          IdentityRecord,
          'replacementMode' | 'syntheticValue' | 'pinned' | 'notes' | 'entityType'
        >
      >,
    ) => Promise<StatusRead<void>>;
    removeVaultRecord: (id: string) => Promise<StatusRead<void>>;
    exportVault: () => void;
    importVault: (file: File) => Promise<StatusRead<VaultImportSummary>>;
    clearUnpinned: () => Promise<StatusRead<VaultCleanupSummary>>;
    confirm: OptionsConfirm;
  } = $props();

  let vaultEnabled = $derived($settings?.identityVaultEnabled ?? true);
  let defaultMode = $derived<ReplacementMode>($settings?.defaultReplacementMode ?? 'placeholder');
  let fileInput: HTMLInputElement | null = $state(null);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);

  /** Route one vault mutation's outcome to this card's status lines. */
  function report(result: StatusRead<unknown>): boolean {
    if (result.ok) {
      error = null;
      notice = null;
      return true;
    }
    error = result.error;
    notice = null;
    return false;
  }

  function formatRelative(ts: number): string {
    const diff = Date.now() - ts;
    if (diff < 60_000) return 'just now';
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
    const days = Math.floor(diff / 86_400_000);
    if (days < 30) return `${days}d ago`;
    return formatShortDate(ts);
  }

  async function onSyntheticChange(record: IdentityRecord, value: string) {
    const trimmed = value.trim();
    const result = trimmed
      ? await updateVaultRecord(record.id, { syntheticValue: trimmed })
      : await updateVaultRecord(record.id, { replacementMode: 'placeholder', syntheticValue: '' });
    report(result);
  }

  async function onModeChange(record: IdentityRecord, mode: ReplacementMode) {
    report(await updateVaultRecord(record.id, { replacementMode: mode }));
  }

  async function onTogglePin(record: IdentityRecord) {
    report(await updateVaultRecord(record.id, { pinned: !record.pinned }));
  }

  async function onRemove(record: IdentityRecord) {
    report(await removeVaultRecord(record.id));
  }

  async function onImportChange(event: Event) {
    const target = event.currentTarget as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;
    const result = await importVault(file);
    target.value = '';
    report(result);
    if (result.ok) notice = `Imported ${result.value.imported} record(s).`;
  }

  async function onClearUnpinned() {
    const unpinned = $records.filter((r) => !r.pinned).length;
    if (unpinned === 0) {
      error = null;
      notice = 'No unpinned records to clear.';
      return;
    }
    const confirmed = await confirm({
      title: 'Remove unpinned records?',
      body: `Remove ${unpinned} unpinned record(s)? This cannot be undone.`,
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
    });
    if (!confirmed) return;
    const result = await clearUnpinned();
    report(result);
    if (result.ok) notice = `Removed ${result.value.removed} record(s).`;
  }
</script>

<article class="pg-card" id="vault-section">
  <CardHeading title="Identity vault" hint="Cross-session, cross-provider mappings" />

  <div class="body">
    <p class="intro">
      Each detected identity is stored once and reused everywhere. Toggle
      <em>Synthetic</em> mode to replace placeholders like <code>[PERSON_1]</code>
      with realistic but obviously-fake values such as <code>Jordan Park</code>, which often
      improves LLM response quality. Pin a record to lock its replacement against automatic changes.
    </p>

    {#if error}
      <p class="pg-list-error" role="alert">{error}</p>
    {:else if notice}
      <p class="vault-notice" role="status">{notice}</p>
    {/if}

    <div class="controls">
      <div class="row">
        <span class="row-label">Cross-session vault</span>
        <Toggle
          size="sm"
          checked={vaultEnabled}
          label="Cross-session vault"
          onchange={(checked) => setVaultEnabled(checked)}
        />
      </div>
      <div class="row">
        <span class="row-label">Default for new identities</span>
        <Segmented
          ariaLabel="Default replacement mode"
          value={defaultMode}
          options={[
            { value: 'placeholder', label: 'Placeholder' },
            { value: 'synthetic', label: 'Synthetic' },
          ]}
          onchange={(mode) => setDefaultReplacementMode(mode)}
        />
      </div>
    </div>

    {#if $records.length === 0}
      <p class="pg-list-empty">
        The vault is empty. Records will appear here as you confirm replacements.
      </p>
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
              {@const modeDisabled =
                !supportsSynthetic(record.entityType) || !record.syntheticValue}
              <tr>
                <td class="cell-original" title={record.originalText}>{record.originalText}</td>
                <td class="pg-list-cell-meta">{record.entityType}</td>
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
                    title={modeDisabled
                      ? 'Synthetic mode is unavailable for this entity type'
                      : undefined}
                    onchange={(event) => {
                      const next = event.currentTarget.value;
                      if (isReplacementMode(next)) onModeChange(record, next);
                    }}
                  >
                    <option value="placeholder">Placeholder</option>
                    <option value="synthetic">Synthetic</option>
                  </select>
                </td>
                <td class="pg-list-cell-meta"
                  >{record.usageCount}× · {formatRelative(record.lastSeenAt)}</td
                >
                <td class="cell-pin">
                  <button
                    type="button"
                    class="pin-btn"
                    class:pinned={record.pinned}
                    title={record.pinned ? 'Pinned (click to unpin)' : 'Pin record'}
                    aria-label={record.pinned ? 'Unpin record' : 'Pin record'}
                    onclick={() => onTogglePin(record)}>{record.pinned ? '📌' : '📍'}</button
                  >
                </td>
                <td class="pg-list-cell-action">
                  <button
                    type="button"
                    class="pg-list-delete"
                    aria-label={`Remove ${record.originalText}`}
                    onclick={() => onRemove(record)}>×</button
                  >
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    <div class="bulk">
      <button type="button" class="action-btn" onclick={exportVault}>Export JSON</button>
      <button type="button" class="action-btn" onclick={() => fileInput?.click()}
        >Import JSON</button
      >
      <input
        type="file"
        accept="application/json"
        hidden
        bind:this={fileInput}
        onchange={onImportChange}
      />
      <button type="button" class="action-btn danger" onclick={onClearUnpinned}
        >Clear unpinned</button
      >
    </div>
  </div>
</article>

<style>
  .body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
  }
  .intro {
    margin: 0;
    color: var(--color-muted);
    font-size: 13px;
    line-height: 1.5;
  }
  .intro code {
    padding: 1px 5px;
    border-radius: 3px;
    background: var(--color-surface);
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: 12px;
  }
  .vault-notice {
    margin: 0;
    color: var(--color-muted);
    font-size: 12px;
  }
  .controls {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: var(--border-hairline);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .row-label {
    font-size: 13px;
    font-weight: 500;
  }

  .table-wrap {
    max-width: 100%;
    overflow-x: auto;
  }
  .vault-table {
    width: 100%;
    min-width: 760px;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 12px;
  }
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
  .vault-table tbody tr {
    border-bottom: 1px solid var(--color-border);
  }
  .vault-table tbody tr:last-child {
    border-bottom: none;
  }
  .vault-table th:nth-child(1),
  .vault-table td:nth-child(1) {
    width: 22%;
  }
  .vault-table th:nth-child(2),
  .vault-table td:nth-child(2) {
    width: 11%;
  }
  .vault-table th:nth-child(3),
  .vault-table td:nth-child(3) {
    width: 22%;
  }
  .vault-table th:nth-child(4),
  .vault-table td:nth-child(4) {
    width: 16%;
  }
  .vault-table th:nth-child(5),
  .vault-table td:nth-child(5) {
    width: 15%;
  }
  .vault-table th:nth-child(6),
  .vault-table td:nth-child(6) {
    width: 60px;
    text-align: center;
  }
  .vault-table th:nth-child(7),
  .vault-table td:nth-child(7) {
    width: 40px;
  }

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
  .cell-mode select {
    padding: 4px 6px;
    border: var(--border-hairline);
    border-radius: 4px;
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: 12px;
    cursor: pointer;
  }
  .cell-mode select:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .cell-pin {
    text-align: center;
  }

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
  .synthetic-edit:focus {
    outline: none;
    border-color: var(--color-accent);
    background: white;
  }

  .pin-btn {
    padding: 2px 6px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--color-subtle);
    font-size: 14px;
    cursor: pointer;
  }
  .pin-btn:hover {
    color: var(--color-ink);
    background: var(--color-surface);
  }
  .pin-btn.pinned {
    color: var(--color-warning-icon);
  }

  .bulk {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .action-btn {
    padding: 6px 14px;
    border: var(--border-hairline);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-ink);
    font-size: 12px;
    cursor: pointer;
  }
  .action-btn:hover {
    background: var(--color-accent-soft);
    border-color: var(--color-accent);
  }
  .action-btn.danger {
    color: var(--color-danger-ink-strong);
    border-color: rgb(239 68 68 / 35%);
  }
  .action-btn.danger:hover {
    background: var(--color-danger-soft);
    border-color: var(--color-danger);
  }
</style>
