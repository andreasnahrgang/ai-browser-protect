/** @jest-environment jsdom */

import type { ConversationScope } from '../../../src/shared/detection/conversation-scope';
import type { ResolveResult } from '../../../src/shared/detection/placeholder/placeholder-resolver';
import type { SiteAdapter } from '../../../src/content/site-adapters/site-adapter';
import type { Settings, ThemeSetting } from '../../../src/shared/protocol/settings-types';

import { DEFAULT_SETTINGS } from '../../../src/shared/protocol/constants';

import { ConversationBannerCoordinator } from '../../../src/content/conversation/conversation-banner-coordinator';
import { attachDeAnonBanner, type AttachedBanner } from '../../../src/content/ui/de-anon-banner';
import { findLooseTokenAnchors } from '../../../src/content/conversation/banner-anchor';

jest.mock('../../../src/content/ui/de-anon-banner', () => ({
  attachDeAnonBanner: jest.fn(),
}));

jest.mock('../../../src/content/conversation/banner-anchor', () => ({
  findLooseTokenAnchors: jest.fn(),
}));

const mockedAttach = attachDeAnonBanner as jest.MockedFunction<typeof attachDeAnonBanner>;
const mockedFindAnchors = findLooseTokenAnchors as jest.MockedFunction<
  typeof findLooseTokenAnchors
>;

function makeBanner(element: HTMLElement): AttachedBanner {
  return { element, refresh: jest.fn(), detach: jest.fn() };
}

function makeScope(overrides: Partial<ConversationScope> = {}): ConversationScope {
  return {
    size: 1,
    resolve: jest.fn(() => ({ matches: [], deAnonText: '' })),
    has: jest.fn(() => true),
    mightResolve: jest.fn(() => true),
    ...overrides,
  };
}

const PERSON_MATCH = {
  start: 4,
  end: 15,
  matchText: '[PERSON_1]',
  originalText: 'Björn',
  styleKey: 'person',
  kind: 'placeholder',
} as const;

function makeResolvingScope(): ConversationScope {
  return makeScope({
    resolve: jest.fn((): ResolveResult => ({
      matches: [{ ...PERSON_MATCH }],
      deAnonText: 'Ask Björn today.',
    })),
  });
}

function makeAdapter(overrides: Partial<SiteAdapter> = {}): SiteAdapter {
  return {
    name: 'test',
    getInputElement: () => null,
    getResponseElements: () => [],
    ...overrides,
  };
}

function settingsWithTheme(theme: ThemeSetting): Settings {
  return { theme } as Settings;
}

function makeCoordinator(
  options: {
    adapter?: SiteAdapter;
    scope?: ConversationScope;
    settings?: Settings;
    getScope?: () => ConversationScope;
  } = {},
): { coordinator: ConversationBannerCoordinator; scope: ConversationScope } {
  const scope = options.scope ?? makeScope();
  const settings = options.settings ?? DEFAULT_SETTINGS;
  const coordinator = new ConversationBannerCoordinator({
    adapter: options.adapter ?? makeAdapter(),
    getSettings: () => settings,
    getScope: options.getScope ?? (() => scope),
  });
  return { coordinator, scope };
}

beforeEach(() => {
  document.body.replaceChildren();
  mockedAttach.mockReset();
  mockedFindAnchors.mockReset();
  mockedFindAnchors.mockReturnValue([]);
});

describe('attach', () => {
  test('attaches with the current theme and only reads form controls on a matched turn', () => {
    const element = document.createElement('div');
    const banner = makeBanner(element);
    mockedAttach.mockReturnValue(banner);

    const { coordinator } = makeCoordinator({ settings: settingsWithTheme('light') });

    expect(coordinator.attach(element, true)).toBe(true);
    expect(mockedAttach).toHaveBeenCalledWith(element, expect.any(Function), {
      theme: 'light',
      readFormControls: true,
    });
  });

  test('does not read form controls for a loose banner', () => {
    const element = document.createElement('div');
    mockedAttach.mockReturnValue(makeBanner(element));

    const { coordinator } = makeCoordinator();

    coordinator.attach(element, false);

    expect(mockedAttach).toHaveBeenCalledWith(element, expect.any(Function), {
      theme: DEFAULT_SETTINGS.theme,
      readFormControls: false,
    });
  });

  test('resolves through the scope as it is now, not the one captured at attach time', () => {
    const element = document.createElement('div');
    const first = makeScope({
      resolve: jest.fn(() => ({ matches: [], deAnonText: 'first' })),
    });
    const second = makeScope({
      resolve: jest.fn(() => ({ matches: [], deAnonText: 'second' })),
    });
    let current = first;

    const coordinator = new ConversationBannerCoordinator({
      adapter: makeAdapter(),
      getSettings: () => DEFAULT_SETTINGS,
      getScope: () => current,
    });
    mockedAttach.mockReturnValue(makeBanner(element));

    coordinator.attach(element, true);
    current = second;

    const resolver = mockedAttach.mock.calls[0][1];
    expect(resolver('[PERSON_1]').deAnonText).toBe('second');
    expect(second.resolve).toHaveBeenCalledWith('[PERSON_1]');
    expect(first.resolve).not.toHaveBeenCalled();
  });

  test('refuses a target the user can type into', () => {
    const element = document.createElement('div');
    element.setAttribute('contenteditable', 'true');

    const { coordinator } = makeCoordinator();

    expect(coordinator.attach(element, true)).toBe(false);
    expect(mockedAttach).not.toHaveBeenCalled();
  });

  test('refuses the adapter’s composer even when nothing marks it editable', () => {
    const composer = document.createElement('div');
    document.body.append(composer);

    const { coordinator } = makeCoordinator({
      adapter: makeAdapter({ getInputElement: () => composer }),
    });

    expect(coordinator.attach(composer, true)).toBe(false);
    expect(mockedAttach).not.toHaveBeenCalled();
  });

  test('reports no banner when the banner itself declined', () => {
    const element = document.createElement('div');
    mockedAttach.mockReturnValue(null);

    const { coordinator } = makeCoordinator();

    expect(coordinator.attach(element, true)).toBe(false);

    // Nothing was remembered, so a sync has nothing to refresh.
    coordinator.sync();
    expect(mockedAttach).toHaveBeenCalledTimes(1);
  });
});

describe('attachLoose', () => {
  test('stays off when the adapter finds any reply, and removes its earlier loose banners', () => {
    const turn = document.createElement('div');
    const looseElement = document.createElement('div');
    const matchedElement = document.createElement('div');
    const matchedBanner = makeBanner(matchedElement);
    const looseBanner = makeBanner(looseElement);
    let replyCount = 0;

    mockedAttach.mockReturnValueOnce(matchedBanner).mockReturnValueOnce(looseBanner);
    mockedFindAnchors.mockReturnValue([looseElement]);

    const { coordinator } = makeCoordinator({
      adapter: makeAdapter({ getResponseElements: () => (replyCount > 0 ? [turn] : []) }),
    });

    coordinator.attach(matchedElement, true);
    coordinator.attachLoose(null, 'Ask [PERSON_1] today.');
    expect(looseBanner.detach).not.toHaveBeenCalled();

    replyCount = 1;
    coordinator.attachLoose(null, 'Ask [PERSON_1] today.');

    expect(looseBanner.detach).toHaveBeenCalledTimes(1);
    expect(matchedBanner.detach).not.toHaveBeenCalled();
    // The fallback stops at its first reply match rather than scanning again.
    expect(mockedFindAnchors).toHaveBeenCalledTimes(1);
  });

  test('does nothing before any token is in scope', () => {
    const { coordinator } = makeCoordinator({ scope: makeScope({ size: 0 }) });

    coordinator.attachLoose(null, 'Ask [PERSON_1] today.');

    expect(mockedFindAnchors).not.toHaveBeenCalled();
    expect(mockedAttach).not.toHaveBeenCalled();
  });

  test('skips the page walk when the transcript cannot be resolvable', () => {
    const mightResolve = jest.fn(() => false);
    const { coordinator } = makeCoordinator({ scope: makeScope({ mightResolve }) });

    coordinator.attachLoose(null, 'nothing to reveal here');

    expect(mightResolve).toHaveBeenCalledWith('nothing to reveal here');
    expect(mockedFindAnchors).not.toHaveBeenCalled();
  });

  test('offers every anchor as a loose banner that reads inert text only', () => {
    const composer = document.createElement('div');
    const users = [document.createElement('div')];
    const anchors = [document.createElement('p'), document.createElement('section')];
    mockedFindAnchors.mockReturnValue(anchors);
    mockedAttach.mockImplementation((element) => makeBanner(element));

    const { coordinator } = makeCoordinator({
      adapter: makeAdapter({ getUserMessageElements: () => users }),
      scope: makeResolvingScope(),
    });

    coordinator.attachLoose(composer, 'Ask [PERSON_1] today.');

    const [root, turns, composerArg, predicate, userMessages] = mockedFindAnchors.mock.calls[0];
    expect(root).toBe(document.body);
    expect(turns).toEqual([]);
    expect(composerArg).toBe(composer);
    expect(userMessages).toBe(users);
    expect(predicate('Ask [PERSON_1] today.')).toBe(true);

    expect(mockedAttach).toHaveBeenCalledTimes(2);
    for (const anchor of anchors) {
      expect(mockedAttach).toHaveBeenCalledWith(anchor, expect.any(Function), {
        theme: DEFAULT_SETTINGS.theme,
        readFormControls: false,
      });
    }
  });

  test('passes no user messages when the adapter cannot identify them', () => {
    const { coordinator } = makeCoordinator();

    coordinator.attachLoose(null, 'Ask [PERSON_1] today.');

    const [, , , , userMessages] = mockedFindAnchors.mock.calls[0];
    expect(userMessages).toEqual([]);
  });

  test('anchors only where the scope both admits and resolves the text', () => {
    const resolve = jest.fn((): ResolveResult => ({ matches: [], deAnonText: '' }));
    const { coordinator } = makeCoordinator({ scope: makeScope({ resolve }) });

    coordinator.attachLoose(null, 'Ask [PERSON_1] today.');

    const predicate = mockedFindAnchors.mock.calls[0][3];
    expect(predicate('Ask [PERSON_1] today.')).toBe(false);

    resolve.mockReturnValue({
      matches: [
        {
          start: 0,
          end: 11,
          matchText: '[PERSON_1]',
          originalText: 'Björn',
          styleKey: 'person',
          kind: 'placeholder',
        },
      ],
      deAnonText: 'Ask Björn today.',
    });

    expect(predicate('Ask [PERSON_1] today.')).toBe(true);
  });
});

describe('sync', () => {
  test('refreshes connected banners and forgets ones the page removed', () => {
    const connectedElement = document.createElement('div');
    document.body.append(connectedElement);
    const connectedBanner = makeBanner(connectedElement);
    const removedBanner = makeBanner(document.createElement('div'));

    mockedAttach.mockReturnValueOnce(connectedBanner).mockReturnValueOnce(removedBanner);
    const { coordinator } = makeCoordinator();

    coordinator.attach(connectedElement, true);
    coordinator.attach(document.createElement('div'), true);

    coordinator.sync();
    expect(connectedBanner.refresh).toHaveBeenCalledTimes(1);
    expect(removedBanner.refresh).not.toHaveBeenCalled();

    coordinator.sync();
    expect(connectedBanner.refresh).toHaveBeenCalledTimes(2);
    expect(removedBanner.refresh).not.toHaveBeenCalled();
  });

  test('does not attach banners while nothing is in scope', () => {
    const turn = document.createElement('div');
    const { coordinator } = makeCoordinator({
      adapter: makeAdapter({ getResponseElements: () => [turn] }),
      scope: makeScope({ size: 0 }),
    });

    coordinator.sync();

    expect(mockedAttach).not.toHaveBeenCalled();
  });

  test('offers a banner to every reply that still has none', () => {
    const turns = [document.createElement('div'), document.createElement('div')];
    mockedAttach.mockImplementation((element) => makeBanner(element));
    const { coordinator } = makeCoordinator({
      adapter: makeAdapter({ getResponseElements: () => turns }),
      settings: settingsWithTheme('dark'),
    });

    coordinator.sync();

    expect(mockedAttach).toHaveBeenCalledTimes(2);
    for (const turn of turns) {
      expect(mockedAttach).toHaveBeenCalledWith(turn, expect.any(Function), {
        theme: 'dark',
        readFormControls: true,
      });
    }
  });
});
