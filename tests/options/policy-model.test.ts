import { get } from 'svelte/store';
import { createPolicyModel } from '../../src/options/policy-model';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import type { ManagedPolicyState } from '../../src/shared/managed-policy';

jest.mock('../../src/shared/storage', () => ({
  loadSettingsWithManaged: jest.fn(),
}));

const { loadSettingsWithManaged } = jest.requireMock('../../src/shared/storage');

describe('options policy model', () => {
  beforeEach(() => jest.clearAllMocks());

  test('refreshes effective settings and exposes the managed state', async () => {
    const effective = { ...DEFAULT_SETTINGS, minConfidence: 0.81, enabled: true };
    const managed: ManagedPolicyState = {
      active: true,
      locked: ['minConfidence'],
      policy: { minConfidence: 0.81 },
      errors: [],
    };
    loadSettingsWithManaged.mockResolvedValue({ settings: effective, managed });

    const applySettings = jest.fn();
    const model = createPolicyModel({ applySettings });

    await expect(model.refresh()).resolves.toEqual(effective);

    expect(applySettings).toHaveBeenCalledWith(effective);
    expect(get(model.managed)).toEqual(managed);
  });
});
