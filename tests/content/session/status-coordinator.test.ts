/**
 * @jest-environment jsdom
 */

import type {
  NerStatus,
  SystemCompatibilityStatus,
} from '../../../src/shared/protocol/message-types';
import type { Settings } from '../../../src/shared/protocol/settings-types';

import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';
import { LOCAL_AI_ACTIVITY_HEARTBEAT_MS } from '../../../src/shared/local-ai/activity-window';
import { StatusCoordinator } from '../../../src/content/session/status-coordinator';
import type { PageStatusChip } from '../../../src/content/ui/page-status-chip/page-status-chip';
import { sendMessageTyped } from '../../../src/shared/protocol/runtime-transport';

const mockSendRuntimeMessage = jest.fn();
const mockModalShow = jest.fn();
let mockModalHandlers:
  { onDismiss: () => Promise<void>; onOpenSettings: () => Promise<void> } | undefined;
let mockModalTheme: unknown;

jest.mock('../../../src/shared/protocol/runtime-transport', () => ({
  ...jest.requireActual('../../../src/shared/protocol/runtime-transport'),
  sendMessageTyped: jest.fn(),
  sendRuntimeMessageBestEffort: (...args: unknown[]) => mockSendRuntimeMessage(...args),
}));

jest.mock('../../../src/content/ui/critical-local-ai-modal', () => ({
  CriticalLocalAiModal: class {
    constructor(theme: unknown, handlers: typeof mockModalHandlers) {
      mockModalTheme = theme;
      mockModalHandlers = handlers;
    }
    show = mockModalShow;
  },
}));

const mockedSendMessage = sendMessageTyped as jest.Mock;

function status(overrides: Partial<SystemCompatibilityStatus> = {}): SystemCompatibilityStatus {
  return {
    schemaVersion: 1,
    policyVersion: 2,
    checkedAt: 1,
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

function criticalStatus(): SystemCompatibilityStatus {
  return status({
    tier: 'critical',
    localAiState: 'off-low-memory-auto',
    criticalModal: 'pending',
    runtimeState: 'ready',
  });
}

function readyNer(overrides: Partial<NerStatus> = {}): NerStatus {
  return { mode: 'transformers', state: 'ready', device: 'wasm', ...overrides };
}

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

function chip(): PageStatusChip & { update: jest.Mock } {
  return { update: jest.fn() } as unknown as PageStatusChip & { update: jest.Mock };
}

// The activation path reads compatibility once and hands the result to both
// consumers; these keep each test on one flow without re-reading.
async function showCriticalModal(coordinator: StatusCoordinator): Promise<void> {
  await coordinator.maybeShowCriticalLocalAiModal(await coordinator.readSystemStatus());
}

async function refreshFromBackground(coordinator: StatusCoordinator): Promise<void> {
  await coordinator.readSystemStatus();
  await coordinator.refreshSystemStatus();
}

describe('StatusCoordinator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockModalHandlers = undefined;
    mockModalTheme = undefined;
    mockedSendMessage.mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('supported-page visibility', () => {
    test('does not report a visible page while protection is off', () => {
      const coordinator = new StatusCoordinator({
        getSettings: () => settings({ enabled: false }),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.reportSupportedPageVisibility(true);

      expect(mockSendRuntimeMessage).not.toHaveBeenCalled();
    });

    test('reports a hidden page even with protection off', () => {
      const coordinator = new StatusCoordinator({
        getSettings: () => settings({ enabled: false }),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.reportSupportedPageVisibility(false);

      expect(mockSendRuntimeMessage).toHaveBeenCalledWith({
        type: 'SUPPORTED_PAGE_ACTIVITY',
        payload: { visible: false },
      });
    });

    test('throttles repeated visible reports until the interval elapses', () => {
      const start = 1_700_000_000_000;
      let now = start;
      jest.spyOn(Date, 'now').mockImplementation(() => now);
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.reportSupportedPageVisibility(true);
      now += LOCAL_AI_ACTIVITY_HEARTBEAT_MS - 1;
      coordinator.reportSupportedPageVisibility(true);
      now += 2;
      coordinator.reportSupportedPageVisibility(true);

      expect(mockSendRuntimeMessage).toHaveBeenCalledTimes(2);
    });

    test('force-reports a visible page regardless of the throttle window', () => {
      jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.reportSupportedPageVisibility(true);
      coordinator.reportSupportedPageVisibility(true, true);

      expect(mockSendRuntimeMessage).toHaveBeenCalledTimes(2);
    });

    test('reports user activity only while the document is visible', () => {
      let visibility: DocumentVisibilityState = 'hidden';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibility,
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.reportUserActivity();
      expect(mockSendRuntimeMessage).not.toHaveBeenCalled();

      visibility = 'visible';
      coordinator.reportCurrentDocumentVisibility();

      expect(mockSendRuntimeMessage).toHaveBeenCalledWith({
        type: 'SUPPORTED_PAGE_ACTIVITY',
        payload: { visible: true },
      });
    });

    test('reports visibility changes and bypasses the throttle', () => {
      let visibility: DocumentVisibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibility,
      });
      jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.reportCurrentDocumentVisibility();
      visibility = 'hidden';
      coordinator.reportCurrentDocumentVisibility();

      expect(mockSendRuntimeMessage).toHaveBeenNthCalledWith(1, {
        type: 'SUPPORTED_PAGE_ACTIVITY',
        payload: { visible: true },
      });
      expect(mockSendRuntimeMessage).toHaveBeenNthCalledWith(2, {
        type: 'SUPPORTED_PAGE_ACTIVITY',
        payload: { visible: false },
      });
    });

    test('installs activity listeners once and reports through them', () => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
      const windowListeners = new Map<string, EventListener>();
      const documentListeners = new Map<string, EventListener>();
      jest.spyOn(window, 'addEventListener').mockImplementation((type, listener) => {
        windowListeners.set(type, listener as EventListener);
      });
      jest.spyOn(document, 'addEventListener').mockImplementation((type, listener) => {
        documentListeners.set(type, listener as EventListener);
      });
      let now = 1_700_000_000_000;
      jest.spyOn(Date, 'now').mockImplementation(() => now);
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      coordinator.startActivityHeartbeat();
      coordinator.startActivityHeartbeat();

      expect(window.addEventListener).toHaveBeenCalledTimes(9);
      expect([
        'pointermove',
        'pointerdown',
        'keydown',
        'scroll',
        'touchstart',
        'paste',
        'focus',
        'blur',
        'pagehide',
      ]).toEqual(expect.arrayContaining([...windowListeners.keys()]));
      expect(documentListeners.has('visibilitychange')).toBe(true);
      expect(mockSendRuntimeMessage).toHaveBeenCalledTimes(1);

      mockSendRuntimeMessage.mockClear();
      now += LOCAL_AI_ACTIVITY_HEARTBEAT_MS;
      windowListeners.get('pointermove')!(new Event('pointermove'));
      windowListeners.get('blur')!(new Event('blur'));
      windowListeners.get('pagehide')!(new Event('pagehide'));
      documentListeners.get('visibilitychange')!(new Event('visibilitychange'));

      expect(mockSendRuntimeMessage.mock.calls.map(([message]) => message.payload)).toEqual([
        { visible: true },
        { visible: false },
        { visible: false },
        { visible: true },
      ]);
    });
  });

  describe('critical Local AI modal', () => {
    test('ignores background errors', async () => {
      mockedSendMessage.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      await showCriticalModal(coordinator);

      expect(mockModalShow).not.toHaveBeenCalled();
    });

    test('ignores statuses that do not require the modal', async () => {
      mockedSendMessage.mockResolvedValueOnce({
        type: 'SYSTEM_COMPATIBILITY_STATUS',
        payload: status(),
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      await showCriticalModal(coordinator);

      expect(mockModalShow).not.toHaveBeenCalled();
    });

    test('shows the modal with the current theme and routes both actions', async () => {
      mockedSendMessage.mockResolvedValueOnce({
        type: 'SYSTEM_COMPATIBILITY_STATUS',
        payload: criticalStatus(),
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings({ theme: 'dark' }),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      await showCriticalModal(coordinator);

      expect(mockModalTheme).toBe('dark');
      expect(mockModalShow).toHaveBeenCalledTimes(1);
      await mockModalHandlers!.onDismiss();
      expect(mockedSendMessage).toHaveBeenCalledWith({ type: 'DISMISS_CRITICAL_LOCAL_AI_MODAL' });
      await mockModalHandlers!.onOpenSettings();
      expect(mockedSendMessage).toHaveBeenCalledWith({
        type: 'OPEN_OPTIONS_PAGE',
        payload: { url: 'chrome-extension://test/options/options.html' },
      });
    });

    test('logs a modal failure only in debug mode', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockedSendMessage.mockResolvedValue({
        type: 'SYSTEM_COMPATIBILITY_STATUS',
        payload: criticalStatus(),
      });
      mockModalShow.mockImplementationOnce(() => {
        throw new Error('cannot render');
      });

      const debugCoordinator = new StatusCoordinator({
        getSettings: () => settings({ debug: true }),
        getChip: () => null,
        showIndicator: jest.fn(),
      });
      await showCriticalModal(debugCoordinator);
      expect(warn).toHaveBeenCalledWith(
        '[PG:content] Failed to show Local AI resource modal',
        expect.any(Error),
      );

      warn.mockClear();
      const quietCoordinator = new StatusCoordinator({
        getSettings: () => settings({ debug: false }),
        getChip: () => null,
        showIndicator: jest.fn(),
      });
      await showCriticalModal(quietCoordinator);
      expect(warn).not.toHaveBeenCalled();
    });

    test('an unanswered status read opens no modal and raises no warning', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      mockedSendMessage.mockRejectedValueOnce(new Error('background unavailable'));

      const coordinator = new StatusCoordinator({
        getSettings: () => settings({ debug: true }),
        getChip: () => null,
        showIndicator: jest.fn(),
      });
      await showCriticalModal(coordinator);

      expect(mockModalShow).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('composer lookup reporting', () => {
    test('warns and falls back to the indicator when no chip can speak', () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const showIndicator = jest.fn();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator,
      });

      coordinator.reportComposerLookup('none');

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('No message box found'));
      expect(showIndicator).toHaveBeenCalledWith(
        expect.stringContaining('could not find this page’s message box'),
        StatusCoordinator.INIT_FAILURE_INDICATOR_MS,
      );
      expect(coordinator.getComposerMatch()).toBe('none');
    });

    test('leaves the warning to the chip when one exists', () => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      const showIndicator = jest.fn();
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator,
      });

      coordinator.reportComposerLookup('none');

      expect(showIndicator).not.toHaveBeenCalled();
      expect(statusChip.update).toHaveBeenCalledWith(
        'composer-not-found',
        expect.objectContaining({ title: 'Message box not recognized' }),
      );
    });

    test('refreshes the chip only when the verdict changes', () => {
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      coordinator.reportComposerLookup('adapter');
      coordinator.reportComposerLookup('adapter');
      expect(statusChip.update).toHaveBeenCalledTimes(1);

      coordinator.reportComposerLookup('generic');
      expect(statusChip.update).toHaveBeenCalledTimes(2);
      expect(coordinator.getComposerMatch()).toBe('generic');
    });

    test('adopts system-check records pushed from elsewhere', () => {
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      coordinator.handleSystemStatusRecord(status({ tier: 'warning' }));

      expect(coordinator.getLastSystemStatus()).toEqual(
        expect.objectContaining({ tier: 'warning' }),
      );
      expect(statusChip.update).toHaveBeenCalledWith(
        'low-memory-warning',
        expect.objectContaining({ title: 'Local AI may be resource-intensive' }),
      );
    });

    test('clears the cached status and the chip reason for an empty record', () => {
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      coordinator.handleSystemStatusRecord(status());
      coordinator.handleSystemStatusRecord(null);

      expect(coordinator.getLastSystemStatus()).toBeNull();
      expect(statusChip.update).toHaveBeenLastCalledWith(null, undefined);
    });

    test('does nothing without a chip', () => {
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => null,
        showIndicator: jest.fn(),
      });

      expect(() => coordinator.handleSystemStatusRecord(status())).not.toThrow();
    });
  });

  describe('background status refresh', () => {
    test('adopts the system status and probes the recorded NER status', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return {
            type: 'SYSTEM_COMPATIBILITY_STATUS',
            payload: status({ runtimeState: 'ready' }),
          };
        }
        return { type: 'NER_STATUS', payload: readyNer() };
      });
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      await refreshFromBackground(coordinator);

      expect(mockedSendMessage).toHaveBeenCalledWith({ type: 'GET_CACHED_NER_STATUS' });
      expect(statusChip.update).toHaveBeenLastCalledWith(
        'running-on-cpu',
        expect.objectContaining({ title: 'Local AI is running on CPU' }),
      );
    });

    test('uses the recorded status instead of booting the offscreen runtime', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return {
            type: 'SYSTEM_COMPATIBILITY_STATUS',
            payload: status({ localAiState: 'off-user-choice' }),
          };
        }
        return { type: 'NER_STATUS', payload: readyNer() };
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => chip(),
        showIndicator: jest.fn(),
      });

      await refreshFromBackground(coordinator);

      const probed = mockedSendMessage.mock.calls.map(([message]) => message.type);
      expect(probed).toContain('GET_CACHED_NER_STATUS');
      // The live read opens the detection document, so a chip refresh must
      // never reach for it.
      expect(probed).not.toContain('GET_NER_STATUS');
    });

    test('probes NER when the low-memory override keeps Local AI enabled', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return {
            type: 'SYSTEM_COMPATIBILITY_STATUS',
            payload: status({ localAiState: 'enabled-low-memory-override', runtimeState: 'ready' }),
          };
        }
        return { type: 'NER_STATUS', payload: readyNer() };
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => chip(),
        showIndicator: jest.fn(),
      });

      await refreshFromBackground(coordinator);

      expect(mockedSendMessage).toHaveBeenCalledWith({ type: 'GET_CACHED_NER_STATUS' });
    });

    test('a stale ready status does not outrank the recorded load failure', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return {
            type: 'SYSTEM_COMPATIBILITY_STATUS',
            payload: status({ localAiState: 'off-load-failure', runtimeState: 'ready' }),
          };
        }
        return { type: 'NER_STATUS', payload: readyNer() };
      });
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      await refreshFromBackground(coordinator);

      expect(statusChip.update).toHaveBeenLastCalledWith(
        'model-failed',
        expect.objectContaining({ title: 'Local AI model failed to load' }),
      );
    });

    test('keeps the previous chip state when the system status reply is an error', async () => {
      mockedSendMessage.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      await refreshFromBackground(coordinator);

      expect(coordinator.getLastSystemStatus()).toBeNull();
      expect(statusChip.update).toHaveBeenCalledWith(null, undefined);
    });

    test('ignores NER probe errors and unreachable backgrounds', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return {
            type: 'SYSTEM_COMPATIBILITY_STATUS',
            payload: status({ runtimeState: 'ready' }),
          };
        }
        throw new Error('offscreen unavailable');
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => chip(),
        showIndicator: jest.fn(),
      });

      await expect(refreshFromBackground(coordinator)).resolves.toBeUndefined();
      expect(coordinator.getLastSystemStatus()).toEqual(
        expect.objectContaining({ runtimeState: 'ready' }),
      );

      mockedSendMessage.mockReset();
      mockedSendMessage.mockRejectedValueOnce(new Error('background gone'));
      await expect(refreshFromBackground(coordinator)).resolves.toBeUndefined();
    });

    test('ignores an error reply from the NER probe', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return {
            type: 'SYSTEM_COMPATIBILITY_STATUS',
            payload: status({ runtimeState: 'ready' }),
          };
        }
        return { ok: false, error: 'not ready' };
      });
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      await refreshFromBackground(coordinator);

      expect(statusChip.update).toHaveBeenLastCalledWith(null, undefined);
    });

    test('keeps a record adopted while the status read was in flight', async () => {
      let resolveRead: (value: unknown) => void = () => undefined;
      let readStarted: () => void = () => undefined;
      const started = new Promise<void>((resolve) => {
        readStarted = resolve;
      });
      const reply = new Promise((resolve) => {
        resolveRead = resolve;
      });
      mockedSendMessage.mockImplementation(({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          readStarted();
          return reply;
        }
        return Promise.resolve({ type: 'NER_STATUS', payload: readyNer() });
      });
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => chip(),
        showIndicator: jest.fn(),
      });

      const read = coordinator.readSystemStatus();
      await started;
      coordinator.handleSystemStatusRecord(status({ localAiState: 'off-low-memory-auto' }));
      resolveRead({ type: 'SYSTEM_COMPATIBILITY_STATUS', payload: status() });
      await read;
      await coordinator.refreshSystemStatus();

      expect(coordinator.getLastSystemStatus()).toEqual(
        expect.objectContaining({ localAiState: 'off-low-memory-auto' }),
      );
    });

    test('one compatibility read feeds both the modal decision and the chip', async () => {
      mockedSendMessage.mockImplementation(async ({ type }: { type: string }) => {
        if (type === 'GET_SYSTEM_COMPATIBILITY_STATUS') {
          return { type: 'SYSTEM_COMPATIBILITY_STATUS', payload: criticalStatus() };
        }
        return { type: 'NER_STATUS', payload: readyNer() };
      });
      const statusChip = chip();
      const coordinator = new StatusCoordinator({
        getSettings: () => settings(),
        getChip: () => statusChip,
        showIndicator: jest.fn(),
      });

      const read = await coordinator.readSystemStatus();
      await coordinator.maybeShowCriticalLocalAiModal(read);
      await coordinator.refreshSystemStatus();

      const compatReads = mockedSendMessage.mock.calls.filter(
        ([message]) => message.type === 'GET_SYSTEM_COMPATIBILITY_STATUS',
      );
      expect(compatReads).toHaveLength(1);
      expect(mockModalShow).toHaveBeenCalledTimes(1);
      expect(coordinator.getLastSystemStatus()).toEqual(criticalStatus());
      expect(statusChip.update).toHaveBeenCalled();
    });
  });
});
