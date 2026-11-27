import { writable, type Writable } from 'svelte/store';

export type TabId = 'protect' | 'detect' | 'test' | 'settings';
export type TabDefinition = { id: TabId; label: string };

export type NavigationModel = { activeTab: Writable<TabId>; setActiveTab: (tab: TabId) => void };

export const tabs: TabDefinition[] = [
  { id: 'protect', label: 'Protect' },
  { id: 'detect', label: 'Detect' },
  { id: 'test', label: 'Test' },
  { id: 'settings', label: 'Settings' },
];

export function createNavigationModel(): NavigationModel {
  const activeTab = writable<TabId>('protect');
  return { activeTab, setActiveTab: activeTab.set };
}
