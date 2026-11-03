import { cleanup, render } from '@testing-library/svelte';
import { writable, type Writable } from 'svelte/store';
import ProtectionStatusCard from '../../../src/popup/components/ProtectionStatusCard.svelte';
import type { ResourceSummary } from '../../../src/popup/popup-resource-summary';
import type { StatusPill } from '../../../src/popup/popup-model';
import type { ComposerMatchState } from '../../../src/shared/protocol/message-types';
import { pill } from '../../components-support/fixtures';

interface Props {
  enabled: Writable<boolean>;
  wasmStatus: Writable<StatusPill>;
  nerStatus: Writable<StatusPill>;
  cpuFallback: Writable<boolean>;
  resourceSummary: Writable<ResourceSummary | null>;
  composerMatch: Writable<ComposerMatchState | null>;
  lastStatusError: Writable<string | null>;
}

function renderCard(overrides: Partial<Props> = {}) {
  const props: Props = {
    enabled: writable(true),
    wasmStatus: writable(pill('ready')),
    nerStatus: writable(pill('ready', 'ok')),
    cpuFallback: writable(false),
    resourceSummary: writable(null),
    composerMatch: writable(null),
    lastStatusError: writable(null),
    ...overrides,
  };
  return { ...render(ProtectionStatusCard, { props } as never), props };
}

describe('ProtectionStatusCard.svelte', () => {
  afterEach(cleanup);

  test('renders the three status pills from their stores', () => {
    const screen = renderCard({
      enabled: writable(false),
      wasmStatus: writable(pill('ready')),
      nerStatus: writable(pill('error', 'danger')),
    });
    const text = screen.getByLabelText('System status').textContent ?? '';
    expect(text).toContain('off');
    expect(text).toContain('error');
    expect(text).toContain('ready');
  });

  test('shows the resource summary when the store provides one', () => {
    const screen = renderCard({
      resourceSummary: writable({
        tone: 'warning',
        title: 'Local AI is running on CPU',
        detail: 'WebGPU was not used. Detection may be slower than usual.',
      } satisfies ResourceSummary),
    });
    const summary = screen.getByRole('status', { name: 'Local AI resource status' });
    expect(summary.textContent).toContain('Local AI is running on CPU');
    expect(summary.getAttribute('data-tone')).toBe('warning');
    expect(screen.queryByText('Running on CPU fallback.')).toBeNull();
  });

  test('falls back to the CPU-fallback note when there is no summary', () => {
    const screen = renderCard({ cpuFallback: writable(true) });
    expect(screen.getByText('Running on CPU fallback.')).toBeTruthy();
  });

  test('explains a generic composer match quietly', () => {
    const screen = renderCard({
      composerMatch: writable('generic' as ComposerMatchState),
    });
    expect(
      screen
        .getAllByRole('note')
        .some((n) => n.textContent?.replace(/\s+/g, ' ').includes('Pastes are still reviewed')),
    ).toBe(true);
  });

  test('surfaces why a status read failed', () => {
    const screen = renderCard({
      lastStatusError: writable('System compatibility could not be read: background unreachable'),
    });
    expect(
      screen
        .getAllByRole('note')
        .some((n) => n.textContent?.includes('System compatibility could not be read')),
    ).toBe(true);
  });
});
