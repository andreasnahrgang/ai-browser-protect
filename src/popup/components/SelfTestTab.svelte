<script lang="ts">
  import type { CategoriesModel, SelfTestModel } from '../view-models';
  import FeedbackCard from './FeedbackCard.svelte';
  import CardHeading from '../../ui/shared/components/CardHeading.svelte';

  type SelfTestTabProps = Pick<
    SelfTestModel,
    'testSample' | 'isRunning' | 'selfTestResult' | 'feedbackCounts' | 'runSelfTest'
  > &
    Pick<CategoriesModel, 'enabledCount'>;

  let {
    testSample,
    isRunning,
    selfTestResult,
    enabledCount,
    feedbackCounts,
    runSelfTest,
  }: SelfTestTabProps = $props();
</script>

<div class="test-stack">
  <article class="pg-card">
    <CardHeading title="Detect self-test" hint={`${$enabledCount} categories`} />
    <div class="body">
      <textarea
        bind:value={$testSample}
        aria-label="Sample text to test for sensitive data"
        placeholder="Paste sample text…"></textarea>
      <button type="button" disabled={$isRunning || !$testSample.trim()} onclick={runSelfTest}
        >{$isRunning ? 'Detecting…' : 'Run detection'}</button
      >
    </div>
  </article>

  {#if $selfTestResult}
    <article class="pg-card">
      <CardHeading title="Detected" />
      <pre class="results">{$selfTestResult}</pre>
    </article>
  {/if}

  <FeedbackCard {feedbackCounts} />
</div>

<style>
  .test-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .body {
    padding: 10px 12px 12px;
  }
  textarea {
    box-sizing: border-box;
    width: 100%;
    height: 96px;
    margin-bottom: 8px;
    padding: 10px;
    resize: vertical;
    border: 1px solid var(--color-border-strong);
    border-radius: 6px;
    outline: none;
    background: var(--color-surface-input);
    color: var(--color-ink);
    font: 11px/1.5 var(--font-mono);
  }
  button {
    width: 100%;
    padding: 9px;
    border: 0;
    border-radius: 6px;
    background: var(--color-accent);
    color: white;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
  .results {
    margin: 0;
    padding: 10px 12px 12px;
    overflow-x: auto;
    white-space: pre-wrap;
    color: var(--color-ink);
    font: 11px/1.5 var(--font-mono);
  }
</style>
