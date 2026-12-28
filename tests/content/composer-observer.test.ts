/** @jest-environment jsdom */

import { ComposerObserver } from '../../src/content/composer-observer';

const EVENTS = ['input', 'beforeinput', 'compositionstart', 'compositionend'] as const;

function mount(tag: 'textarea' | 'div'): HTMLElement {
  document.body.replaceChildren();
  const element = document.createElement(tag);
  // jsdom does not reflect `contentEditable`; the attribute is the real state.
  if (tag === 'div') element.setAttribute('contenteditable', 'true');
  document.body.append(element);
  return element;
}

function type(element: HTMLElement, text: string, eventName: string = 'input'): void {
  if (element.tagName === 'TEXTAREA' || element.tagName === 'INPUT') {
    (element as HTMLTextAreaElement).value = text;
  } else {
    element.textContent = text;
  }
  element.dispatchEvent(new Event(eventName, { bubbles: true }));
}

describe('ComposerObserver', () => {
  let observer: ComposerObserver;

  beforeEach(() => {
    jest.clearAllMocks();
    observer = new ComposerObserver();
  });

  afterEach(() => {
    observer.stop();
  });

  it('snapshots a textarea from a capture-phase input event', () => {
    const textarea = mount('textarea') as HTMLTextAreaElement;
    observer.start();

    type(textarea, 'Hallo Welt');

    const snapshot = observer.getSnapshot();
    expect(snapshot).toMatchObject({
      text: 'Hallo Welt',
      hash: observer.hash('Hallo Welt'),
      length: 10,
      generation: 1,
      dirty: true,
    });
    expect(snapshot?.at).toEqual(expect.any(Number));
  });

  it('snapshots a contenteditable host', () => {
    const editor = mount('div');
    observer.start();

    type(editor, 'Getippte PII');

    expect(observer.getSnapshot()?.text).toBe('Getippte PII');
    expect(observer.getSnapshot()?.dirty).toBe(true);
  });

  it('does not advance the generation when the text is unchanged', () => {
    const textarea = mount('textarea');
    observer.start();

    type(textarea, 'gleich');
    const first = observer.getSnapshot();
    type(textarea, 'gleich');

    expect(observer.getSnapshot()).toBe(first);
  });

  it('captures the final text of an IME composition on compositionend', () => {
    const editor = mount('div');
    observer.start();

    editor.dispatchEvent(new Event('compositionstart', { bubbles: true }));
    type(editor, 'zeli', 'compositionend');

    expect(observer.getSnapshot()?.text).toBe('zeli');
  });

  it('clears dirty on markReviewed and re-dirties on the next change', () => {
    const textarea = mount('textarea');
    observer.start();

    type(textarea, 'geprüft');
    observer.markReviewed(observer.getSnapshot()!.hash);
    expect(observer.getSnapshot()?.dirty).toBe(false);

    type(textarea, 'geprüft und neu');
    expect(observer.getSnapshot()?.dirty).toBe(true);
  });

  it('keeps dirty when markReviewed carries an older hash', () => {
    const textarea = mount('textarea');
    observer.start();

    type(textarea, 'alt');
    const oldHash = observer.getSnapshot()!.hash;
    type(textarea, 'alt plus');

    observer.markReviewed(oldHash);

    expect(observer.getSnapshot()?.dirty).toBe(true);
  });

  it('suppresses the dirty flag for its own replacement', () => {
    const textarea = mount('textarea');
    observer.start();

    type(textarea, 'Hallo Max Mustermann');
    observer.markReviewed(observer.getSnapshot()!.hash);

    const generation = observer.getSnapshot()!.generation;
    observer.suppressNext(generation);
    type(textarea, 'Hallo [PERSON_1]');

    expect(observer.getSnapshot()).toMatchObject({
      text: 'Hallo [PERSON_1]',
      generation: generation + 1,
      dirty: false,
    });
  });

  it('ignores a suppression for a stale generation', () => {
    const textarea = mount('textarea');
    observer.start();

    type(textarea, 'eins');
    observer.suppressNext(observer.getSnapshot()!.generation - 1);
    type(textarea, 'zwei');

    expect(observer.getSnapshot()?.dirty).toBe(true);
  });

  it('subscribes to all four events in the capture phase', () => {
    const add = jest.spyOn(window, 'addEventListener');

    observer.start();

    for (const type_ of EVENTS) {
      expect(add).toHaveBeenCalledWith(type_, expect.any(Function), true);
    }
    expect(add).toHaveBeenCalledTimes(EVENTS.length);
  });

  it('removes every listener with the same handler and drops the snapshot', () => {
    const textarea = mount('textarea');
    const add = jest.spyOn(window, 'addEventListener');
    const remove = jest.spyOn(window, 'removeEventListener');

    observer.start();
    type(textarea, 'geheim');
    observer.stop();

    expect(observer.getSnapshot()).toBeNull();
    for (const type_ of EVENTS) {
      const registration = add.mock.calls.find(([name, , capture]) => name === type_ && capture === true);
      expect(registration).toBeDefined();
      expect(remove).toHaveBeenCalledWith(type_, registration![1], true);
    }

    type(textarea, 'nach stop');
    expect(observer.getSnapshot()).toBeNull();
  });

  it('starts observing empty again after a restart', () => {
    const textarea = mount('textarea');
    observer.start();
    type(textarea, 'vorher');
    observer.stop();

    observer.start();
    expect(observer.getSnapshot()).toBeNull();

    type(textarea, 'nachher');
    expect(observer.getSnapshot()).toMatchObject({ text: 'nachher', generation: 1 });
  });

  it('does not add duplicate listeners when start is called twice', () => {
    const add = jest.spyOn(window, 'addEventListener');

    observer.start();
    observer.start();

    expect(add).toHaveBeenCalledTimes(EVENTS.length);
  });

  it('reads only the composer the injected resolver names', () => {
    const textarea = mount('textarea');
    const elsewhere = document.createElement('span');
    document.body.append(elsewhere);
    const resolved = new ComposerObserver({ resolveComposer: () => textarea });
    observer = resolved;
    resolved.start();

    type(elsewhere, 'ignored');
    expect(resolved.getSnapshot()?.text).toBe('');

    type(textarea, 'echt');
    expect(resolved.getSnapshot()?.text).toBe('echt');
  });

  it('stays idle when the resolver finds no composer', () => {
    const editor = mount('div');
    const unresolved = new ComposerObserver({ resolveComposer: () => null });
    observer = unresolved;
    unresolved.start();

    type(editor, 'kein Ziel');

    expect(unresolved.getSnapshot()).toBeNull();
  });

  it('does not observe a programmatic value change without an input event', () => {
    const textarea = mount('textarea') as HTMLTextAreaElement;
    observer.start();
    textarea.value = 'direkt gesetzt';

    expect(observer.getSnapshot()).toBeNull();
  });

  it('notifies subscribers with each new snapshot and its generation', () => {
    const textarea = mount('textarea');
    const seen: Array<[string, number]> = [];
    observer.subscribe((snapshot) => seen.push([snapshot.text, snapshot.generation]));
    observer.start();

    type(textarea, 'eins');
    type(textarea, 'eins');
    type(textarea, 'zwei');

    expect(seen).toEqual([
      ['eins', 1],
      ['zwei', 2],
    ]);
  });

  it('stops notifying after unsubscribe', () => {
    const textarea = mount('textarea');
    const seen: string[] = [];
    const unsubscribe = observer.subscribe((snapshot) => seen.push(snapshot.text));
    observer.start();

    type(textarea, 'vorher');
    unsubscribe();
    type(textarea, 'nachher');

    expect(seen).toEqual(['vorher']);
  });

  it('notifies no subscriber after stop and resumes after a restart', () => {
    const textarea = mount('textarea');
    const seen: string[] = [];
    observer.subscribe((snapshot) => seen.push(snapshot.text));
    observer.start();

    type(textarea, 'vor stopp');
    observer.stop();
    type(textarea, 'nach stopp');
    expect(seen).toEqual(['vor stopp']);

    observer.start();
    type(textarea, 'wieder da');
    expect(seen).toEqual(['vor stopp', 'wieder da']);
  });

  it('keeps observing when a subscriber throws', () => {
    const textarea = mount('textarea');
    const seen: string[] = [];
    observer.subscribe(() => {
      throw new Error('subscriber exploded');
    });
    observer.subscribe((snapshot) => seen.push(snapshot.text));
    observer.start();

    expect(() => type(textarea, 'robust')).not.toThrow();
    expect(seen).toEqual(['robust']);
  });

  it('touches neither storage nor the runtime', () => {
    const textarea = mount('textarea');
    observer.start();

    type(textarea, 'max@example.com');

    expect(chrome.storage.local.set).not.toHaveBeenCalled();
    expect(chrome.storage.session.set).not.toHaveBeenCalled();
    expect(chrome.runtime.sendMessage).not.toHaveBeenCalled();
  });

  it('hashes deterministically with FNV-1a', () => {
    expect(observer.hash('')).toBe('811c9dc5');
    expect(observer.hash('a')).toBe('e40c292c');
    expect(observer.hash('Hallo Welt')).toHaveLength(8);
    expect(observer.hash('Hallo Welt')).toBe(observer.hash('Hallo Welt'));
  });
});
