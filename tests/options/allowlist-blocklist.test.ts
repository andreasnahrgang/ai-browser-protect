import { get } from 'svelte/store';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { BlocklistEntry, Settings } from '../../src/shared/message-types';
import { createAllowlistModel } from '../../src/options/allowlist-model';
import { createBlocklistModel } from '../../src/options/blocklist-model';

function makeSettings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, allowlist: [], blocklist: [], ...overrides };
}

function setup(settings: Settings = makeSettings()) {
  let current = settings;
  const saveAndBroadcast = jest.fn(async (partial: Partial<Settings>) => {
    current = { ...current, ...partial };
  });
  const deps = { getSettings: () => current, saveAndBroadcast };
  return {
    allowlist: createAllowlistModel(deps),
    blocklist: createBlocklistModel(deps),
    saveAndBroadcast,
    getSettings: () => current,
  };
}

describe('options allowlist and blocklist models', () => {
  test('refuses an allowlist entry that conflicts with the blocklist', async () => {
    const blocklistEntry: BlocklistEntry = {
      pattern: 'secret',
      scope: 'PERSON',
      addedAt: 1,
      source: 'manual',
    };
    const h = setup(makeSettings({ blocklist: [blocklistEntry] }));

    await expect(h.allowlist.addAllowlistEntry('secret')).resolves.toBe(false);
    expect(get(h.allowlist.allowlistError)).toContain('blocklist');
    expect(h.saveAndBroadcast).not.toHaveBeenCalled();
  });

  test('adds and removes allowlist entries', async () => {
    const h = setup();
    await expect(h.allowlist.addAllowlistEntry('  example.test  ')).resolves.toBe(true);

    expect(h.saveAndBroadcast).toHaveBeenCalledWith({
      allowlist: [expect.objectContaining({ pattern: 'example.test', source: 'manual' })],
    });

    await h.allowlist.removeAllowlistEntry(0);
    expect(h.saveAndBroadcast).toHaveBeenLastCalledWith({ allowlist: [] });
  });

  test('refuses a blocklist entry that conflicts with the allowlist', async () => {
    const h = setup(makeSettings({
      allowlist: [{ pattern: 'public.test', scope: 'any', addedAt: 1, source: 'manual' }],
    }));

    await expect(h.blocklist.addBlocklistEntry('public.test', 'PERSON')).resolves.toBe(false);
    expect(get(h.blocklist.blocklistError)).toContain('allowlist');
    expect(h.saveAndBroadcast).not.toHaveBeenCalled();
  });

  test('updates the category of a blocklist entry', async () => {
    const h = setup(makeSettings({
      blocklist: [{
        pattern: 'secret',
        scope: 'PERSON',
        addedAt: 1,
        source: 'manual',
      }],
    }));

    await h.blocklist.updateBlocklistCategory(0, 'ORGANIZATION');

    expect(h.saveAndBroadcast).toHaveBeenCalledWith({
      blocklist: [expect.objectContaining({ scope: 'ORGANIZATION' })],
    });
  });
});
