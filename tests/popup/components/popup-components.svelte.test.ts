import { jest } from '@jest/globals';
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { writable } from 'svelte/store';
import type { DetectionCategory, FeedbackCounts } from '../../../src/popup/view-models';
import type { GroupName } from '../../../src/shared/protocol/entity-types';
import { nerModelChoices } from '../../../src/shared/protocol/ner-catalog';
import CategoryChipsCard from '../../../src/popup/components/CategoryChipsCard.svelte';
import DetectTab from '../../../src/popup/components/DetectTab.svelte';
import DetectionRulesCard from '../../../src/popup/components/DetectionRulesCard.svelte';
import FeedbackCard from '../../../src/popup/components/FeedbackCard.svelte';
import IdentityVaultCard from '../../../src/popup/components/IdentityVaultCard.svelte';
import LegalCard from '../../../src/popup/components/LegalCard.svelte';
import MaintenanceCard from '../../../src/popup/components/MaintenanceCard.svelte';
import ProtectTab from '../../../src/popup/components/ProtectTab.svelte';
import SelfTestTab from '../../../src/popup/components/SelfTestTab.svelte';
import SettingsTab from '../../../src/popup/components/SettingsTab.svelte';
import SharedConfigCard from '../../../src/popup/components/SharedConfigCard.svelte';
import { pill } from '../../components-support/fixtures';

afterEach(cleanup);

function category(id: GroupName, enabled = true): DetectionCategory {
  return { id, label: id, description: `${id} data`, enabled, defaultEnabled: true };
}

function categoriesStore() {
  return writable([category('Identity'), category('Contact', false)]);
}

function protectionModel() {
  return {
    enabled: writable(true),
    wasmStatus: writable(pill('Loaded')),
    nerStatus: writable(pill('Ready')),
    cpuFallback: writable(false),
    resourceSummary: writable(null),
    composerMatch: writable(null),
    toggle: jest.fn(),
    setEnabled: jest.fn(),
  };
}

function categoriesModel() {
  const categories = categoriesStore();
  return {
    categories,
    enabledCount: writable(1),
    sensitivityMode: writable<'global' | 'individual'>('global'),
    toggleCategory: jest.fn(),
    setCategoryEnabled: jest.fn(),
    restoreDefaults: jest.fn(),
  };
}

function vaultModel() {
  return {
    vaultEnabled: writable(true),
    replacementMode: writable<'placeholder' | 'synthetic'>('placeholder'),
    savedIdentityCount: writable(2),
    clearConversationRecords: jest.fn(),
    openVaultOptions: jest.fn(),
    setVaultEnabled: jest.fn(),
    setDefaultReplacementMode: jest.fn(),
  };
}

describe('ProtectTab.svelte', () => {
  test('renders the protection cards and forwards maintenance actions', async () => {
    const categories = categoriesModel();
    const vault = vaultModel();
    const { getByRole, getByText } = render(ProtectTab, {
      props: {
        protection: protectionModel(),
        categories,
        vault,
        openPrivacyPolicy: jest.fn(),
        openTermsOfUse: jest.fn(),
        openImpressum: jest.fn(),
      } as never,
    });

    expect(getByText('Detection categories')).toBeTruthy();
    expect(getByRole('button', { name: /Identity/ })).toBeTruthy();
    expect(getByText('Identity vault')).toBeTruthy();

    await fireEvent.click(getByRole('button', { name: 'Restore defaults' }));
    expect(categories.restoreDefaults).toHaveBeenCalledTimes(1);

    await fireEvent.click(getByRole('button', { name: 'Clear mappings' }));
    expect(vault.clearConversationRecords).toHaveBeenCalledTimes(1);
  });
});

describe('DetectTab.svelte', () => {
  test('renders the rule list and reports a category toggle', async () => {
    const categories = categoriesModel();
    const { getByRole, getByText } = render(DetectTab, {
      props: { categories } as never,
    });

    expect(getByText('Detection rules')).toBeTruthy();
    expect(getByText('Shared rule state')).toBeTruthy();

    await fireEvent.click(getByRole('switch', { name: 'Identity detection rule' }));
    expect(categories.setCategoryEnabled).toHaveBeenCalledWith('Identity', false);
  });
});

describe('CategoryChipsCard.svelte', () => {
  test('shows the enabled ratio and toggles a category by id', async () => {
    const categories = categoriesStore();
    const toggleCategory = jest.fn();
    const { getByText, getByRole } = render(CategoryChipsCard, {
      props: { categories, enabledCount: writable(1), toggleCategory } as never,
    });

    expect(getByText('1/2')).toBeTruthy();
    const identity = getByRole('button', { name: /Identity/ });
    expect(identity.getAttribute('aria-pressed')).toBe('true');

    await fireEvent.click(identity);
    expect(toggleCategory).toHaveBeenCalledWith('Identity');
  });
});

describe('DetectionRulesCard.svelte', () => {
  test('names each toggle after its category', async () => {
    const setCategoryEnabled = jest.fn();
    const { getByRole, getByText } = render(DetectionRulesCard, {
      props: {
        categories: categoriesStore(),
        setCategoryEnabled,
      } as never,
    });

    expect(getByText('Identity data')).toBeTruthy();
    await fireEvent.click(getByRole('switch', { name: 'Contact detection rule' }));
    expect(setCategoryEnabled).toHaveBeenCalledWith('Contact', true);
  });
});

describe('FeedbackCard.svelte', () => {
  test('renders both feedback counters', () => {
    const counts = writable<FeedbackCounts>({ corrections: 4, allowlisted: 1 });
    const { getByText } = render(FeedbackCard, {
      props: { feedbackCounts: counts } as never,
    });
    expect(getByText('4')).toBeTruthy();
    expect(getByText('1')).toBeTruthy();
  });
});

describe('IdentityVaultCard.svelte', () => {
  test('renders vault controls and forwards each action', async () => {
    const vault = vaultModel();
    const { getByRole, getByText } = render(IdentityVaultCard, {
      props: vault as never,
    });

    expect(getByText('2 saved')).toBeTruthy();
    await fireEvent.click(getByRole('switch', { name: 'Cross-session vault' }));
    expect(vault.setVaultEnabled).toHaveBeenCalledWith(false);

    await fireEvent.click(getByRole('radio', { name: 'Synthetic' }));
    expect(vault.setDefaultReplacementMode).toHaveBeenCalledWith('synthetic');

    await fireEvent.click(getByRole('button', { name: /Manage vault/ }));
    expect(vault.openVaultOptions).toHaveBeenCalledTimes(1);
  });
});

describe('LegalCard.svelte', () => {
  test('opens each legal page and shows the limits disclaimer', async () => {
    const openPrivacyPolicy = jest.fn();
    const openTermsOfUse = jest.fn();
    const openImpressum = jest.fn();
    const { getByRole, getByText } = render(LegalCard, {
      props: { openPrivacyPolicy, openTermsOfUse, openImpressum },
    });

    expect(getByText(/can miss or mis-flag/)).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: /Privacy Policy/ }));
    await fireEvent.click(getByRole('button', { name: /Terms of Use/ }));
    await fireEvent.click(getByRole('button', { name: /Impressum/ }));

    expect(openPrivacyPolicy).toHaveBeenCalledTimes(1);
    expect(openTermsOfUse).toHaveBeenCalledTimes(1);
    expect(openImpressum).toHaveBeenCalledTimes(1);
  });
});

describe('MaintenanceCard.svelte', () => {
  test('forwards both maintenance actions', async () => {
    const restoreDefaults = jest.fn();
    const clearConversationRecords = jest.fn();
    const { getByRole } = render(MaintenanceCard, {
      props: { restoreDefaults, clearConversationRecords },
    });

    await fireEvent.click(getByRole('button', { name: 'Restore defaults' }));
    await fireEvent.click(getByRole('button', { name: 'Clear mappings' }));
    expect(restoreDefaults).toHaveBeenCalledTimes(1);
    expect(clearConversationRecords).toHaveBeenCalledTimes(1);
  });
});

describe('SharedConfigCard.svelte', () => {
  test('explains the shared rule state', () => {
    const { getByText } = render(SharedConfigCard);
    expect(getByText('Shared rule state')).toBeTruthy();
  });
});

describe('SelfTestTab.svelte', () => {
  function props() {
    return {
      testSample: writable(''),
      isRunning: writable(false),
      selfTestResult: writable(''),
      enabledCount: writable(2),
      feedbackCounts: writable<FeedbackCounts>({ corrections: 0, allowlisted: 0 }),
      runSelfTest: jest.fn(),
    };
  }

  test('disables detection until the sample has text, then runs it', async () => {
    const handlers = props();
    const { getByRole } = render(SelfTestTab, { props: handlers as never });

    const run = getByRole('button', { name: 'Run detection' }) as HTMLButtonElement;
    expect(run.disabled).toBe(true);

    await fireEvent.input(
      getByRole('textbox', { name: 'Sample text to test for sensitive data' }),
      {
        target: { value: 'Ada' },
      },
    );
    expect((getByRole('button', { name: 'Run detection' }) as HTMLButtonElement).disabled).toBe(
      false,
    );

    await fireEvent.click(getByRole('button', { name: 'Run detection' }));
    expect(handlers.runSelfTest).toHaveBeenCalledTimes(1);
  });

  test('renders results and the running state', () => {
    const handlers = props();
    handlers.selfTestResult.set('Found 1 PII span');
    handlers.isRunning.set(true);
    const { getByText, getByRole } = render(SelfTestTab, { props: handlers as never });

    expect(getByText('Found 1 PII span')).toBeTruthy();
    expect(getByRole('button', { name: 'Detecting…' })).toBeTruthy();
  });
});

describe('SettingsTab.svelte', () => {
  function props(overrides: Record<string, unknown> = {}) {
    return {
      sensitivity: writable(0.5),
      debug: writable(false),
      clipboardInterceptEnabled: writable(true),
      nerModel: writable('bardsai'),
      nerModelChoice: writable('bardsai:q4f16'),
      nerModelChoices: nerModelChoices(),
      sensitivityMode: writable<'global' | 'individual'>('global'),
      feedbackCounts: writable<FeedbackCounts>({ corrections: 3, allowlisted: 1 }),
      savedIdentityCount: writable(2),
      setGlobalSensitivity: jest.fn(),
      setDebug: jest.fn(),
      setClipboardInterceptEnabled: jest.fn(),
      setNerModelChoice: jest.fn(),
      openOptions: jest.fn(),
      openIssueReport: jest.fn(),
      openSecurityReport: jest.fn(),
      openPrivacySupport: jest.fn(),
      openPrivacyPolicy: jest.fn(),
      openTermsOfUse: jest.fn(),
      openImpressum: jest.fn(),
      clearFeedback: jest.fn(),
      clearConversationRecords: jest.fn(),
      ...overrides,
    };
  }

  test('renders the global sensitivity controls and forwards toggles', async () => {
    const handlers = props();
    const { getByRole, getByText } = render(SettingsTab, { props: handlers as never });

    expect(getByText('Detection')).toBeTruthy();
    expect(getByRole('slider', { name: 'Detection sensitivity' })).toBeTruthy();

    await fireEvent.click(getByRole('switch', { name: 'Intercept copy' }));
    expect(handlers.setClipboardInterceptEnabled).toHaveBeenCalledWith(false);

    await fireEvent.click(getByRole('switch', { name: 'Debug mode' }));
    expect(handlers.setDebug).toHaveBeenCalledWith(true);
  });

  test('explains individual sensitivity mode and opens the options page', async () => {
    const openOptions = jest.fn();
    const handlers = props({ sensitivityMode: writable('individual'), openOptions });
    const { getByText, getByRole } = render(SettingsTab, { props: handlers as never });

    expect(getByText(/Individual mode/)).toBeTruthy();
    await fireEvent.click(getByRole('button', { name: /Options/ }));
    expect(openOptions).toHaveBeenCalledTimes(1);
  });

  test('reports a model change through the catalog value', async () => {
    const setNerModelChoice = jest.fn();
    const choices = nerModelChoices();
    const handlers = props({ setNerModelChoice });
    const { getByRole } = render(SettingsTab, { props: handlers as never });

    await fireEvent.change(getByRole('combobox'), {
      target: { value: choices[choices.length - 1].value },
    });
    expect(setNerModelChoice).toHaveBeenCalledWith(choices[choices.length - 1].value);
  });
});
