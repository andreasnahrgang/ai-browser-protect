/** @jest-environment jsdom */

import { readFileSync } from 'fs';
import { ComposerObserver } from '../../src/content/composer-observer';
import {
  SendGate,
  readComposerText,
  replaceComposerText,
  findSendButton,
  isSendButton,
  type SendGateDetection,
} from '../../src/content/send-gate';
import type { PiiSpan, TypingReviewMode } from '../../src/shared/message-types';

function span(entity_type: PiiSpan['entity_type'] = 'PERSON'): PiiSpan {
  return {
    start: 0,
    end: 4,
    entity_type,
    score: 0.9,
    text: 'Max M',
    source: 'regex',
  };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

interface Harness {
  textarea: HTMLTextAreaElement;
  observer: ComposerObserver;
  gate: SendGate;
  scan: jest.Mock<Promise<SendGateDetection | undefined>, [string]>;
  presentReview: jest.Mock;
  confirmSend: jest.Mock;
  audit: jest.Mock;
  hint: jest.Mock;
  replay: jest.Mock<boolean, []>;
  type(text: string): void;
  enter(init?: KeyboardEventInit): KeyboardEvent;
  stop(): void;
}

function setup(
  mode: TypingReviewMode,
  options: {
    spans?: PiiSpan[];
    scanResult?: SendGateDetection | undefined;
    confirm?: boolean;
    replayResult?: boolean;
  } = {},
): Harness {
  document.body.replaceChildren();
  const textarea = document.createElement('textarea');
  document.body.append(textarea);

  const observer = new ComposerObserver({ resolveComposer: () => textarea, now: () => 0 });
  const scanResult = 'scanResult' in options
    ? options.scanResult
    : { spans: options.spans ?? [] };
  const scan = jest.fn(async (_text: string): Promise<SendGateDetection | undefined> => scanResult);
  const presentReview = jest.fn();
  const confirmSend = jest.fn(async () => options.confirm ?? true);
  const audit = jest.fn();
  const hint = jest.fn();
  const replay = jest.fn(() => options.replayResult ?? true);

  const gate = new SendGate({
    observer,
    getComposer: () => textarea,
    scan,
    presentReview,
    confirmSend,
    audit,
    hint,
    replay,
    now: () => 0,
  });
  gate.setMode(mode);

  return {
    textarea,
    observer,
    gate,
    scan,
    presentReview,
    confirmSend,
    audit,
    hint,
    replay,
    type: (text: string) => {
      textarea.value = text;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    },
    enter: (init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...init,
      });
      textarea.dispatchEvent(event);
      return event;
    },
    stop: () => gate.stop(),
  };
}

describe('SendGate', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('holds Enter on unreviewed text, checks once, and opens the review', async () => {
    const h = setup('assistive', { spans: [span('PERSON')] });
    h.type('Hallo Max Mustermann');

    const event = h.enter();
    expect(event.defaultPrevented).toBe(true);
    await flush();

    expect(h.scan).toHaveBeenCalledTimes(1);
    expect(h.scan).toHaveBeenCalledWith('Hallo Max Mustermann');
    expect(h.presentReview).toHaveBeenCalledWith(expect.objectContaining({
      text: 'Hallo Max Mustermann',
      action: 'enter',
    }));
    expect(h.replay).not.toHaveBeenCalled();
    h.stop();
  });

  it('lets Shift+Enter and an IME Enter through without a check', () => {
    const h = setup('assistive', { spans: [span()] });
    h.type('Hallo Max Mustermann');

    expect(h.enter({ shiftKey: true }).defaultPrevented).toBe(false);
    expect(h.enter({ isComposing: true }).defaultPrevented).toBe(false);
    expect(h.scan).not.toHaveBeenCalled();
    h.stop();
  });

  it('holds a send-button click and a form submit', async () => {
    const h = setup('assistive', { spans: [span()] });
    const form = document.createElement('form');
    form.append(h.textarea);
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Send message');
    form.append(button);
    document.body.append(form);
    h.type('Hallo Max Mustermann');

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    button.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    await flush();

    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(h.scan).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it('does not hold a click on a send button that belongs to something else', async () => {
    const h = setup('block', { spans: [span()] });
    h.type('Hallo Max Mustermann');

    const header = document.createElement('header');
    const mail = document.createElement('button');
    mail.setAttribute('aria-label', 'Send email to support');
    header.append(mail);
    document.body.append(header);

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    mail.dispatchEvent(click);
    await flush();

    expect(click.defaultPrevented).toBe(false);
    expect(h.scan).not.toHaveBeenCalled();
    h.stop();
  });

  it('does not re-check text the paste review already replaced', () => {
    const h = setup('block', { spans: [span()] });
    h.type('Hallo [PERSON_1]');
    // What the wiring does once the paste overlay inserted reviewed text.
    h.gate.noteReviewedText('Hallo [PERSON_1]');

    expect(h.enter().defaultPrevented).toBe(false);
    expect(h.scan).not.toHaveBeenCalled();
    h.stop();
  });

  it('checks the text again when it changed after the paste review', async () => {
    const h = setup('block', { spans: [] });
    h.type('Hallo [PERSON_1]');
    h.gate.noteReviewedText('Hallo [PERSON_1]');

    h.type('Hallo [PERSON_1] und Max Mustermann');
    expect(h.enter().defaultPrevented).toBe(true);
    await flush();

    expect(h.scan).toHaveBeenCalledTimes(1);
    expect(h.scan).toHaveBeenCalledWith('Hallo [PERSON_1] und Max Mustermann');
    h.stop();
  });

  it('does not treat a paste spliced into other text as reviewed', async () => {
    const h = setup('assistive', { spans: [] });
    h.type('Hallo Max Mustermann');
    // The paste lands after text nobody reviewed; the composer text is not the
    // reviewed text, so the send still owes its own check.
    h.gate.noteReviewedText(' [PERSON_1]');

    expect(h.enter().defaultPrevented).toBe(true);
    await flush();
    expect(h.scan).toHaveBeenCalledWith('Hallo Max Mustermann');
    h.stop();
  });

  it('lets reviewed text through and gates it again after a change', () => {
    const h = setup('assistive', { spans: [] });
    h.type('Hallo Max Mustermann');
    h.observer.markReviewed(h.observer.getSnapshot()!.hash);

    expect(h.enter().defaultPrevented).toBe(false);
    expect(h.scan).not.toHaveBeenCalled();

    h.type('Hallo Max Mustermann und mehr');
    expect(h.enter().defaultPrevented).toBe(true);
    h.stop();
  });

  it('holds a second send path while the first review is running', async () => {
    const h = setup('assistive', { spans: [span()] });
    h.type('Hallo Max Mustermann');

    h.enter();
    const second = h.enter();
    await flush();

    expect(second.defaultPrevented).toBe(true);
    expect(h.scan).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it('replays a clean result once and consumes the replay token', async () => {
    const h = setup('assistive', { spans: [] });
    h.type('Hallo Max Mustermann');

    const form = document.createElement('form');
    h.textarea.before(form);
    form.append(h.textarea);

    h.enter();
    await flush();
    expect(h.replay).toHaveBeenCalledTimes(1);

    // The event our own replay produces carries the token; it passes untouched.
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(false);
    expect(h.scan).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it('releases the original in assistive mode and audits the override', async () => {
    const h = setup('assistive', { spans: [span()] });
    h.type('Hallo Max Mustermann');
    h.enter();
    await flush();

    // The original text is still unreviewed; the token is what lets the
    // replay's own submit through instead of holding it again.
    const form = document.createElement('form');
    h.textarea.before(form);
    form.append(h.textarea);

    expect(h.gate.releaseOriginal()).toBe(true);
    expect(h.audit).toHaveBeenCalledWith({
      reasonCode: 'send-override',
      severity: 'warning',
      blocked: false,
    });
    expect(h.replay).toHaveBeenCalledTimes(1);

    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(false);
    expect(h.scan).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it('blocks the original in block mode, audits it, and never auto-sends', async () => {
    const h = setup('block', { spans: [span()] });
    h.type('Hallo Max Mustermann');
    h.enter();
    await flush();

    expect(h.presentReview).toHaveBeenCalled();
    expect(h.gate.releaseOriginal()).toBe(false);
    expect(h.audit).toHaveBeenCalledWith({
      reasonCode: 'send-blocked',
      severity: 'critical',
      blocked: true,
    });
    expect(h.replay).not.toHaveBeenCalled();
    h.stop();
  });

  it('audits only fixed metadata codes, never typed text or hashes', async () => {
    const h = setup('block', { spans: [span()] });
    h.type('Hallo Max Mustermann');
    h.enter();
    await flush();
    h.gate.releaseOriginal();

    const calls = h.audit.mock.calls.map(([arg]) => arg);
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(Object.keys(call).sort()).toEqual(['blocked', 'reasonCode', 'severity']);
      expect(['send-blocked', 'send-override']).toContain(call.reasonCode);
    }
    const serialized = JSON.stringify(calls);
    expect(serialized).not.toContain('Hallo Max Mustermann');
    expect(serialized).not.toContain(h.observer.hash('Hallo Max Mustermann'));
    h.stop();
  });

  it('asks before sending in warn mode and audits only a confirmed override', async () => {
    const refused = setup('warn', { spans: [span()], confirm: false });
    refused.type('Hallo Max Mustermann');
    refused.enter();
    await flush();
    expect(refused.confirmSend).toHaveBeenCalledTimes(1);
    expect(refused.replay).not.toHaveBeenCalled();
    expect(refused.audit).not.toHaveBeenCalled();
    refused.stop();

    const accepted = setup('warn', { spans: [span()], confirm: true });
    accepted.type('Hallo Max Mustermann');
    accepted.enter();
    await flush();
    expect(accepted.audit).toHaveBeenCalledWith({
      reasonCode: 'send-override',
      severity: 'warning',
      blocked: false,
    });
    expect(accepted.replay).toHaveBeenCalledTimes(1);
    accepted.stop();
  });

  it('fails open outside block and fail-closed in block when the check fails', async () => {
    const open = setup('assistive', { scanResult: undefined });
    open.type('Hallo Max Mustermann');
    open.enter();
    await flush();
    expect(open.replay).toHaveBeenCalledTimes(1);
    expect(open.audit).not.toHaveBeenCalled();
    open.stop();

    const closed = setup('block', { scanResult: undefined });
    closed.type('Hallo Max Mustermann');
    closed.enter();
    await flush();
    expect(closed.replay).not.toHaveBeenCalled();
    expect(closed.audit).toHaveBeenCalledWith({
      reasonCode: 'send-blocked',
      severity: 'critical',
      blocked: true,
    });
    closed.stop();
  });

  it('does not auto-replay a clean result in block mode', async () => {
    const h = setup('block', { spans: [] });
    h.type('Hallo Max Mustermann');
    h.enter();
    await flush();

    expect(h.replay).not.toHaveBeenCalled();
    expect(h.hint).toHaveBeenCalledWith(expect.stringContaining('press send again'));
    h.stop();
  });

  it('replaces the composer text once and suppresses its own input event', async () => {
    const h = setup('assistive', { spans: [span()] });
    const inputs = jest.fn();
    h.textarea.addEventListener('input', inputs);
    h.type('Hallo Max Mustermann');
    h.enter();
    await flush();

    const inputsBefore = inputs.mock.calls.length;
    expect(h.gate.applyReplacement('Hallo [PERSON_1]')).toBe(true);
    expect(h.textarea.value).toBe('Hallo [PERSON_1]');
    expect(inputs.mock.calls.length - inputsBefore).toBe(1);
    expect(h.observer.getSnapshot()?.text).toBe('Hallo [PERSON_1]');
    expect(h.observer.getSnapshot()?.dirty).toBe(false);
    expect(h.replay).toHaveBeenCalledTimes(1);

    // A second resolution has nothing left to replace.
    expect(h.gate.applyReplacement('Hallo [PERSON_2]')).toBe(false);
    expect(h.textarea.value).toBe('Hallo [PERSON_1]');
    h.stop();
  });

  it('aborts a stale replacement and checks the newer text instead', async () => {
    const h = setup('assistive', { spans: [span()] });
    h.type('Hallo Max Mustermann');
    h.enter();
    await flush();

    h.type('Hallo Max Mustermann, neu');
    expect(h.gate.applyReplacement('Hallo [PERSON_1]')).toBe(false);
    expect(h.textarea.value).toBe('Hallo Max Mustermann, neu');
    await flush();

    expect(h.scan).toHaveBeenCalledTimes(2);
    expect(h.scan).toHaveBeenLastCalledWith('Hallo Max Mustermann, neu');
    h.stop();
  });

  it('stops observing and drops the snapshot in off mode', () => {
    const h = setup('off', { spans: [span()] });
    h.type('Hallo Max Mustermann');

    expect(h.enter().defaultPrevented).toBe(false);
    expect(h.observer.getSnapshot()).toBeNull();
    h.stop();
  });

  it('treats a review as current only for the exact hash', () => {
    const h = setup('assistive', { spans: [] });
    h.type('eins');
    h.observer.markReviewed(h.observer.getSnapshot()!.hash);

    h.type('eins und zwei');
    expect(h.enter().defaultPrevented).toBe(true);
    h.stop();
  });
});

describe('composer replacement', () => {
  it('replaces a textarea through setRangeText and leaves the caret at the end', () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'abcdef';
    document.body.append(textarea);
    const input = jest.fn();
    textarea.addEventListener('input', input);

    replaceComposerText(textarea, 'XY');

    expect(textarea.value).toBe('XY');
    expect(textarea.selectionStart).toBe(2);
    expect(input).toHaveBeenCalledTimes(1);
    document.body.replaceChildren();
  });

  it('selects the whole contenteditable and inserts through execCommand', () => {
    const editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'abcdef';
    document.body.append(editor);
    const exec = jest.fn(() => {
      editor.textContent = 'XY';
      return true;
    });
    (document as unknown as { execCommand: typeof exec }).execCommand = exec;

    replaceComposerText(editor, 'XY');

    expect(exec).toHaveBeenCalledWith('insertText', false, 'XY');
    expect(readComposerText(editor)).toBe('XY');
    delete (document as unknown as { execCommand?: unknown }).execCommand;
    document.body.replaceChildren();
  });
});

describe('send target heuristics', () => {
  it('finds a labelled send button for a composer', () => {
    const textarea = document.createElement('textarea');
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Send message');
    document.body.append(textarea, button);

    expect(findSendButton(textarea)).toBe(button);
    document.body.replaceChildren();
  });

  it('does not treat a plain button as the send button', () => {
    const textarea = document.createElement('textarea');
    const button = document.createElement('button');
    button.textContent = 'Settings';
    document.body.append(textarea, button);

    expect(findSendButton(textarea)).toBeNull();
    document.body.replaceChildren();
  });

  it('finds the send button of a composer that has no form', () => {
    const composer = document.createElement('div');
    const textarea = document.createElement('textarea');
    const toolbar = document.createElement('div');
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Send prompt');
    toolbar.append(button);
    composer.append(textarea, toolbar);
    document.body.append(composer);

    expect(isSendButton(button, textarea)).toBe(true);
    expect(findSendButton(textarea)).toBe(button);
    document.body.replaceChildren();
  });

  it('ignores send-labelled buttons outside the composer', () => {
    const composer = document.createElement('div');
    const textarea = document.createElement('textarea');
    composer.append(textarea);
    const header = document.createElement('header');
    const plain = document.createElement('button');
    plain.textContent = 'Send';
    header.append(plain);
    document.body.append(header, composer);

    expect(isSendButton(plain, textarea)).toBe(false);
    expect(findSendButton(textarea)).toBeNull();
    document.body.replaceChildren();
  });

  it('ignores a mail or feedback button that shares the composer block', () => {
    const composer = document.createElement('div');
    const textarea = document.createElement('textarea');
    const mail = document.createElement('button');
    mail.setAttribute('aria-label', 'Send email to support');
    const feedback = document.createElement('button');
    feedback.setAttribute('aria-label', 'Send feedback');
    composer.append(textarea, mail, feedback);
    document.body.append(composer);

    expect(isSendButton(mail, textarea)).toBe(false);
    expect(isSendButton(feedback, textarea)).toBe(false);
    expect(findSendButton(textarea)).toBeNull();
    document.body.replaceChildren();
  });
});

describe('content-script wiring', () => {
  it('constructs the observer, review and gate and drives them from settings', () => {
    const source = readFileSync('src/content/content-script.ts', 'utf8');

    expect(source).toContain('new ComposerObserver');
    expect(source).toContain('new TypingReview');
    expect(source).toContain('new SendGate');
    expect(source).toContain('composerObserver.subscribe');
    expect(source).toContain('sendGate.setMode(settings.enabled ? settings.typingReview');
    expect(source).toContain('sendGate,');
    // The paste review's result reaches the gate, so a reviewed paste is not
    // held and reviewed again (ADR 0020).
    expect(source).toContain('sendGate.noteReviewedText(text)');
  });
});
