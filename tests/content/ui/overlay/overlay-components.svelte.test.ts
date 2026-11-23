import { jest } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import type { PiiSpan } from '../../../../src/shared/protocol/message-types';
import type { SpanState } from '../../../../src/content/ui/overlay/overlay-model';
import ConfidenceSlider from '../../../../src/content/ui/overlay/components/ConfidenceSlider.svelte';
import DismissMenu from '../../../../src/content/ui/overlay/components/DismissMenu.svelte';
import EntityRow from '../../../../src/content/ui/overlay/components/EntityRow.svelte';
import HighlightedText from '../../../../src/content/ui/overlay/components/HighlightedText.svelte';
import ManualSpanRow from '../../../../src/content/ui/overlay/components/ManualSpanRow.svelte';
import MarkOverlay from '../../../../src/content/ui/overlay/components/MarkOverlay.svelte';
import OverlayHeader from '../../../../src/content/ui/overlay/components/OverlayHeader.svelte';
import PreviewBlock from '../../../../src/content/ui/overlay/components/PreviewBlock.svelte';
import TextTabs from '../../../../src/content/ui/overlay/components/TextTabs.svelte';

afterEach(cleanup);

function span(overrides: Partial<PiiSpan> = {}): PiiSpan {
  return {
    start: 0,
    end: 3,
    entity_type: 'PERSON',
    score: 0.9,
    text: 'Ada',
    source: 'ner',
    ...overrides,
  };
}

function spanState(overrides: Partial<SpanState> = {}): SpanState {
  return {
    span: span(),
    enabled: true,
    entityType: 'PERSON',
    manualOverride: false,
    allowlisted: false,
    ...overrides,
  };
}

describe('OverlayHeader.svelte', () => {
  test('pluralizes the count and omits timing when none was measured', () => {
    const { getByRole } = render(OverlayHeader, {
      props: { totalCount: 1, onClose: jest.fn() },
    });
    const header = getByRole('banner');
    expect(header.textContent?.replace(/\s+/g, ' ')).toContain('1 item found');
    expect(header.textContent).not.toContain('detection took');
  });

  test('reports the detection duration and closes through the cancel button', async () => {
    const onClose = jest.fn();
    const { getByRole } = render(OverlayHeader, {
      props: { totalCount: 2, timingMs: 42, onClose },
    });
    const header = getByRole('banner');
    expect(header.textContent?.replace(/\s+/g, ' ')).toContain('2 items found');
    expect(header.textContent?.replace(/\s+/g, ' ')).toContain('detection took 42 ms');

    await fireEvent.click(getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('names a pattern-only scan so it does not read as a complete one', () => {
    const { getByRole } = render(OverlayHeader, {
      props: {
        totalCount: 1,
        degradedNote: 'Local AI failed — pattern detection only',
        onClose: jest.fn(),
      },
    });

    expect(getByRole('banner').textContent).toContain('Local AI failed — pattern detection only');
  });
});

describe('TextTabs.svelte', () => {
  const props = {
    highlightedHtml: 'Hello <span class="pg-highlight">Ada</span>',
    previewText: 'Hello <span class="pg-highlight">[PERSON_1]</span>',
    replacedCount: 1,
  };

  test('starts on the original text and switches to the preview', async () => {
    const { container, getByRole } = render(TextTabs, { props });
    expect(getByRole('button', { name: 'Original' }).className).toContain('pg-tab-active');
    expect(container.querySelector('#pg-original')).toBeTruthy();

    await fireEvent.click(getByRole('button', { name: /Replaced/ }));
    expect(container.querySelector('#pg-preview')?.textContent).toContain('[PERSON_1]');
    expect(getByRole('button', { name: /Replaced/ }).className).toContain('pg-tab-active');

    await fireEvent.click(getByRole('button', { name: 'Original' }));
    expect(container.querySelector('#pg-original')?.textContent).toContain('Ada');
  });

  test('renders the enabled count in the replaced tab badge', () => {
    const { getByRole } = render(TextTabs, { props: { ...props, replacedCount: 3 } });
    expect(getByRole('button', { name: /Replaced/ }).textContent).toContain('3');
  });
});

describe('ConfidenceSlider.svelte', () => {
  test('renders the current threshold and reports slider input as a ratio', async () => {
    const onChange = jest.fn();
    const { getByRole, getByText } = render(ConfidenceSlider, {
      props: { value: 0.5, onChange },
    });
    expect(getByText('50%')).toBeTruthy();

    await fireEvent.input(getByRole('slider', { name: 'Min. confidence' }), {
      target: { value: '42' },
    });
    expect(onChange).toHaveBeenCalledWith(0.42);
  });
});

describe('HighlightedText.svelte', () => {
  test('reports the highlighted span index that was clicked', async () => {
    const onToggleSpan = jest.fn();
    const { container } = render(HighlightedText, {
      props: {
        html: 'Hello <span data-pg-span-index="2">Ada</span>!',
        id: 'pg-original',
        onToggleSpan,
      },
    });

    await fireEvent.click(container.querySelector('[data-pg-span-index="2"]') as HTMLElement);
    expect(onToggleSpan).toHaveBeenCalledWith(2);
  });

  test('ignores clicks outside a highlighted span and works without a handler', async () => {
    const onToggleSpan = jest.fn();
    const { container } = render(HighlightedText, {
      props: { html: 'Plain <span>text</span>', onToggleSpan },
    });
    await fireEvent.click(container.querySelector('.pg-original-text') as HTMLElement);
    expect(onToggleSpan).not.toHaveBeenCalled();

    const bare = render(HighlightedText, {
      props: { html: '<span data-pg-span-index="1">Ada</span>' },
    });
    await fireEvent.click(bare.container.querySelector('[data-pg-span-index="1"]') as HTMLElement);
  });
});

describe('PreviewBlock.svelte', () => {
  test('renders the preview markup under the requested id', () => {
    const { container } = render(PreviewBlock, {
      props: { text: 'Hello <span>[PERSON_1]</span>', id: 'pg-preview' },
    });
    const preview = container.querySelector('#pg-preview');
    expect(preview?.querySelector('span')?.textContent).toBe('[PERSON_1]');
  });
});

describe('ManualSpanRow.svelte', () => {
  test('truncates long values and removes the mark by index', async () => {
    const onRemove = jest.fn();
    const text = 'A very long manually marked value';
    const { getByTitle, getByText, getByRole } = render(ManualSpanRow, {
      props: {
        span: span({ text, source: 'manual' }),
        index: 3,
        onRemove,
      },
    });

    expect(getByTitle(text)).toBeTruthy();
    expect(getByText('manual')).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: 'Remove manual span' }));
    expect(onRemove).toHaveBeenCalledWith(3);
  });
});

describe('EntityRow.svelte', () => {
  const callbacks = () => ({
    onToggle: jest.fn(),
    onRetype: jest.fn(),
    onDismissClick: jest.fn(),
  });

  test('toggles, retypes and dismisses a detected span', async () => {
    const handlers = callbacks();
    const { getByRole, getByLabelText } = render(EntityRow, {
      props: {
        state: spanState(),
        index: 1,
        belowThreshold: false,
        ...handlers,
      },
    });

    const checkbox = getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    await fireEvent.click(checkbox);
    expect(handlers.onToggle).toHaveBeenCalledWith(1, false);

    await fireEvent.change(getByLabelText('Entity type'), {
      target: { value: 'EMAIL' },
    });
    expect(handlers.onRetype).toHaveBeenCalledWith(1, 'EMAIL');

    const dismiss = getByRole('button', { name: 'Mark as not PII' });
    await fireEvent.click(dismiss);
    expect(handlers.onDismissClick).toHaveBeenCalledWith(1, dismiss);
  });

  test('renders a rule-provided display label without changing the entity type', () => {
    const handlers = callbacks();
    const { getByText, getByLabelText } = render(EntityRow, {
      props: {
        state: spanState({
          span: span({ entity_type: 'PROJECT_CODE', display_label: 'Project code' }),
          entityType: 'PROJECT_CODE',
        }),
        index: 0,
        belowThreshold: false,
        ...handlers,
      },
    });

    expect(getByText('Project code')).toBeTruthy();
    expect((getByLabelText('Entity type') as HTMLSelectElement).value).toBe('PROJECT_CODE');
  });

  test('omits the label badge when the rule carries none', () => {
    const handlers = callbacks();
    const { container } = render(EntityRow, {
      props: { state: spanState(), index: 0, belowThreshold: false, ...handlers },
    });

    expect(container.querySelector('.pg-entity-label')).toBeNull();
  });

  test('ignores a select value outside the entity taxonomy', async () => {
    const handlers = callbacks();
    const { getByLabelText } = render(EntityRow, {
      props: { state: spanState(), index: 0, belowThreshold: false, ...handlers },
    });

    const select = getByLabelText('Entity type') as HTMLSelectElement;
    select.append(new Option('Not a type', 'NOT_A_TYPE'));
    select.value = 'NOT_A_TYPE';
    await fireEvent.change(select);

    expect(handlers.onRetype).not.toHaveBeenCalled();
  });

  test('marks low-confidence rows without disabling their controls', () => {
    const handlers = callbacks();
    const { container, getByRole } = render(EntityRow, {
      props: { state: spanState(), index: 0, belowThreshold: true, ...handlers },
    });

    const row = container.querySelector('.pg-entity-row') as HTMLElement;
    expect(row.className).toContain('pg-below-threshold');
    expect(getByRole('checkbox')).toBeTruthy();
  });

  test('renders an allowlisted span as a locked, dismiss-free row', () => {
    const handlers = callbacks();
    const { container, queryByRole, queryByLabelText, getByLabelText } = render(EntityRow, {
      props: {
        state: spanState({ enabled: false, allowlisted: true }),
        index: 0,
        belowThreshold: false,
        ...handlers,
      },
    });

    expect(queryByRole('checkbox')).toBeNull();
    expect(queryByLabelText('Mark as not PII')).toBeNull();
    expect((getByLabelText('Allowlisted') as HTMLSelectElement).disabled).toBe(true);
    expect((container.querySelector('.pg-entity-row') as HTMLElement).className).toContain(
      'pg-entity-row-allowlisted',
    );
  });
});

describe('DismissMenu.svelte', () => {
  function menuProps() {
    return {
      menu: {
        index: 0,
        spanText: 'Ada Lovelace',
        anchorRect: { top: 10, right: 200, bottom: 30, left: 100 },
      },
      shadowRoot: document.createElement('div').attachShadow({ mode: 'open' }),
      onChoose: jest.fn(),
      onClose: jest.fn(),
    };
  }

  test('reports each persistence choice', async () => {
    const props = menuProps();
    const { getByRole } = render(DismissMenu, { props: props as never });

    expect(getByRole('menu').textContent).toContain('Ada Lovelace');
    await fireEvent.click(getByRole('menuitem', { name: /Just this time/ }));
    expect(props.onChoose).toHaveBeenLastCalledWith('none');

    await fireEvent.click(getByRole('menuitem', { name: /Always allow this value/ }));
    expect(props.onChoose).toHaveBeenLastCalledWith('value');

    await fireEvent.click(getByRole('menuitem', { name: /Allow pattern/ }));
    expect(props.onChoose).toHaveBeenLastCalledWith('pattern');
  });

  test('closes on Escape and on an outside click', async () => {
    const props = menuProps();
    render(DismissMenu, { props: props as never });

    await fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(1);

    await fireEvent.mouseDown(document.body);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});

describe('MarkOverlay.svelte', () => {
  test('defaults to Address and adds the selected type for the snippet', async () => {
    const onAdd = jest.fn();
    const { getByRole } = render(MarkOverlay, {
      props: { snippet: 'Ada Lovelace', onCancel: jest.fn(), onAdd },
    });

    expect(getByRole('dialog', { name: 'Mark new PII' }).textContent).toContain('Ada Lovelace');
    expect(getByRole('button', { name: 'Add as Address' })).toBeTruthy();

    await fireEvent.click(getByRole('button', { name: 'Person' }));
    await fireEvent.click(getByRole('button', { name: 'Add as Person' }));
    expect(onAdd).toHaveBeenCalledWith('Ada Lovelace', 'PERSON');
  });

  test('cancels from both the close icon and the footer button', async () => {
    const onCancel = jest.fn();
    const { getByRole } = render(MarkOverlay, {
      props: { snippet: 'Ada', onCancel, onAdd: jest.fn() },
    });

    await fireEvent.click(getByRole('button', { name: 'Close' }));
    await fireEvent.click(getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
