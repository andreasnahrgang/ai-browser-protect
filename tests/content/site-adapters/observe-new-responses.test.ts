/** @jest-environment jsdom */

import { observeNewResponses } from '../../../src/content/site-adapters/site-adapter';

async function flushMutations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('observeNewResponses', () => {
  beforeEach(() => {
    document.body.innerHTML = '<main></main>';
  });

  test('reports each new element once, however many mutations follow', async () => {
    const main = document.querySelector('main') as HTMLElement;
    const seen: HTMLElement[] = [];
    const observer = observeNewResponses(
      () => Array.from(main.querySelectorAll<HTMLElement>('.reply')),
      (element) => seen.push(element),
    );

    const first = document.createElement('div');
    first.className = 'reply';
    main.appendChild(first);
    await flushMutations();
    expect(seen).toEqual([first]);

    // Streaming rewrites the reply's contents; it must not be reported again.
    first.textContent = 'streaming chunk';
    await flushMutations();
    expect(seen).toEqual([first]);

    const second = document.createElement('div');
    second.className = 'reply';
    main.appendChild(second);
    await flushMutations();
    expect(seen).toEqual([first, second]);

    observer.disconnect();
  });

  test('watches the app shell by default so a transcript replacement is seen', async () => {
    const main = document.querySelector('main') as HTMLElement;
    const seen: HTMLElement[] = [];
    const observer = observeNewResponses(
      () => Array.from(document.querySelectorAll<HTMLElement>('.reply')),
      (element) => seen.push(element),
    );

    // A conversation switch replaces the transcript's contents in place.
    main.innerHTML = '';
    const reply = document.createElement('div');
    reply.className = 'reply';
    main.appendChild(reply);
    await flushMutations();

    expect(seen).toEqual([reply]);
    observer.disconnect();
  });

  test('observes an explicit container when one is given', async () => {
    const main = document.querySelector('main') as HTMLElement;
    const panel = document.createElement('section');
    main.appendChild(panel);

    const seen: HTMLElement[] = [];
    const observer = observeNewResponses(
      () => Array.from(document.querySelectorAll<HTMLElement>('.reply')),
      (element) => seen.push(element),
      main,
    );

    const inside = document.createElement('div');
    inside.className = 'reply';
    panel.appendChild(inside);
    await flushMutations();
    expect(seen).toEqual([inside]);

    observer.disconnect();
  });
});
