import { isCustomContentHost, syncCustomSites } from '../../src/background/custom-sites';
import { loadSettings } from '../../src/shared/storage';

jest.mock('../../src/shared/storage', () => ({
  loadSettings: jest.fn(),
}));

const loadSettingsMock = loadSettings as jest.Mock;

describe('custom site registration', () => {
  let unregister: jest.Mock;
  let register: jest.Mock;
  let contains: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    unregister = jest.fn().mockResolvedValue(undefined);
    register = jest.fn().mockResolvedValue(undefined);
    contains = jest.fn(async ({ origins }: { origins: string[] }) => origins[0].includes('granted.example'));
    (globalThis as any).chrome = {
      scripting: {
        getRegisteredContentScripts: jest.fn().mockResolvedValue([
          { id: 'pg-custom-site-content-old.example' },
          { id: 'unrelated-script' },
        ]),
        unregisterContentScripts: unregister,
        registerContentScripts: register,
      },
      permissions: { contains },
    };
  });

  test('registers only granted policy hosts and removes stale scripts', async () => {
    loadSettingsMock.mockResolvedValue({
      customSites: ['granted.example', 'denied.example', 'chatgpt.com'],
    });

    await expect(syncCustomSites()).resolves.toEqual(['granted.example']);

    expect(unregister).toHaveBeenCalledWith({ ids: ['pg-custom-site-content-old.example'] });
    expect(register).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'pg-custom-site-content-granted.example',
        matches: ['https://granted.example/*'],
        js: ['content/content-script.js'],
      }),
      expect.objectContaining({
        id: 'pg-custom-site-page-granted.example',
        world: 'MAIN',
      }),
    ]);
    expect(isCustomContentHost('granted.example')).toBe(true);
    expect(isCustomContentHost('denied.example')).toBe(false);
  });

  test('unregisters without registering when no host is granted', async () => {
    loadSettingsMock.mockResolvedValue({ customSites: ['denied.example'] });

    await expect(syncCustomSites()).resolves.toEqual([]);
    expect(unregister).toHaveBeenCalled();
    expect(register).not.toHaveBeenCalled();
  });
});
