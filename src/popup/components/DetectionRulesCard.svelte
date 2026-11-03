<script lang="ts">
  import type { CategoriesModel } from '../view-models';
  import CardHeading from '../../ui/shared/components/CardHeading.svelte';
  import Toggle from '../../ui/shared/components/Toggle.svelte';

  type DetectionRulesCardProps = Pick<CategoriesModel, 'categories' | 'setCategoryEnabled'>;

  let { categories, setCategoryEnabled }: DetectionRulesCardProps = $props();
</script>

<article class="pg-card">
  <CardHeading title="Detection rules" hint="per-category" />
  <div class="rule-list" aria-label="Detection rule controls">
    {#each $categories as category, index (category.id)}
      <label class="row">
        <span>
          <strong>{category.label}</strong>
          <small>{category.description}</small>
        </span>
        <Toggle
          size="sm"
          checked={category.enabled}
          label={`${category.label} detection rule`}
          onchange={(checked) => setCategoryEnabled(category.id, checked)}
        />
      </label>
      {#if index < $categories.length - 1}<div class="divider"></div>{/if}
    {/each}
  </div>
</article>

<style>
  .rule-list {
    padding: 6px 0;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
  }
  .row span {
    display: grid;
    gap: 1px;
  }
  strong {
    color: var(--color-ink);
    font-size: 13px;
    font-weight: 500;
  }
  small {
    color: var(--color-muted);
    font-size: 11px;
  }
  .divider {
    height: 1px;
    background: var(--color-border);
  }
</style>
