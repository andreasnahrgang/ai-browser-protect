<script lang="ts">
  import type { Readable } from 'svelte/store';
  import type { CompanySecretsStatus } from '../../shared/company-secrets/status';
  import type { CompanySecretsRuleSummary } from '../../shared/protocol/company-secrets';

  interface CompanySecretsCardProps {
    status: Readable<CompanySecretsStatus | null>;
    rules: Readable<CompanySecretsRuleSummary[]>;
    error: Readable<string | null>;
    refresh: () => Promise<void>;
  }

  let { status, rules, error, refresh }: CompanySecretsCardProps = $props();

  let sample = $state('');
  let testResult = $state<string | null>(null);
  let matching = $state<CompanySecretsRuleSummary[]>([]);

  /**
   * Local preview only. The Rust regex crate is the authority on whether a
   * pattern compiles and matches; this field exists so an administrator can
   * sanity-check a sample against the installed rules without sending it
   * anywhere. The sample is never stored or transmitted.
   */
  function runLocalTest(): void {
    const text = sample;
    if (text.length === 0) {
      testResult = 'Enter a sample to test.';
      matching = [];
      return;
    }
    const matches: CompanySecretsRuleSummary[] = [];
    let invalid = 0;
    for (const rule of $rules) {
      try {
        if (new RegExp(rule.pattern).test(text)) matches.push(rule);
      } catch {
        invalid += 1;
      }
    }
    matching = matches;
    testResult =
      `${matches.length} of ${$rules.length} rule(s) matched in this JS preview` +
      (invalid > 0 ? `; ${invalid} pattern(s) are not valid JavaScript regexes.` : '.') +
      ' Rust remains authoritative.';
  }

  function formatTime(value: number | null): string {
    return value === null ? '—' : new Date(value).toLocaleString();
  }
</script>

<section class="card" id="company-secrets-section">
  <header class="card-header">
    <div>
      <h2>Company Secrets</h2>
      <p class="hint">
        Local, signed organization rules delivered by the Windows native host. Nothing on this card
        leaves the device.
      </p>
    </div>
    <button type="button" class="secondary" onclick={() => void refresh()}>Refresh</button>
  </header>

  {#if $error}
    <p class="error" role="note">{$error}</p>
  {/if}

  {#if !$status}
    <p class="empty">
      No local sync has completed. Rules arrive through the native host; nothing is read from the
      network.
    </p>
  {:else}
    <dl class="facts">
      <dt>Host</dt>
      <dd>{$status.hostState}</dd>
      <dt>Source</dt>
      <dd>{$status.source}</dd>
      <dt>Pack</dt>
      <dd>{$status.packId ?? 'none'}{$status.packVersion ? ` · v${$status.packVersion}` : ''}</dd>
      <dt>Signature</dt>
      <dd>{$status.signatureState}</dd>
      <dt>Active rules</dt>
      <dd>{$status.activeRuleCount}</dd>
      <dt>Last sync</dt>
      <dd>{formatTime($status.lastSyncAt)}</dd>
      <dt>Cache age</dt>
      <dd>
        {$status.cacheAgeHours === null ? '—' : `${Math.floor($status.cacheAgeHours)}h`}
      </dd>
      <dt>Last error</dt>
      <dd>
        {#if $status.lastError}
          {$status.lastErrorCode ? `[${$status.lastErrorCode}] ` : ''}{$status.lastError}
        {:else}
          none
        {/if}
      </dd>
    </dl>

    {#if $status.rejectedRules.length > 0}
      <div class="rejected" role="note">
        <strong>Rejected by the Rust pipeline</strong>
        <ul>
          {#each $status.rejectedRules as rule (rule.index)}
            <li>
              <code>#{rule.index}</code>
              <span>{rule.reason}</span>
              <code class="pattern">{rule.pattern}</code>
            </li>
          {/each}
        </ul>
      </div>
    {/if}
  {/if}

  <details class="rules">
    <summary>Active rules ({$rules.length})</summary>
    {#if $rules.length === 0}
      <p class="empty">No active rules in this worker.</p>
    {:else}
      <ul>
        {#each $rules as rule (rule.id)}
          <li>
            <span class="rule-id">{rule.id}</span>
            <span class="rule-meta">{rule.entityType} · priority {rule.priority}</span>
            <code class="pattern">{rule.pattern}</code>
          </li>
        {/each}
      </ul>
    {/if}
  </details>

  <div class="test">
    <label for="company-secrets-test">Test a sample locally</label>
    <textarea
      id="company-secrets-test"
      rows="3"
      bind:value={sample}
      placeholder="Paste a sample to preview which rules match"></textarea>
    <button type="button" onclick={runLocalTest}>Test locally</button>
    {#if testResult}
      <p class="test-result" role="status">{testResult}</p>
      {#if matching.length > 0}
        <ul class="matches">
          {#each matching as rule (rule.id)}
            <li>
              <span class="rule-id">{rule.id}</span> <code class="pattern">{rule.pattern}</code>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
    <p class="hint">The sample stays in this page and is never stored or sent.</p>
  </div>
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--color-border);
    border-radius: 12px;
    background: white;
  }
  .card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
  }
  h2 {
    margin: 0;
    font-size: 14px;
  }
  .hint,
  .empty {
    margin: 4px 0 0;
    color: var(--color-muted);
    font-size: 12px;
    line-height: 1.4;
  }
  .error {
    margin: 0;
    color: var(--color-danger-ink);
    font-size: 12px;
  }
  .facts {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 12px;
    margin: 0;
    font-size: 12px;
  }
  .facts dt {
    color: var(--color-muted);
  }
  .facts dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .rejected {
    padding: 10px 12px;
    border: 1px solid rgb(220 38 38 / 35%);
    border-radius: 10px;
    background: rgb(220 38 38 / 8%);
    color: var(--color-danger-ink);
    font-size: 12px;
  }
  .rejected ul,
  .rules ul,
  .matches {
    margin: 6px 0 0;
    padding-left: 18px;
  }
  .rules li,
  .matches li {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 2px 0;
    font-size: 12px;
  }
  .rule-id {
    font-weight: 600;
  }
  .rule-meta {
    color: var(--color-muted);
  }
  .pattern {
    overflow-wrap: anywhere;
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: 11px;
  }
  .test {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .test label {
    font-size: 12px;
    font-weight: 600;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 8px;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    font: inherit;
    resize: vertical;
  }
  button {
    align-self: flex-start;
    padding: 6px 12px;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: white;
    font: inherit;
    cursor: pointer;
  }
  .test-result {
    margin: 0;
    font-size: 12px;
  }
</style>
