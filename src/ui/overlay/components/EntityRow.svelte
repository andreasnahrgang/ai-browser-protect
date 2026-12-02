<script lang="ts">
  import { ENTITY_TYPES, type EntityType } from '../../../shared/message-types';
  import { truncate, type SpanState } from '../overlay-model';

  let {
    state,
    index,
    belowThreshold,
    onToggle,
    onRetype,
    onDismissClick,
  }: {
    state: SpanState;
    index: number;
    belowThreshold: boolean;
    onToggle: (i: number, enabled: boolean) => void;
    onRetype: (i: number, type: EntityType) => void;
    onDismissClick: (i: number, anchor: HTMLElement) => void;
  } = $props();
</script>

<div
  class={[
    'pg-entity-row',
    belowThreshold && 'pg-below-threshold',
    state.enabled && 'pg-entity-row-selected',
    state.whitelisted && 'pg-entity-row-whitelisted',
    state.locked && 'pg-entity-row-locked',
  ]}
>
  {#if state.whitelisted}
    <span class="pg-entity-checkbox" aria-hidden="true"></span>
  {:else if state.locked}
    <label class="pg-entity-checkbox" title="Locked by company policy">
      <input type="checkbox" checked disabled />
    </label>
  {:else}
    <label class="pg-entity-checkbox">
      <input
        type="checkbox"
        checked={state.enabled}
        onchange={(e) => onToggle(index, e.currentTarget.checked)}
      />
    </label>
  {/if}

  <span class="pg-entity-text" title={state.span.text}>{truncate(state.span.text, 24)}</span>
  {#if state.entityType === 'CUSTOM_SECRET' && state.span.custom_entity_type}
    <span class="pg-custom-type" title="Custom company-rule type">{state.span.custom_entity_type}</span>
  {/if}

  {#if state.whitelisted}
    <!-- Disabled select so the layout box is identical to the real
         select in non-whitelisted rows (UA gives selects an intrinsic
         min-width a span can't match). -->
    <select class="pg-entity-type pg-entity-type-whitelisted" disabled aria-label="Whitelisted">
      <option>whitelisted</option>
    </select>
  {:else if state.locked}
    <!-- Same layout-box trick for locked rows: the type is policy-fixed. -->
    <select class="pg-entity-type" disabled aria-label="Locked by company policy">
      <option>{state.entityType}</option>
    </select>
  {:else}
    <select
      class="pg-entity-type pg-pill-{state.entityType.toLowerCase()}"
      aria-label="Entity type"
      value={state.entityType}
      onchange={(e) => onRetype(index, e.currentTarget.value as EntityType)}
    >
      {#each ENTITY_TYPES as t (t)}
        <option value={t}>{t}</option>
      {/each}
    </select>
  {/if}

  <span class="pg-entity-score">{(state.span.score * 100).toFixed(0)}%</span>

  {#if state.whitelisted || state.locked}
    <span class="pg-entity-dismiss" aria-hidden="true"></span>
  {:else}
    <button
      type="button"
      class="pg-entity-dismiss"
      title="Not PII"
      aria-label="Mark as not PII"
      onclick={(e) => onDismissClick(index, e.currentTarget as HTMLElement)}
    >×</button>
  {/if}
</div>
