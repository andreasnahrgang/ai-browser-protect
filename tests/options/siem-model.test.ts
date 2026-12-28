import { get } from 'svelte/store';
import { createSiemModel } from '../../src/options/siem-model';

describe('options SIEM status model', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  test('loads metadata status through the background message', async () => {
    const status = {
      enabled: true,
      authMode: 'mtls' as const,
      endpointHost: 'siem.example',
      certPresent: true,
      certDaysLeft: 45,
      rotationWarning: false,
      spoolEntries: 1,
      spoolDropped: 0,
    };
    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({
      type: 'SIEM_STATUS',
      payload: { status },
    });
    const model = createSiemModel();

    await model.refreshSiemStatus();

    expect(chrome.runtime.sendMessage).toHaveBeenCalledWith({ type: 'GET_SIEM_STATUS' });
    expect(get(model.siemStatus)).toEqual(status);
    expect(get(model.siemError)).toBeNull();
  });

  test('surfaces an error payload and clears stale status', async () => {
    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({
      type: 'SIEM_STATUS',
      payload: { status: null, error: 'siem host config is invalid' },
    });
    const model = createSiemModel();

    await model.refreshSiemStatus();

    expect(get(model.siemStatus)).toBeNull();
    expect(get(model.siemError)).toBe('siem host config is invalid');
  });

  test('reports an unavailable response shape and transport failure', async () => {
    const model = createSiemModel();

    (chrome.runtime.sendMessage as jest.Mock).mockResolvedValue({});
    await model.refreshSiemStatus();
    expect(get(model.siemError)).toBe('SIEM status is unavailable.');

    (chrome.runtime.sendMessage as jest.Mock).mockRejectedValue(new Error('port closed'));
    await model.refreshSiemStatus();
    expect(get(model.siemError)).toBe('port closed');
  });
});
