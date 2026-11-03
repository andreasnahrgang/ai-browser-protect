import { jest } from '@jest/globals';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import type { SystemCompatibilityStatus } from '../../../src/shared/protocol/message-types';
import type { Settings } from '../../../src/shared/protocol/settings-types';

import type { IdentityRecord } from '../../../src/shared/persistence/identity-vault';
import type { LocalAiWarmupState } from '../../../src/options/options-model';
import { nerModelChoices } from '../../../src/shared/protocol/ner-catalog';
import AllowlistCard from '../../../src/options/components/AllowlistCard.svelte';
import BlocklistCard from '../../../src/options/components/BlocklistCard.svelte';
import CancelDetectionCard from '../../../src/options/components/CancelDetectionCard.svelte';
import CodeBlocksCard from '../../../src/options/components/CodeBlocksCard.svelte';
import DebugSystemCheckCard from '../../../src/options/components/DebugSystemCheckCard.svelte';
import PublicSupportCard from '../../../src/options/components/PublicSupportCard.svelte';
import SensitivityCard from '../../../src/options/components/SensitivityCard.svelte';
import SystemCompatibilityCard from '../../../src/options/components/SystemCompatibilityCard.svelte';
import VaultCard from '../../../src/options/components/VaultCard.svelte';

afterEach(cleanup);

function settingsStore(overrides: Partial<Settings> = {}) {
  return writable<Settings | null>({ ...DEFAULT_SETTINGS, ...overrides });
}

function status(overrides: Partial<SystemCompatibilityStatus> = {}): SystemCompatibilityStatus {
  return {
    schemaVersion: 1,
    policyVersion: 2,
    checkedAt: 0,
    browserMemoryGb: 16,
    webGpu: 'available',
    tier: 'ok',
    recommendation: 'none',
    notes: [],
    localAiState: 'enabled',
    runtimeState: 'not-loaded',
    criticalModal: 'none',
    lowMemoryOverride: false,
    ...overrides,
  };
}

function identityRecord(overrides: Partial<IdentityRecord> = {}): IdentityRecord {
  return {
    id: 'record-1',
    originalText: 'Ada Lovelace',
    normalizedKey: 'ada lovelace',
    entityType: 'PERSON',
    placeholder: '[PERSON_1]',
    syntheticValue: 'Jordan Park',
    replacementMode: 'synthetic',
    pinned: false,
    createdAt: 1,
    updatedAt: 1,
    lastSeenAt: Date.now() - 120_000,
    usageCount: 3,
    ...overrides,
  };
}

describe('SensitivityCard.svelte', () => {
  test('renders the global slider and reports the new sensitivity', async () => {
    const setGlobalSensitivity = jest.fn();
    const { getByRole } = render(SensitivityCard, {
      props: {
        settings: settingsStore(),
        groupNames: ['Identity', 'Contact'],
        setSensitivityMode: jest.fn(),
        setGlobalSensitivity,
        setGroupSensitivity: jest.fn(),
      } as never,
    });

    await fireEvent.input(getByRole('slider', { name: 'Global sensitivity' }), {
      target: { value: '70' },
    });
    expect(setGlobalSensitivity).toHaveBeenCalledWith(0.7);

    await fireEvent.click(getByRole('radio', { name: 'Individual' }));
  });

  test('renders per-group sliders in individual mode', async () => {
    const setGroupSensitivity = jest.fn();
    const { getByRole, getByText } = render(SensitivityCard, {
      props: {
        settings: settingsStore({
          sensitivityMode: 'individual',
          groupSensitivityPositions: { Identity: 0.6 },
        }),
        groupNames: ['Identity', 'Contact'],
        setSensitivityMode: jest.fn(),
        setGlobalSensitivity: jest.fn(),
        setGroupSensitivity,
      } as never,
    });

    expect(getByText(/Each category group has its own slider/)).toBeTruthy();
    await fireEvent.input(getByRole('slider', { name: 'Identity sensitivity' }), {
      target: { value: '35' },
    });
    expect(setGroupSensitivity).toHaveBeenCalledWith('Identity', 0.35);
  });
});

describe('AllowlistCard.svelte', () => {
  const entry = { pattern: 'acme-*', scope: 'any' as const, addedAt: 0, source: 'manual' as const };

  test('shows the empty state and submits new patterns', async () => {
    const addEntry = jest.fn(async () => ({ ok: true, value: undefined }));
    const { getByText, getByLabelText, getByRole } = render(AllowlistCard, {
      props: {
        settings: settingsStore(),
        addEntry,
        removeEntry: jest.fn(async () => ({ ok: true, value: undefined })),
      } as never,
    });

    expect(getByText('No entries yet.')).toBeTruthy();
    await fireEvent.input(getByLabelText('Allowlist pattern'), { target: { value: 'acme-*' } });
    await fireEvent.click(getByRole('button', { name: 'Add' }));
    expect(addEntry).toHaveBeenCalledWith('acme-*');
  });

  test('lists entries, surfaces add errors and removes rows', async () => {
    const removeEntry = jest.fn(async () => ({ ok: true, value: undefined }));
    const { getByRole, getByText, queryByText, getByLabelText } = render(AllowlistCard, {
      props: {
        settings: settingsStore({ allowlist: [entry] }),
        addEntry: jest.fn(async () => ({ ok: false, error: 'Already used by detection.' })),
        removeEntry,
      } as never,
    });

    expect(getByRole('table', { name: 'Allowlist entries' })).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: 'Remove acme-*' }));
    expect(removeEntry).toHaveBeenCalledWith(0);

    const input = getByLabelText('Allowlist pattern');
    await fireEvent.input(input, { target: { value: 'acme-*' } });
    await fireEvent.click(getByRole('button', { name: 'Add' }));

    expect(getByText('Already used by detection.')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');

    await fireEvent.input(input, { target: { value: 'a' } });
    expect(queryByText('Already used by detection.')).toBeNull();
  });
});

describe('BlocklistCard.svelte', () => {
  const entry = {
    pattern: 'Project Bluebird',
    scope: 'EMAIL' as const,
    addedAt: 0,
    source: 'manual' as const,
  };

  test('submits a pattern with the selected category', async () => {
    const addEntry = jest.fn(async () => ({ ok: true, value: undefined }));
    const { getByLabelText, getByRole } = render(BlocklistCard, {
      props: {
        settings: settingsStore(),
        addEntry,
        removeEntry: jest.fn(async () => ({ ok: true, value: undefined })),
        updateCategory: jest.fn(async () => ({ ok: true, value: undefined })),
      } as never,
    });

    await fireEvent.input(getByLabelText('Blocklist pattern'), {
      target: { value: 'Project X' },
    });
    await fireEvent.change(getByLabelText('Category'), { target: { value: 'EMAIL' } });
    await fireEvent.click(getByRole('button', { name: 'Add' }));
    expect(addEntry).toHaveBeenCalledWith('Project X', 'EMAIL');
  });

  test('lists entries and updates their category', async () => {
    const updateCategory = jest.fn(async () => ({ ok: true, value: undefined }));
    const removeEntry = jest.fn(async () => ({ ok: true, value: undefined }));
    const { getByRole, getByLabelText } = render(BlocklistCard, {
      props: {
        settings: settingsStore({ blocklist: [entry] }),
        addEntry: jest.fn(async () => ({ ok: true, value: undefined })),
        removeEntry,
        updateCategory,
      } as never,
    });

    await fireEvent.change(getByLabelText('Category for Project Bluebird'), {
      target: { value: 'PHONE' },
    });
    expect(updateCategory).toHaveBeenCalledWith(0, 'PHONE');

    await fireEvent.click(getByRole('button', { name: 'Remove Project Bluebird' }));
    expect(removeEntry).toHaveBeenCalledWith(0);
  });
  test('ignores a category value outside the entity taxonomy', async () => {
    const updateCategory = jest.fn();
    const { getByLabelText } = render(BlocklistCard, {
      props: {
        settings: settingsStore({ blocklist: [entry] }),
        error: writable<string | null>(null),
        addEntry: jest.fn(async () => true),
        removeEntry: jest.fn(),
        updateCategory,
        clearError: jest.fn(),
      } as never,
    });

    const select = getByLabelText('Category for Project Bluebird') as HTMLSelectElement;
    select.append(new Option('Not a type', 'NOT_A_TYPE'));
    select.value = 'NOT_A_TYPE';
    await fireEvent.change(select);

    expect(updateCategory).not.toHaveBeenCalled();
  });
});

describe('CancelDetectionCard.svelte', () => {
  test('reports the chosen cancel behavior', async () => {
    const setValue = jest.fn();
    const { getByLabelText } = render(CancelDetectionCard, {
      props: { settings: settingsStore({ cancelDetectionBehavior: 'ask' }), setValue } as never,
    });

    await fireEvent.change(getByLabelText('When canceling a scan'), {
      target: { value: 'drop' },
    });
    expect(setValue).toHaveBeenCalledWith('drop');
  });

  test('ignores a behavior value outside the union', async () => {
    const setValue = jest.fn();
    const { getByLabelText } = render(CancelDetectionCard, {
      props: { settings: settingsStore({ cancelDetectionBehavior: 'ask' }), setValue } as never,
    });

    const select = getByLabelText('When canceling a scan') as HTMLSelectElement;
    select.append(new Option('Bypass', 'bypass'));
    select.value = 'bypass';
    await fireEvent.change(select);

    expect(setValue).not.toHaveBeenCalled();
  });
});

describe('CodeBlocksCard.svelte', () => {
  test('reports the skip-code-blocks toggle', async () => {
    const setValue = jest.fn();
    const { getByRole } = render(CodeBlocksCard, {
      props: { settings: settingsStore({ skipCodeBlocks: false }), setValue } as never,
    });

    await fireEvent.click(getByRole('switch', { name: 'Skip code blocks' }));
    expect(setValue).toHaveBeenCalledWith(true);
  });
});

describe('PublicSupportCard.svelte', () => {
  test('links support and legal pages', () => {
    const { getByRole, getByText } = render(PublicSupportCard);

    expect(getByText('Privacy and support')).toBeTruthy();
    expect(getByRole('link', { name: 'Report issue' })).toBeTruthy();
    expect(getByRole('link', { name: 'Report security/privacy issue' })).toBeTruthy();
    expect(getByRole('link', { name: 'Privacy Policy' })).toBeTruthy();
  });
});

describe('DebugSystemCheckCard.svelte', () => {
  test('keeps the scenario controls hidden until debug mode is on', async () => {
    const setDebug = jest.fn();
    const { getByRole, queryByRole } = render(DebugSystemCheckCard, {
      props: {
        settings: settingsStore({ debug: false }),
        status: writable(null),
        setDebug,
        applyScenario: jest.fn(),
        clearOverride: jest.fn(),
      } as never,
    });

    expect(queryByRole('button', { name: /Clear & re-run/ })).toBeNull();
    await fireEvent.click(getByRole('checkbox', { name: /Debug mode/ }));
    expect(setDebug).toHaveBeenCalledWith(true);
  });

  test('applies a scenario and clears the override when debug is enabled', async () => {
    const applyScenario = jest.fn();
    const clearOverride = jest.fn();
    const { getByRole, getByText } = render(DebugSystemCheckCard, {
      props: {
        settings: settingsStore({ debug: true }),
        status: writable(status({ tier: 'warning' })),
        setDebug: jest.fn(),
        applyScenario,
        clearOverride,
      } as never,
    });

    expect(getByText('warning')).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: /Load failure/ }));
    expect(applyScenario).toHaveBeenCalledWith('load-failure');

    await fireEvent.click(getByRole('button', { name: /Clear & re-run/ }));
    expect(clearOverride).toHaveBeenCalledTimes(1);
  });
});

describe('SystemCompatibilityCard.svelte', () => {
  function props(overrides: Record<string, unknown> = {}) {
    return {
      settings: settingsStore(),
      status: writable<SystemCompatibilityStatus | null>(null),
      warmupState: writable<LocalAiWarmupState>('idle'),
      error: writable<string | null>(null),
      setLocalAiDetection: jest.fn(),
      retryLocalAi: jest.fn(),
      rerunSystemCheck: jest.fn(async () => undefined),
      setNerModelChoice: jest.fn(),
      setLocalAiUnloadTimeoutMs: jest.fn(),
      setKeepLocalAiLoadedWhileActive: jest.fn(),
      setAutoWarmLocalAiOnActiveSupportedPage: jest.fn(),
      ...overrides,
    };
  }

  test('shows the pending-check state and forwards explicit actions', async () => {
    const handlers = props();
    const { getByText, getByRole } = render(SystemCompatibilityCard, {
      props: handlers as never,
    });

    expect(getByText('Checking compatibility')).toBeTruthy();
    expect(
      getByText(
        'Compatibility check is pending. This check uses passive browser APIs only and does not load the Local AI model.',
      ),
    ).toBeTruthy();

    await fireEvent.click(getByRole('button', { name: 'Re-run system check' }));
    expect(handlers.rerunSystemCheck).toHaveBeenCalledTimes(1);
  });

  test('renders compatibility notes and reports control changes', async () => {
    const handlers = props({
      status: writable(status({ notes: ['WebGPU is available.'] })),
    });
    const choices = nerModelChoices();
    const { getByText, getByLabelText, getByRole } = render(SystemCompatibilityCard, {
      props: handlers as never,
    });

    expect(getByText('WebGPU is available.')).toBeTruthy();
    await fireEvent.click(getByRole('checkbox', { name: /Local AI detection/ }));
    expect(handlers.setLocalAiDetection).toHaveBeenCalledWith(false);

    await fireEvent.change(getByLabelText('Local AI model'), {
      target: { value: choices[choices.length - 1].value },
    });
    expect(handlers.setNerModelChoice).toHaveBeenCalledWith(choices[choices.length - 1].value);

    await fireEvent.change(getByLabelText('Unload after inactivity'), {
      target: { value: '600000' },
    });
    expect(handlers.setLocalAiUnloadTimeoutMs).toHaveBeenCalledWith(600000);
  });

  test('maps the session timeout and ignores values outside the offered choices', async () => {
    const handlers = props({ status: writable(status()) });
    const { getByLabelText } = render(SystemCompatibilityCard, {
      props: handlers as never,
    });
    const select = getByLabelText('Unload after inactivity') as HTMLSelectElement;

    await fireEvent.change(select, { target: { value: 'session' } });
    expect(handlers.setLocalAiUnloadTimeoutMs).toHaveBeenCalledWith(null);

    select.append(new Option('Bogus', 'bogus'));
    select.value = 'bogus';
    await fireEvent.change(select);
    expect(handlers.setLocalAiUnloadTimeoutMs).toHaveBeenCalledTimes(1);
  });

  test('surfaces a failed load with a retry path', async () => {
    const retryLocalAi = jest.fn();
    const handlers = props({
      status: writable(
        status({
          localAiState: 'off-load-failure',
          loadFailure: { message: 'Model file missing', at: 1 },
        }),
      ),
      warmupState: writable('failed'),
      retryLocalAi,
    });
    const { getByText, getByRole } = render(SystemCompatibilityCard, {
      props: handlers as never,
    });

    expect(getByText('Local AI failed to load')).toBeTruthy();
    expect(getByText('Model file missing')).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: 'Retry Local AI' }));
    expect(retryLocalAi).toHaveBeenCalledTimes(1);
  });

  test('labels Local AI as off when the user disabled it', () => {
    const { getByText } = render(SystemCompatibilityCard, {
      props: props({ settings: settingsStore({ nerProvider: 'off' }) }) as never,
    });
    expect(getByText('Local AI detection off')).toBeTruthy();
  });

  test('shows a failed action as an alert', () => {
    const { getByRole } = render(SystemCompatibilityCard, {
      props: props({
        error: writable('Could not reach the extension service. Reload the options page.'),
      }) as never,
    });
    expect(getByRole('alert').textContent).toContain('Could not reach the extension service');
  });
});

describe('VaultCard.svelte', () => {
  function props(overrides: Record<string, unknown> = {}) {
    return {
      settings: settingsStore(),
      records: writable<IdentityRecord[]>([]),
      setVaultEnabled: jest.fn(),
      setDefaultReplacementMode: jest.fn(),
      updateVaultRecord: jest.fn(async () => ({ ok: true, value: undefined })),
      removeVaultRecord: jest.fn(async () => ({ ok: true, value: undefined })),
      exportVault: jest.fn(),
      importVault: jest.fn(async () => ({ ok: true, value: { imported: 2 } })),
      clearUnpinned: jest.fn(async () => ({ ok: true, value: { removed: 1 } })),
      confirm: jest.fn(async () => true),
      ...overrides,
    };
  }

  test('shows the empty state and vault controls', async () => {
    const handlers = props();
    const { getByText, getByRole } = render(VaultCard, { props: handlers as never });

    expect(getByText(/The vault is empty/)).toBeTruthy();
    await fireEvent.click(getByRole('switch', { name: 'Cross-session vault' }));
    expect(handlers.setVaultEnabled).toHaveBeenCalledWith(false);

    await fireEvent.click(getByRole('radio', { name: 'Synthetic' }));
    expect(handlers.setDefaultReplacementMode).toHaveBeenCalledWith('synthetic');
  });

  test('edits, pins, removes and exports stored records', async () => {
    const handlers = props({ records: writable([identityRecord()]) });
    const { getByRole, getByLabelText } = render(VaultCard, { props: handlers as never });

    await fireEvent.change(getByLabelText('Synthetic replacement for Ada Lovelace'), {
      target: { value: 'Alex Doe' },
    });
    expect(handlers.updateVaultRecord).toHaveBeenCalledWith('record-1', {
      syntheticValue: 'Alex Doe',
    });

    await fireEvent.click(getByRole('button', { name: 'Pin record' }));
    expect(handlers.updateVaultRecord).toHaveBeenCalledWith('record-1', { pinned: true });

    await fireEvent.click(getByRole('button', { name: 'Remove Ada Lovelace' }));
    expect(handlers.removeVaultRecord).toHaveBeenCalledWith('record-1');

    await fireEvent.click(getByRole('button', { name: 'Export JSON' }));
    expect(handlers.exportVault).toHaveBeenCalledTimes(1);
  });

  test('reports a failed record removal', async () => {
    const handlers = props({
      records: writable([identityRecord()]),
      removeVaultRecord: jest.fn(async () => ({ ok: false, error: 'quota exceeded' })),
    });
    const { getByRole } = render(VaultCard, { props: handlers as never });

    await fireEvent.click(getByRole('button', { name: 'Remove Ada Lovelace' }));
    await waitFor(() => expect(getByRole('alert').textContent).toContain('quota exceeded'));
  });

  test('updates the replacement mode and ignores off-union values', async () => {
    const handlers = props({ records: writable([identityRecord()]) });
    const { getByLabelText } = render(VaultCard, { props: handlers as never });
    const select = getByLabelText('Replacement mode for Ada Lovelace') as HTMLSelectElement;

    await fireEvent.change(select, { target: { value: 'placeholder' } });
    expect(handlers.updateVaultRecord).toHaveBeenCalledWith('record-1', {
      replacementMode: 'placeholder',
    });

    select.append(new Option('Other', 'other'));
    select.value = 'other';
    await fireEvent.change(select);
    expect(handlers.updateVaultRecord).toHaveBeenCalledTimes(1);
  });

  test('imports a JSON file and reports the count', async () => {
    const importVault = jest.fn(async () => ({ ok: true, value: { imported: 2 } }));
    const handlers = props({ importVault });
    const { container, getByRole } = render(VaultCard, { props: handlers as never });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await fireEvent.change(fileInput, {
      target: { files: [new File(['{}'], 'vault.json', { type: 'application/json' })] },
    });

    expect(importVault).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(getByRole('status').textContent).toContain('Imported 2 record(s).'));
  });

  test('reports an import failure instead of a count', async () => {
    const importVault = jest.fn(async () => ({ ok: false, error: 'Invalid vault file.' }));
    const handlers = props({ importVault });
    const { container, getByRole } = render(VaultCard, { props: handlers as never });

    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    await fireEvent.change(fileInput, {
      target: { files: [new File(['{}'], 'vault.json', { type: 'application/json' })] },
    });

    await waitFor(() => expect(getByRole('alert').textContent).toContain('Invalid vault file.'));
  });

  test('clears unpinned records after confirmation and reports the count', async () => {
    const confirm = jest.fn(async () => true);
    const clearUnpinned = jest.fn(async () => ({ ok: true, value: { removed: 1 } }));
    const handlers = props({ records: writable([identityRecord()]), clearUnpinned, confirm });
    const { getByRole } = render(VaultCard, { props: handlers as never });

    await fireEvent.click(getByRole('button', { name: 'Clear unpinned' }));
    await waitFor(() => expect(clearUnpinned).toHaveBeenCalledTimes(1));
    expect(confirm).toHaveBeenCalledWith({
      title: 'Remove unpinned records?',
      body: 'Remove 1 unpinned record(s)? This cannot be undone.',
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
    });
    await waitFor(() => expect(getByRole('status').textContent).toContain('Removed 1 record(s).'));
  });

  test('leaves the vault untouched when the confirmation is declined', async () => {
    const clearUnpinned = jest.fn(async () => ({ ok: true, value: { removed: 1 } }));
    const handlers = props({
      records: writable([identityRecord()]),
      clearUnpinned,
      confirm: jest.fn(async () => false),
    });
    const { getByRole, queryByRole } = render(VaultCard, { props: handlers as never });

    await fireEvent.click(getByRole('button', { name: 'Clear unpinned' }));

    expect(clearUnpinned).not.toHaveBeenCalled();
    expect(queryByRole('status')).toBeNull();
  });
});
