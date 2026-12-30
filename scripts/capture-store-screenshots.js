'use strict';

// Store screenshot capture tool. Shots and naming follow
// docs/release/screenshot-shot-list.md; frames and their metadata land in
// screenshots/staging/ (gitignored) for operator review per
// docs/release/screenshot-script.md. The extension id is derived from the
// manifest key, never hardcoded.
//
//   node scripts/capture-store-screenshots.js --auto   no-account drafts (07, 09, 10)
//   node scripts/capture-store-screenshots.js          assist mode: surfaces open per shot, operator stages the frame
//   node scripts/capture-store-screenshots.js --only O1 capture a single optional frame

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const STAGING = path.join(ROOT, 'screenshots', 'staging');
const SHOT_LIST_FILE = path.join(ROOT, 'docs', 'release', 'screenshot-shot-list.md');
const VIEWPORT = { width: 1280, height: 800 };
// Shots reachable without a chat account; paths from the dist manifest.
// scrollToText pins the shot to the card the frame must show.
const AUTO_SHOTS = {
  '07': {
    path: 'popup/popup.html',
    centerPopup: true,
    waitForText: 'Ready:',
    waitForTextTimeout: 45000,
    settleMs: 1200,
  },
  '09': {
    path: 'options/options.html',
    waitForFunction: () => {
      const title = document.querySelector('#system-compatibility-section .summary-title');
      return Boolean(title && !/Checking compatibility/i.test(title.textContent || ''));
    },
    waitForTimeout: 45000,
    scrollToSelector: '#system-compatibility-section',
    scrollBlock: 'start',
    settleMs: 800,
  },
  '10': {
    path: 'options/options.html',
    hideSelectors: ['#debug-system-check-section'],
    extraBottomPaddingPx: 900,
    scrollToSelector: '#support-section',
    scrollBlock: 'start',
    scrollTopMarginPx: 24,
    settleMs: 400,
  },
};

const CENTER_POPUP_CSS = [
  'html, body, #app { width: 100vw !important; height: 100vh !important; }',
  '.page-frame { width: 100vw !important; min-height: 100vh !important; place-items: start center !important; }',
  '.popup-shell { height: 900px !important; transform: scale(0.88); transform-origin: top center; }',
  '.shell-body { overflow: visible !important; max-height: none !important; flex: 1 !important; }',
].join('\n');

async function prepareAutoShot(page, autoConfig) {
  if (autoConfig.centerPopup) {
    await page.addStyleTag({ content: CENTER_POPUP_CSS });
  }
  if (autoConfig.hideSelectors && autoConfig.hideSelectors.length > 0) {
    await page.addStyleTag({
      content: autoConfig.hideSelectors.map((selector) => selector + ' { display: none !important; }').join('\n'),
    });
  }
  if (autoConfig.extraBottomPaddingPx) {
    await page.addStyleTag({
      content: 'body { padding-bottom: ' + autoConfig.extraBottomPaddingPx + 'px !important; }',
    });
  }
  if (autoConfig.waitForFunction) {
    await page
      .waitForFunction(autoConfig.waitForFunction, null, {
        timeout: autoConfig.waitForTimeout || 30000,
      })
      .catch(() => {
        console.error('  warning: timed-out waiting for page state on ' + autoConfig.path);
      });
  }
  if (autoConfig.waitForText) {
    await page
      .waitForFunction(
        (text) => document.body.innerText.includes(text),
        autoConfig.waitForText,
        { timeout: autoConfig.waitForTextTimeout || 30000 }
      )
      .catch(() => {
        console.error('  warning: "' + autoConfig.waitForText + '" not ready on ' + autoConfig.path);
      });
  }
  await page.waitForTimeout(autoConfig.settleMs || 500);
  if (autoConfig.scrollToSelector) {
    const found = await page.evaluate(
      ({ selector, block, topMargin }) => {
        const target = document.querySelector(selector);
        if (!target) return false;
        target.scrollIntoView({ block: block || 'start', inline: 'nearest' });
        if (topMargin) window.scrollBy(0, -topMargin);
        return true;
      },
      {
        selector: autoConfig.scrollToSelector,
        block: autoConfig.scrollBlock,
        topMargin: autoConfig.scrollTopMarginPx || 0,
      }
    );
    if (found) await page.waitForTimeout(300);
    else console.error('  warning: "' + autoConfig.scrollToSelector + '" not found on ' + autoConfig.path);
  }
}

async function readAutoLocalAiState(page, autoConfig) {
  if (autoConfig.path.startsWith('popup/')) {
    const label = await page.evaluate(() => {
      for (const pill of document.querySelectorAll('.pill')) {
        const key = pill.querySelector('.key')?.textContent?.trim();
        if (key === 'local ai') return pill.querySelector('.value')?.textContent?.trim() || '';
      }
      return '';
    });
    if (label) return 'auto: ' + label;
  }
  if (autoConfig.scrollToSelector === '#system-compatibility-section') {
    const rows = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#system-compatibility-section .grid > div'))
        .map((row) => {
          const label = row.querySelector('.label')?.textContent?.trim();
          const value = row.querySelector('strong')?.textContent?.trim();
          return label && value ? `${label}: ${value}` : '';
        })
        .filter(Boolean)
    );
    if (rows.length) return 'auto: ' + rows.join('; ');
  }
  return 'not applicable (support links frame)';
}

// Chrome derives the extension id from the first 128 bits of the SHA-256
// of the DER public key in the manifest key field (hex mapped to a-p).
function deriveExtensionId(manifestKey) {
  if (typeof manifestKey !== 'string' || manifestKey.length === 0) {
    throw new Error('manifest key missing - cannot derive the extension id');
  }
  const der = Buffer.from(manifestKey, 'base64');
  const hash = crypto.createHash('sha256').update(der).digest('hex');
  return hash.slice(0, 32).split('').map((h) => 'abcdefghijklmnop'[parseInt(h, 16)]).join('');
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseShotList(markdown) {
  return markdown
    .split('\n')
    .map((line) => line.split('|').map((cell) => cell.trim()))
    .filter((cells) => /^(\d\d|O\d)$/.test(cells[1] || ''))
    .map((cells) => {
      const optional = cells[1].charAt(0) === 'O';
      return {
        id: cells[1],
        title: cells[2],
        surface: optional ? '(optional frame - stage per docs)' : cells[3],
        prompt: optional ? 'none' : cells[4],
      };
    });
}

// Assist mode opens the documented surface: the backticked host from the
// shot list, else the extension page the surface names.
function surfaceUrl(shot, extensionId) {
  const host = shot.surface.match(/\`([^\`]+)\`/);
  if (host) return 'https://' + host[1];
  if (/options/i.test(shot.surface)) return 'chrome-extension://' + extensionId + '/options/options.html';
  if (/popup/i.test(shot.surface)) return 'chrome-extension://' + extensionId + '/popup/popup.html';
  return 'about:blank';
}

function frameFilename(shot, size) {
  return shot.id + '-' + slugify(shot.title) + '@' + size.width + 'x' + size.height + '.png';
}

function collectEnvironment(context, manifestVersion) {
  let buildCommit = 'unknown';
  try {
    buildCommit = execSync('git rev-parse --short HEAD', { cwd: ROOT }).toString().trim();
  } catch {
    buildCommit = 'unknown';
  }
  let chromeVersion = 'unknown';
  try {
    chromeVersion = context.browser().version();
  } catch {
    chromeVersion = 'unknown';
  }
  return {
    chromeVersion: chromeVersion,
    os: os.type() + ' ' + os.release(),
    buildCommit: buildCommit,
    extensionVersion: manifestVersion,
  };
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function saveFrame(page, shot) {
  const file = path.join(STAGING, frameFilename(shot, VIEWPORT));
  await page.screenshot({ path: file });
  const sha256 = sha256File(file);
  fs.writeFileSync(file + '.sha256', sha256 + '\n');
  return { file: path.relative(ROOT, file), sha256: sha256 };
}

function appendCaptureLog(entry) {
  const log = path.join(STAGING, 'capture-log.md');
  if (!fs.existsSync(log)) {
    fs.writeFileSync(log, '# Store screenshot capture log\n\nDrafts are unreviewed; apply the checklist in docs/release/screenshot-script.md before any upload.\n\n');
  }
  const lines = [
    '### ' + entry.shot.id + ' — ' + entry.shot.title,
    '- surface: ' + entry.shot.surface,
    '- prompt: ' + entry.prompt,
    '- local ai state: ' + entry.localAiState,
    '- redactions confirmed: ' + entry.redactions,
    '- chrome: ' + entry.environment.chromeVersion + ', os: ' + entry.environment.os,
    '- build: commit ' + entry.environment.buildCommit + ', extension ' + entry.environment.extensionVersion,
    '- captured: ' + new Date().toISOString(),
    '- file: ' + entry.frame.file + ' (sha256 ' + entry.frame.sha256 + ')',
    '',
  ];
  fs.appendFileSync(log, lines.join('\n'));
}

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, (answer) => resolve(answer.trim())));
}

async function main() {
  const auto = process.argv.includes('--auto');
  const only = [];
  const onlyIndex = process.argv.indexOf('--only');
  if (onlyIndex !== -1 && process.argv[onlyIndex + 1]) {
    const list = process.argv[onlyIndex + 1].split(',');
    for (const id of list) if (id.trim()) only.push(id.trim());
  }
  if (!fs.existsSync(path.join(DIST, 'manifest.json'))) {
    console.error('capture: dist/manifest.json is missing - run npm run build:ext first');
    process.exit(1);
  }
  const distManifest = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8'));
  const packageVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  if (distManifest.version !== packageVersion) {
    console.error('capture: dist ' + distManifest.version + ' != package ' + packageVersion + ' - rebuild with npm run build:ext');
    process.exit(1);
  }
  const extensionId = deriveExtensionId(distManifest.key);
  const shots = parseShotList(fs.readFileSync(SHOT_LIST_FILE, 'utf8'));
  if (shots.length === 0) {
    console.error('capture: no frames parsed from ' + SHOT_LIST_FILE);
    process.exit(1);
  }
  const required = shots.filter((shot) => /^\d\d$/.test(shot.id));
  let selected = auto ? required.filter((shot) => AUTO_SHOTS[shot.id]) : required;
  if (only.length > 0) selected = shots.filter((shot) => only.includes(shot.id));
  if (selected.length === 0) {
    console.error('capture: no shots selected (known ids: ' + shots.map((s) => s.id).join(', ') + ')');
    process.exit(1);
  }
  fs.mkdirSync(STAGING, { recursive: true });
  const { chromium } = require('@playwright/test');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-shot-profile-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: VIEWPORT,
    args: [
      '--disable-extensions-except=' + DIST,
      '--load-extension=' + DIST,
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });
  const environment = collectEnvironment(context, distManifest.version);
  const rl = auto ? null : readline.createInterface({ input: process.stdin, output: process.stdout });
  const captured = [];
  try {
    for (const shot of selected) {
      const page = await context.newPage();
      const autoConfig = auto ? AUTO_SHOTS[shot.id] : null;
      const url = auto ? 'chrome-extension://' + extensionId + '/' + autoConfig.path : surfaceUrl(shot, extensionId);
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      let prompt = shot.prompt;
      let localAiState = 'not recorded (auto draft)';
      let redactions = 'operator review pending';
      if (auto) {
        await prepareAutoShot(page, autoConfig);
        localAiState = await readAutoLocalAiState(page, autoConfig);
      } else {
        console.log('');
        console.log('[shot ' + shot.id + '] ' + shot.title);
        console.log('  surface: ' + shot.surface);
        console.log('  prompt per docs/release/synthetic-prompts.md (list says: ' + shot.prompt + ')');
        const promptAnswer = await ask(rl, '  prompt id used [' + shot.prompt + ']: ');
        if (promptAnswer) prompt = promptAnswer;
        localAiState = await ask(rl, '  local ai state shown: ');
        redactions = (await ask(rl, '  redactions confirmed? [y/n]: ')).toLowerCase();
      }
      const frame = await saveFrame(page, shot);
      appendCaptureLog({ shot: shot, prompt: prompt, localAiState: localAiState, redactions: redactions, environment: environment, frame: frame });
      captured.push(frame.file);
      await page.close();
    }
  } finally {
    if (rl) rl.close();
    await context.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
  console.log('');
  console.log('capture: ' + captured.length + ' frame(s) in ' + path.relative(ROOT, STAGING) + path.sep);
  for (const file of captured) console.log('  ' + file);
  console.log('capture: staging is unreviewed - apply the checklist in docs/release/screenshot-script.md before upload');
}

if (require.main === module) main();

module.exports = { deriveExtensionId: deriveExtensionId, slugify: slugify, parseShotList: parseShotList, surfaceUrl: surfaceUrl, frameFilename: frameFilename };
