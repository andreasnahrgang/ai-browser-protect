'use strict';

const { slugify, parseShotList, frameFilename } = require('../../scripts/capture-store-screenshots.js');

const MARKDOWN = [
  '# Chrome Web Store Screenshot Shot List',
  '',
  '## Required Frames',
  '',
  '| # | Title | Surface | Prompt | What it must show | Critical redactions |',
  '|---|---|---|---|---|---|',
  '| 01 | Extension active on ChatGPT | chatgpt.com page with toolbar visible | None (idle state) | Icon active state. | Crop sidebar. |',
  '| 02 | Review overlay with synthetic spans | chatgpt.com composer | Prompt 01 | Review overlay. | Crop sidebar. |',
  '',
  '## Optional Frames',
  '',
  '| # | Title | Notes |',
  '|---|---|---|',
  '| O1 | De-anonymization banner | Capture only if staged cleanly. |',
  '| 07 | Popup — Local AI ready | Extension popup | None | Popup. | None |',
].join('\n');

describe('parseShotList', () => {
  it('reads the required frames with id, title, surface and prompt', () => {
    const shots = parseShotList(MARKDOWN);
    expect(shots).toEqual([
      { id: '01', title: 'Extension active on ChatGPT', surface: 'chatgpt.com page with toolbar visible', prompt: 'None (idle state)' },
      { id: '02', title: 'Review overlay with synthetic spans', surface: 'chatgpt.com composer', prompt: 'Prompt 01' },
      { id: '07', title: 'Popup — Local AI ready', surface: 'Extension popup', prompt: 'None' },
    ]);
  });

  it('ignores headers, separators and non-numeric frame ids', () => {
    const shots = parseShotList(MARKDOWN);
    expect(shots.map((s) => s.id)).toEqual(['01', '02', '07']);
  });

  it('returns an empty list for a shot list without frames', () => {
    expect(parseShotList('# nothing here')).toEqual([]);
  });
});

describe('slugify', () => {
  it('lowercases and separates on anything non-alphanumeric', () => {
    expect(slugify('Popup — Local AI ready')).toBe('popup-local-ai-ready');
    expect(slugify('Extension active on ChatGPT')).toBe('extension-active-on-chatgpt');
  });

  it('trims leading and trailing separators', () => {
    expect(slugify('-- Options page —')).toBe('options-page');
  });
});

describe('frameFilename', () => {
  it('follows the shot-list naming pattern with the slug and size', () => {
    expect(frameFilename({ id: '07', title: 'Popup — Local AI ready' }, { width: 1280, height: 800 })).toBe('07-popup-local-ai-ready@1280x800.png');
  });
});
