import { PasteInterceptor } from '../../src/content/paste-interceptor';

/**
 * Characterization tests for the IME composition bypass handling in
 * PasteInterceptor.handleBeforeInput. They pin the CURRENT behavior before
 * any refactor of the interceptor: composition-only gating, the block and
 * warn enforcement modes, and the 10-second IME warning throttle. The
 * handler is reached through a structural cast because it is private; the
 * events and adapter are fakes, so no DOM environment is needed.
 */

type FakeCompositionEvent = {
  inputType: string;
  composedPath: () => unknown[];
  target: unknown;
  preventDefault: jest.Mock;
  stopPropagation: jest.Mock;
};

function compositionEvent(inputType = 'insertCompositionText'): FakeCompositionEvent {
  const target = { fake: 'composer' };
  return {
    inputType,
    composedPath: () => [target],
    target,
    preventDefault: jest.fn(),
    stopPropagation: jest.fn(),
  };
}

function makeInterceptor() {
  const inputElement = { contains: () => true };
  const adapter = { getInputElement: () => inputElement };
  const callbacks = {
    onBypassBlocked: jest.fn(),
    onBypassWarned: jest.fn(),
  };
  const interceptor = new PasteInterceptor(
    adapter as unknown as ConstructorParameters<typeof PasteInterceptor>[0],
    callbacks as unknown as ConstructorParameters<typeof PasteInterceptor>[1],
  );
  const handleBeforeInput = (
    interceptor as unknown as { handleBeforeInput: (event: FakeCompositionEvent) => void }
  ).handleBeforeInput;
  return { interceptor, callbacks, handleBeforeInput };
}

describe('PasteInterceptor handleBeforeInput (characterization)', () => {
  test('blocks IME composition input in block mode', () => {
    const { interceptor, callbacks, handleBeforeInput } = makeInterceptor();
    interceptor.setEnforcementMode('block');
    const event = compositionEvent();

    handleBeforeInput(event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    expect(callbacks.onBypassBlocked).toHaveBeenCalledWith('ime');
    expect(callbacks.onBypassWarned).not.toHaveBeenCalled();
  });

  test('ignores non-composition input types even in block mode', () => {
    const { interceptor, callbacks, handleBeforeInput } = makeInterceptor();
    interceptor.setEnforcementMode('block');
    const event = compositionEvent('insertText');

    handleBeforeInput(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(event.stopPropagation).not.toHaveBeenCalled();
    expect(callbacks.onBypassBlocked).not.toHaveBeenCalled();
  });

  test('warns once per 10 seconds in warn mode and never blocks', () => {
    const { interceptor, callbacks, handleBeforeInput } = makeInterceptor();
    interceptor.setEnforcementMode('warn');

    const first = compositionEvent();
    handleBeforeInput(first);
    expect(callbacks.onBypassWarned).toHaveBeenCalledTimes(1);
    expect(first.preventDefault).not.toHaveBeenCalled();

    // characterization: the warning is throttled to one per 10 seconds.
    handleBeforeInput(compositionEvent());
    expect(callbacks.onBypassWarned).toHaveBeenCalledTimes(1);

    (interceptor as unknown as { lastImeWarningAt: number }).lastImeWarningAt =
      Date.now() - 10_001;
    handleBeforeInput(compositionEvent());
    expect(callbacks.onBypassWarned).toHaveBeenCalledTimes(2);
  });

  test('does nothing in assistive mode', () => {
    const { interceptor, callbacks, handleBeforeInput } = makeInterceptor();
    interceptor.setEnforcementMode('assistive');
    const event = compositionEvent();

    handleBeforeInput(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(callbacks.onBypassBlocked).not.toHaveBeenCalled();
    expect(callbacks.onBypassWarned).not.toHaveBeenCalled();
  });

  test('does nothing while disabled', () => {
    const { interceptor, callbacks, handleBeforeInput } = makeInterceptor();
    interceptor.setEnabled(false);
    interceptor.setEnforcementMode('block');
    const event = compositionEvent();

    handleBeforeInput(event);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(callbacks.onBypassBlocked).not.toHaveBeenCalled();
  });
});
