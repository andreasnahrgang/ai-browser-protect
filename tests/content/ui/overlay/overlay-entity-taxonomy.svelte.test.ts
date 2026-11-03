import { jest } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { ENTITY_TYPES, type EntityType } from '../../../../src/shared/protocol/entity-types';
import EntityRow from '../../../../src/content/ui/overlay/components/EntityRow.svelte';
import MarkOverlay from '../../../../src/content/ui/overlay/components/MarkOverlay.svelte';
import type { SpanState } from '../../../../src/content/ui/overlay/overlay-model';

/**
 * The retyping select and the manual-marking control must both span the
 * canonical taxonomy — a type the pipeline can emit but the overlay cannot
 * offer would be silently unassignable.
 */
function renderedLabel(type: EntityType): string {
  const lower = type.toLowerCase().replace(/_/g, ' ');
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

const COMMON_TYPES: readonly EntityType[] = [
  'PERSON',
  'EMAIL',
  'PHONE',
  'ADDRESS',
  'ORGANIZATION',
  'CREDIT_CARD',
];

function markTypeLabels(container: HTMLElement): (string | undefined)[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.pg-mark-type-btn')).map((button) =>
    button.textContent?.trim(),
  );
}

afterEach(cleanup);

describe('overlay entity taxonomy', () => {
  test('the detected-retyping select offers every entity type in order', () => {
    const state: SpanState = {
      span: {
        start: 0,
        end: 3,
        entity_type: 'PERSON',
        score: 0.9,
        text: 'Ada',
        source: 'ner',
      },
      enabled: true,
      entityType: 'PERSON',
      manualOverride: false,
      allowlisted: false,
    };

    const { container } = render(EntityRow as never, {
      props: {
        state,
        index: 0,
        belowThreshold: false,
        onToggle: jest.fn(),
        onRetype: jest.fn(),
        onDismissClick: jest.fn(),
      } as never,
    });

    const options = Array.from(container.querySelectorAll<HTMLOptionElement>('option')).map(
      (option) => option.value,
    );
    expect(options).toEqual([...ENTITY_TYPES]);
  });

  test('the manual-marking control offers the full taxonomy once expanded', async () => {
    const { container } = render(MarkOverlay as never, {
      props: { snippet: 'Ada', onCancel: jest.fn(), onAdd: jest.fn() } as never,
    });

    expect(markTypeLabels(container)).toEqual(COMMON_TYPES.map(renderedLabel));

    const more = container.querySelector<HTMLButtonElement>('.pg-mark-more');
    expect(more?.textContent).toContain(`${ENTITY_TYPES.length - COMMON_TYPES.length} more types`);
    await fireEvent.click(more as HTMLButtonElement);

    expect(markTypeLabels(container).sort()).toEqual(ENTITY_TYPES.map(renderedLabel).sort());
  });
});
