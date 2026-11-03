<script lang="ts">
  import type { AppModels } from '../view-models';
  import DetectionRulesCard from './DetectionRulesCard.svelte';
  import SharedConfigCard from './SharedConfigCard.svelte';

  type DetectTabProps = Pick<AppModels, 'categories'>;

  let { categories }: DetectTabProps = $props();
</script>

<div class="detect-stack">
  <DetectionRulesCard
    categories={categories.categories}
    setCategoryEnabled={categories.setCategoryEnabled}
  />
  <SharedConfigCard />
</div>

<style>
  .detect-stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
</style>
