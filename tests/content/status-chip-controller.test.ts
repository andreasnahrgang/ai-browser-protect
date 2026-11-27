import { createStatusChipController } from '../../src/content/status-chip-controller';
import { DEFAULT_SETTINGS } from '../../src/shared/constants';
import { buildSystemCheckResult } from '../../src/shared/system-check-storage';

const mockUpdate = jest.fn();
const mockShow = jest.fn();

jest.mock('../../src/ui/page-status-chip/page-status-chip', () => ({
  PageStatusChip: jest.fn().mockImplementation(() => ({ update: mockUpdate })),
}));
jest.mock('../../src/ui/critical-local-ai-modal/critical-local-ai-modal', () => ({
  CriticalLocalAiModal: jest.fn().mockImplementation(() => ({ show: mockShow })),
}));
jest.mock('../../src/shared/page-protection-status', () => ({
  derivePageProtectionStatus: jest.fn(() => ({
    reason: 'protected',
    message: { title: 'Protected', detail: 'ok' },
  })),
  shouldSuppressPageChip: jest.fn(() => false),
}));
jest.mock('../../src/content/page-indicator', () => ({
  showIndicator: jest.fn(),
  INIT_FAILURE_INDICATOR_MS: 8000,
}));
jest.mock('../../src/content/critical-local-ai-modal-status', () => ({
  shouldShowCriticalLocalAiModal: jest.fn(() => false),
}));

const { PageStatusChip } = jest.requireMock('../../src/ui/page-status-chip/page-status-chip');
const { CriticalLocalAiModal } = jest.requireMock('../../src/ui/critical-local-ai-modal/critical-local-ai-modal');
const { shouldShowCriticalLocalAiModal } = jest.requireMock('../../src/content/critical-local-ai-modal-status');

function setup(hasInput = true) {
  const settings = { ...DEFAULT_SETTINGS };
  const controller = createStatusChipController({
    getSettings: () => settings,
    hasAdapterInput: () => hasInput,
  });
  controller.createChip('dark');
  return { controller, settings };
}

describe('status chip controller', () => {
  beforeEach(() => jest.clearAllMocks());

  test('creates the chip and refreshes it', () => {
    const { controller } = setup();

    controller.refresh();

    expect(PageStatusChip).toHaveBeenCalledWith('dark');
    expect(mockUpdate).toHaveBeenCalledWith('protected', expect.objectContaining({ title: 'Protected' }));
  });

  test('records adapter composer lookup and probes without a paste', () => {
    const { controller } = setup();

    controller.probeComposer();

    expect(controller.composerMatch()).toBe('adapter');
    expect(mockUpdate).toHaveBeenCalled();
  });

  test('marks a fail-closed paste as blocked', () => {
    const { controller } = setup();

    controller.markPasteBlocked();

    expect(mockUpdate).toHaveBeenCalled();
  });

  test('stores system status and refreshes the chip', () => {
    const { controller } = setup();
    const status = buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100);

    controller.setSystemStatus(status);

    expect(controller.systemStatus()).toBe(status);
    expect(mockUpdate).toHaveBeenCalled();
  });

  test('loads system status from the background', async () => {
    const { controller } = setup();
    const status = buildSystemCheckResult({ browserMemoryGb: 32, webGpu: 'available' }, 100);
    (globalThis as any).chrome = {
      runtime: {
        sendMessage: jest.fn().mockResolvedValue({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: status }),
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      },
    };

    await controller.refreshSystemStatusFromBackground();

    expect(controller.systemStatus()).toEqual(status);
    expect(mockUpdate).toHaveBeenCalled();
  });

  test('shows the critical Local AI modal when the background says so', async () => {
    const { controller } = setup();
    const status = buildSystemCheckResult({ browserMemoryGb: 1, webGpu: 'unavailable' }, 100);
    shouldShowCriticalLocalAiModal.mockReturnValue(true);
    (globalThis as any).chrome = {
      runtime: {
        sendMessage: jest.fn().mockResolvedValue({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: status }),
        getURL: jest.fn((path: string) => `chrome-extension://test/${path}`),
      },
    };

    await controller.maybeShowCriticalLocalAiModal();

    expect(CriticalLocalAiModal).toHaveBeenCalled();
    expect(mockShow).toHaveBeenCalled();
  });
});
