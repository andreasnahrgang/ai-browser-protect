<script lang="ts">
  import { ENTITY_TYPES, type EntityType } from '../../../shared/message-types';
  import type { OverlayModel, TableCellView } from '../overlay-model';

  let { model }: { model: OverlayModel } = $props();

  // svelte-ignore state_referenced_locally
  const { tableView } = model;

  const STATUS_LABEL: Record<string, string> = {
    partial: 'not fully checked',
    skipped: 'not checked',
  };

  function cellLabel(cell: TableCellView): string {
    return `row ${cell.row + 1}, column ${cell.col + 1}`;
  }

  function onToggleCell(cell: TableCellView, enabled: boolean) {
    model.toggleCell(cell.row, cell.col, enabled);
  }

  function onRetypeCell(cell: TableCellView, type: EntityType) {
    model.retypeCell(cell.row, cell.col, type);
  }

  function onDismissCell(cell: TableCellView, anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    model.openDismissMenuCell(cell.row, cell.col, {
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
    });
  }
</script>

{#if $tableView}
  <article class="pg-card pg-table-card">
    <div class="pg-card-head">
      <span class="pg-card-title">Table</span>
      <span class="pg-card-badge">
        {#if $tableView.fullyChecked}
          {$tableView.rows} × {$tableView.cols}, all cells checked
        {:else}
          {$tableView.uncheckedCount} cell{$tableView.uncheckedCount === 1 ? '' : 's'} not
          fully checked
        {/if}
      </span>
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div
      class="pg-table-scroll"
      role="region"
      aria-label="Pasted table"
      tabindex="0"
    >
      <table class="pg-table" aria-label="Pasted table">
        <caption class="pg-visually-hidden">
          Pasted table. Every cell is reviewed like a single finding: accept,
          retype or dismiss. Cells marked "not fully checked" were only
          partially scanned, so they are never presented as clean.
        </caption>
        <tbody>
          {#each $tableView.grid as line, r (r)}
            <tr>
              {#each line as cell (cell.col)}
                {#if !cell.covered}
                  <td
                    rowspan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
                    colspan={cell.colSpan > 1 ? cell.colSpan : undefined}
                    class={[
                      'pg-table-cell',
                      `pg-table-cell-status-${cell.status}`,
                      cell.decision !== 'none' && `pg-table-cell-${cell.decision}`,
                    ]}
                    data-pg-cell={`${cell.row}:${cell.col}`}
                    data-pg-cell-status={cell.status}
                  >
                    {#if cell.status !== 'complete'}
                      <span class={['pg-table-status', `pg-table-status-${cell.status}`]}>
                        {STATUS_LABEL[cell.status]}
                      </span>
                    {/if}

                    <span class="pg-table-cell-text" title={cell.text}>{cell.text}</span>

                    {#if cell.spanIndices.length > 0}
                      <div class="pg-table-cell-actions">
                        <label
                          class="pg-entity-checkbox"
                          title={cell.lockedCount > 0
                            ? `${cell.lockedCount} finding(s) locked by company policy`
                            : 'Include this cell'}
                        >
                          <!-- A cell with a policy-locked finding stays selected (mixed). -->
                          <input
                            type="checkbox"
                            checked={cell.decision !== 'rejected'}
                            disabled={cell.lockedCount === cell.spanIndices.length}
                            aria-label={`Accept findings in ${cellLabel(cell)}`}
                            onchange={(e) => onToggleCell(cell, e.currentTarget.checked)}
                          />
                        </label>

                        {#if cell.entityType}
                          <select
                            class="pg-entity-type pg-pill-{cell.entityType.toLowerCase()}"
                            aria-label={`Entity type in ${cellLabel(cell)}`}
                            value={cell.entityType}
                            disabled={cell.lockedCount === cell.spanIndices.length}
                            onchange={(e) =>
                              onRetypeCell(cell, e.currentTarget.value as EntityType)}
                          >
                            {#each ENTITY_TYPES as t (t)}
                              <option value={t}>{t}</option>
                            {/each}
                          </select>
                        {:else}
                          <select class="pg-entity-type" disabled aria-label="Mixed entity types">
                            <option>mixed</option>
                          </select>
                        {/if}

                        {#if cell.spanIndices.length > 1}
                          <span class="pg-entity-score">{cell.spanIndices.length}</span>
                        {/if}

                        <button
                          type="button"
                          class="pg-entity-dismiss"
                          title="Not PII"
                          aria-label={`Mark ${cellLabel(cell)} as not PII`}
                          disabled={cell.lockedCount === cell.spanIndices.length}
                          onclick={(e) => onDismissCell(cell, e.currentTarget as HTMLElement)}
                        >×</button>
                      </div>
                    {/if}
                  </td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </article>
{/if}
