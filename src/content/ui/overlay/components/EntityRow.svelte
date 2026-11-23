<script lang="ts">
  import {
    ENTITY_TYPES,
    isEntityType,
    type EntityType,
  } from '../../../../shared/protocol/entity-types';
  import { pillClass } from '../../shared/entity-group-style';
  import { truncate } from '../overlay-render';
  import type { SpanState } from '../overlay-model';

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
    state.allowlisted && 'pg-entity-row-allowlisted',
  ]}
>
  {#if state.allowlisted}
    <span class="pg-entity-checkbox" aria-hidden="true"></span>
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

  {#if state.span.display_label}
    <span class="pg-entity-label" title={state.span.display_label}>{state.span.display_label}</span>
  {/if}

  {#if state.allowlisted}
    <!-- Disabled select so the layout box is identical to the real
         select in non-allowlisted rows (UA gives selects an intrinsic
         min-width a span can't match). -->
    <select class="pg-entity-type pg-entity-type-allowlisted" disabled aria-label="Allowlisted">
      <option>allowlisted</option>
    </select>
  {:else}
    <select
      class="pg-entity-type {pillClass(state.entityType)}"
      aria-label="Entity type"
      value={state.entityType}
      onchange={(e) => {
        const next = e.currentTarget.value;
        if (isEntityType(next)) onRetype(index, next);
      }}
    >
      {#each ENTITY_TYPES as t (t)}
        <option value={t}>{t}</option>
      {/each}
    </select>
  {/if}

  <span class="pg-entity-score">{(state.span.score * 100).toFixed(0)}%</span>

  {#if state.allowlisted}
    <span class="pg-entity-dismiss" aria-hidden="true"></span>
  {:else}
    <button
      type="button"
      class="pg-entity-dismiss"
      title="Not PII"
      aria-label="Mark as not PII"
      onclick={(e) => onDismissClick(index, e.currentTarget as HTMLElement)}>×</button
    >
  {/if}
</div>
