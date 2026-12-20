'use strict';

const fs = require('fs');
const { slugify, parseShotList, frameFilename, deriveExtensionId, surfaceUrl } = require('../../scripts/capture-store-screenshots.js');

const MARKDOWN = [
  '# Chrome Web Store Screenshot Shot List',
  '',
  '## Required Frames',
  '',
  '| # | Title | Surface | Prompt | What it must show | Critical redactions |',
  '|---|---|---|---|---|---|',
  '| 01 | Extension active on ChatGPT | \`chatgpt.com\` page with toolbar visible | None (idle state) | Icon active state. | Crop sidebar. |',
  '| 02 | Review overlay with synthetic spans | \`chatgpt.com\` composer | Prompt 01 | Review overlay. | Crop sidebar. |',
  '| 04 | Review overlay on Claude | \`claude.ai\` composer | Prompt 03 | Overlay variant. | Crop conversation list. |',
  '| 07 | Popup — Local AI ready | Extension popup against any supported site or blank tab | None | Popup. | None |',
  '| 09 | Options page — system compatibility | Extension options page | None | Compatibility card. | None |',
  '| 10 | Public support links | Extension popup / options public support card | None | Links. | None |',
  '',
  '## Optional Frames',
  '',
  '| # | Title | Notes |',
  '|---|---|---|',
  '| O1 | De-anonymization banner | Capture only if staged cleanly. |',
].join('\n');

describe('parseShotList', () => {
  it('reads required and optional frames with id, title, surface and prompt', () => {
    expect(parseShotList(MARKDOWN)).toEqual([
      { id: '01', title: 'Extension active on ChatGPT', surface: '\`chatgpt.com\` page with toolbar visible', prompt: 'None (idle state)' },
      { id: '02', title: 'Review overlay with synthetic spans', surface: '\`chatgpt.com\` composer', prompt: 'Prompt 01' },
      { id: '04', title: 'Review overlay on Claude', surface: '\`claude.ai\` composer', prompt: 'Prompt 03' },
      { id: '07', title: 'Popup — Local AI ready', surface: 'Extension popup against any supported site or blank tab', prompt: 'None' },
      { id: '09', title: 'Options page — system compatibility', surface: 'Extension options page', prompt: 'None' },
      { id: '10', title: 'Public support links', surface: 'Extension popup / options public support card', prompt: 'None' },
      { id: 'O1', title: 'De-anonymization banner', surface: '(optional frame - stage per docs)', prompt: 'none' },
    ]);
  });

  it('ignores headers, separators and non-frame ids', () => {
    expect(parseShotList('| # | Title |\n|---|---|\n| X9 | nope |').map((s) => s.id)).toEqual([]);
  });

  it('returns an empty list for a shot list without frames', () => {
    expect(parseShotList('# nothing here')).toEqual([]);
  });
});

describe('deriveExtensionId', () => {
  it('derives the pinned id from the repo manifest key', () => {
    const manifest = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
    expect(deriveExtensionId(manifest.key)).toBe('gpjhocajjbfabmaamiabdnnmckfapbkl');
  });

  it('throws when the key is missing', () => {
    expect(() => deriveExtensionId(undefined)).toThrow(/manifest key/);
    expect(() => deriveExtensionId('')).toThrow(/manifest key/);
  });
});

describe('surfaceUrl', () => {
  it('opens the backticked host from the shot list surface', () => {
    expect(surfaceUrl({ surface: '\`chatgpt.com\` composer' }, 'abc')).toBe('https://chatgpt.com');
  });

  it('prefers the options page when the surface mentions both', () => {
    expect(surfaceUrl({ surface: 'Extension popup / options public support card' }, 'abc')).toBe('chrome-extension://abc/options/options.html');
  });

  it('opens the popup page for popup surfaces', () => {
    expect(surfaceUrl({ surface: 'Extension popup against any supported site' }, 'abc')).toBe('chrome-extension://abc/popup/popup.html');
  });

  it('falls back to a blank tab when the surface names neither', () => {
    expect(surfaceUrl({ surface: 'Capture only if staged cleanly' }, 'abc')).toBe('about:blank');
  });
});

describe('slugify', () => {
  it('lowercases and separates on anything non-alphanumeric', () => {
    expect(slugify('Popup — Local AI ready')).toBe('popup-local-ai-ready');
  });
});

describe('frameFilename', () => {
  it('follows the shot-list naming pattern with the slug and size', () => {
    expect(frameFilename({ id: '07', title: 'Popup — Local AI ready' }, { width: 1280, height: 800 })).toBe('07-popup-local-ai-ready@1280x800.png');
  });
});
