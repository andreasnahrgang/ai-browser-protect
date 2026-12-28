import { createPasteFlow } from '../../src/content/paste-flow';
import type { Settings } from '../../src/shared/message-types';

const mockPasteOriginal = jest.fn();
const mockCancelActiveDetection = jest.fn();
const mockScanningStart = jest.fn();
const mockScanningStop = jest.fn();

jest.mock('../../src/content/paste-interceptor', () => ({
  PasteInterceptor: jest.fn().mockImplementation((_adapter, callbacks) => ({
    callbacks,
    start: jest.fn(),
    cancelActiveDetection: mockCancelActiveDetection,
    pasteOriginal: mockPasteOriginal,
  })),
}));
jest.mock('../../src/ui/scanning-indicator/scanning-indicator', () => ({
  ScanningIndicator: jest.fn().mockImplementation(() => ({
    start: mockScanningStart,
    stop: mockScanningStop,
  })),
}));
jest.mock('../../src/content/page-indicator', () => ({ showIndicator: jest.fn() }));

const { PasteInterceptor } = jest.requireMock('../../src/content/paste-interceptor');

function makeFlow() {
  const deps = {
    adapter: {} as never,
    getSettings: () => ({ theme: 'dark' } as Settings),
    onPiiDetected: jest.fn(),
    onTableDetected: jest.fn(),
    onComposerLookup: jest.fn(),
    waitForReady: jest.fn(async () => undefined),
    onBypassBlocked: jest.fn(),
    onBypassWarned: jest.fn(),
    onFailClosedBlocked: jest.fn(),
    onFileDropWarning: jest.fn(),
    onExplicitCancelDecision: jest.fn(async () => 'drop' as const),
  };
  const flow = createPasteFlow(deps);
  const callbacks = (PasteInterceptor as jest.Mock).mock.calls.at(-1)[1];
  return { flow, deps, callbacks };
}

describe('createPasteFlow', () => {
  beforeEach(() => jest.clearAllMocks());

  it('wires analysis and PII callbacks to the scanner and consumer', () => {
    const { deps, callbacks } = makeFlow();

    callbacks.onAnalyzing();
    expect(mockScanningStart).toHaveBeenCalled();

    callbacks.onPiiDetected('text', [], { totalMs: 1 });
    expect(mockScanningStop).toHaveBeenCalled();
    expect(deps.onPiiDetected).toHaveBeenCalledWith('text', [], { totalMs: 1 });
  });

  it('forwards bypass, fail-closed and cancel decisions', async () => {
    const { deps, callbacks } = makeFlow();

    callbacks.onBypassBlocked('ime');
    callbacks.onBypassWarned('drop');
    callbacks.onFailClosedBlocked();
    callbacks.onComposerLookup('exact');
    await callbacks.onExplicitCancelDecision();

    callbacks.onFileDropWarning(2);
    expect(deps.onBypassBlocked).toHaveBeenCalledWith('ime');
    expect(deps.onBypassWarned).toHaveBeenCalledWith('drop');
    expect(deps.onFailClosedBlocked).toHaveBeenCalled();
    expect(deps.onFileDropWarning).toHaveBeenCalledWith(2);
    expect(deps.onComposerLookup).toHaveBeenCalledWith('exact');
    expect(deps.onExplicitCancelDecision).toHaveBeenCalled();
  });

  it('pastes the original when no PII is found', () => {
    const { callbacks } = makeFlow();
    callbacks.onNoPii('hello');
    expect(mockPasteOriginal).toHaveBeenCalledWith('hello');
  });
});
