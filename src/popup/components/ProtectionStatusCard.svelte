<script lang="ts">
  import type { ProtectionModel } from '../view-models';
  import { AI_TRANSPARENCY_NOTICE } from '../../shared/project-links';

  type ProtectionStatusCardProps = Pick<
    ProtectionModel,
    | 'enabled'
    | 'wasmStatus'
    | 'nerStatus'
    | 'companySecrets'
    | 'cpuFallback'
    | 'resourceSummary'
    | 'composerMatch'
    | 'lastStatusError'
  >;

  let {
    enabled,
    wasmStatus,
    nerStatus,
    companySecrets,
    cpuFallback,
    resourceSummary,
    composerMatch,
    lastStatusError,
  }: ProtectionStatusCardProps = $props();
</script>

<div class="pill-row" aria-label="System status">
  <span class="pill">
    <span class={['dot', !$enabled && 'off']}></span>
    <span class="key">protection</span>
    <span class="value">{$enabled ? 'on' : 'off'}</span>
  </span>
  <span class="pill" title={$nerStatus.title}>
    <span class={['dot', $nerStatus.tone]}></span>
    <span class="key">local ai</span>
    <span class="value">{$nerStatus.label}</span>
  </span>
  <span class="pill" title={$wasmStatus.title}>
    <span class={['dot', $wasmStatus.tone]}></span>
    <span class="key">wasm</span>
    <span class="value">{$wasmStatus.label}</span>
  </span>
  {#if $companySecrets}
    <span class="pill" title={$companySecrets.title}>
      <span class={['dot', $companySecrets.tone]}></span>
      <span class="key">secrets</span>
      <span class="value">{$companySecrets.label}</span>
    </span>
  {/if}
</div>

<p class="ai-notice" role="note">{AI_TRANSPARENCY_NOTICE}</p>

{#if $lastStatusError}
  <p class="status-read-error" role="note">
    {$lastStatusError} Close and reopen the popup to retry.
  </p>
{/if}

{#if $composerMatch === 'generic'}
  <!-- Quiet on purpose. Pastes on this page are still reviewed; what has
	     changed is that the extension is working from a generic match of the
	     page rather than from what it knows about the site. The strongest
	     warning is reserved for pastes that were genuinely not reviewed. -->
  <p class="generic-match" role="note">
    Working from a generic match of this page — the site may have changed. Pastes are still
    reviewed.
  </p>
{/if}

{#if $resourceSummary}
  <div
    class="resource-summary"
    data-tone={$resourceSummary.tone}
    role="status"
    aria-label="Local AI resource status"
  >
    <strong>{$resourceSummary.title}</strong>
    <span>{$resourceSummary.detail}</span>
  </div>
{:else if $cpuFallback}
  <div class="resource-summary" data-tone="warning" role="status">
    <strong>Running on CPU fallback.</strong>
    <span
      >WebGPU is unavailable, so local detection will be slower. Expect paste detection to take at
      least a couple of seconds.</span
    >
  </div>
{/if}

<style>
  .pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .ai-notice {
    margin: 8px 0 0;
    color: var(--color-muted);
    font-size: 11px;
    line-height: 1.4;
  }
  .generic-match {
    margin: 6px 0 0;
    color: var(--color-muted);
    font-size: 11px;
    line-height: 1.4;
  }
  .status-read-error {
    margin: 6px 0 0;
    color: var(--color-danger-ink);
    font-size: 11px;
    line-height: 1.4;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    padding: 5px 9px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-pill);
    background: white;
    color: var(--color-ink);
    font-size: 11px;
  }
  .dot {
    width: 5px;
    height: 5px;
    border-radius: 3px;
    background: var(--color-success);
    flex-shrink: 0;
  }
  .dot.off,
  .dot.muted {
    background: var(--color-dot-idle);
  }
  .dot.danger {
    background: var(--color-danger);
  }
  .dot.ok {
    background: var(--color-success);
  }
  .key {
    color: var(--color-muted);
  }
  .value {
    overflow: hidden;
    font-family: var(--font-mono);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .resource-summary {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px 12px;
    border: 1px solid rgb(245 158 11 / 42%);
    border-radius: 10px;
    background: rgb(245 158 11 / 12%);
    color: var(--color-warning-ink);
    font-size: 12px;
    line-height: 1.35;
  }
  .resource-summary strong {
    color: var(--color-warning-ink-strong);
    font-size: 12px;
  }
  .resource-summary[data-tone='critical'] {
    border-color: rgb(239 68 68 / 55%);
    background: rgb(239 68 68 / 12%);
    color: var(--color-danger-ink);
  }
  .resource-summary[data-tone='critical'] strong {
    color: var(--color-danger-ink-strong);
  }
  .resource-summary[data-tone='info'] {
    border-color: rgb(59 130 246 / 42%);
    background: rgb(59 130 246 / 10%);
    color: var(--color-info-ink);
  }
  .resource-summary[data-tone='info'] strong {
    color: var(--color-accent);
  }
  .resource-summary[data-tone='ok'] {
    border-color: rgb(34 197 94 / 45%);
    background: rgb(34 197 94 / 10%);
    color: var(--color-success-ink);
  }
  .resource-summary[data-tone='ok'] strong {
    color: var(--color-success-ink-strong);
  }
  .resource-summary[data-tone='muted'] {
    border-color: rgb(148 163 184 / 45%);
    background: rgb(148 163 184 / 10%);
    color: var(--color-ink-soft);
  }
  .resource-summary[data-tone='muted'] strong {
    color: var(--color-ink-strong);
  }
</style>
