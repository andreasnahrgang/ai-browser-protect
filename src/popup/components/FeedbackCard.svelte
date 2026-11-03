<script lang="ts">
  import type { SelfTestModel } from '../view-models';
  import CardHeading from '../../ui/shared/components/CardHeading.svelte';

  type FeedbackCardProps = Pick<SelfTestModel, 'feedbackCounts'>;

  let { feedbackCounts }: FeedbackCardProps = $props();
</script>

<article class="pg-card">
  <CardHeading title="Feedback" />
  <div class="stat-row">
    <div><strong>{$feedbackCounts.corrections}</strong><span>Corrections</span></div>
    <div><strong>{$feedbackCounts.allowlisted}</strong><span>Allowlist</span></div>
  </div>
</article>

<style>
  .stat-row {
    display: flex;
  }
  .stat-row div {
    flex: 1;
    padding: 12px 8px;
    text-align: center;
    border-right: 1px solid var(--color-border);
  }
  .stat-row div:last-child {
    border-right: 0;
  }
  strong {
    display: block;
    color: var(--color-ink);
    font-family: var(--font-mono);
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.5px;
  }
  span {
    display: block;
    margin-top: 2px;
    color: var(--color-muted);
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.5px;
    text-transform: uppercase;
  }
</style>
