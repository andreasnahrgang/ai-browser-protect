import { derived, get, writable, type Readable, type Writable } from 'svelte/store';
import type { GroupName, Settings } from '../../shared/message-types';
import { GROUP_DEFAULT_ON, GROUP_NAMES } from '../../shared/category-groups';

export type DetectionCategoryId = GroupName;
export type DetectionCategory = {
  id: GroupName;
  label: string;
  description: string;
  enabled: boolean;
  defaultEnabled: boolean;
};

export type CategoriesModel = {
  categories: Writable<DetectionCategory[]>;
  enabledCount: Readable<number>;
  sensitivityMode: Writable<Settings['sensitivityMode']>;
  toggleCategory: (categoryId: GroupName) => void;
  setCategoryEnabled: (categoryId: GroupName, enabled: boolean) => Promise<void>;
  restoreDefaults: () => Promise<void>;
};

const CATEGORY_DESCRIPTIONS: Record<GroupName, string> = {
  Identity: 'Names, usernames',
  Contact: 'Email, phone, address',
  Financial: 'Cards, IBAN, accounts',
  Network: 'IP addresses',
  Location: 'Places and regions',
  Password: 'Secrets and keys',
  Organization: 'Companies and orgs',
  'Low-signal': 'URLs, dates, misc',
};

function categoriesFromSettings(settings: Settings): DetectionCategory[] {
  return GROUP_NAMES.map((group) => ({
    id: group,
    label: group,
    description: CATEGORY_DESCRIPTIONS[group],
    enabled: settings.groupsEnabled[group],
    defaultEnabled: GROUP_DEFAULT_ON[group],
  }));
}

export type CategoriesModelKit = {
  model: CategoriesModel;
  applySettings: (settings: Settings) => void;
};

export function createCategoriesModel(deps: {
  getSettings: () => Settings | null;
  saveAndBroadcast: (partial: Partial<Settings>) => Promise<void>;
}): CategoriesModelKit {
  const categories = writable<DetectionCategory[]>([]);
  const enabledCount = derived(categories, ($categories) => $categories.filter((category) => category.enabled).length);
  const sensitivityMode = writable<Settings['sensitivityMode']>('global');

  function applySettings(settings: Settings): void {
    categories.set(categoriesFromSettings(settings));
    sensitivityMode.set(settings.sensitivityMode);
  }

  function updateCategoryLocal(categoryId: GroupName, value: boolean): Record<GroupName, boolean> {
    const base = deps.getSettings()?.groupsEnabled ?? Object.fromEntries(GROUP_NAMES.map((group) => [group, GROUP_DEFAULT_ON[group]])) as Record<GroupName, boolean>;
    return { ...base, [categoryId]: value };
  }

  async function setCategoryEnabled(categoryId: GroupName, value: boolean): Promise<void> {
    await deps.saveAndBroadcast({ groupsEnabled: updateCategoryLocal(categoryId, value) });
  }

  const model: CategoriesModel = {
    categories,
    enabledCount,
    sensitivityMode,
    toggleCategory: (categoryId) => void setCategoryEnabled(categoryId, !(get(categories).find((category) => category.id === categoryId)?.enabled ?? false)),
    setCategoryEnabled,
    restoreDefaults: () => deps.saveAndBroadcast({ groupsEnabled: { ...GROUP_DEFAULT_ON } }),
  };

  return { model, applySettings };
}
