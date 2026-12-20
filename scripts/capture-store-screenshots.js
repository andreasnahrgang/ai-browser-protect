'use strict';

// Store screenshot capture tool. Shots and naming follow
// docs/release/screenshot-shot-list.md; frames and their metadata land in
// screenshots/staging/ (gitignored) for operator review per
// docs/release/screenshot-script.md.
//
//   node scripts/capture-store-screenshots.js --auto   no-account drafts (07, 09, 10)
//   node scripts/capture-store-screenshots.js          assist mode: the operator stages every frame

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
const AUTO_SHOTS = {
  '07': 'popup/popup.html',
  '09': 'options/options.html',
  '10': 'options/options.html',
};
// Pinned by the manifest key; update together if the extension id changes.
const EXTENSION_ID = 'gpjhocajjbfabmaamiabdnnmckfapbkl';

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
    .filter((cells) => /^\d\d$/.test(cells[1] || ''))
    .map((cells) => ({ id: cells[1], title: cells[2], surface: cells[3], prompt: cells[4] }));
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
  const manifestVersion = JSON.parse(fs.readFileSync(path.join(DIST, 'manifest.json'), 'utf8')).version;
  const packageVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  if (manifestVersion !== packageVersion) {
    console.error('capture: dist ' + manifestVersion + ' != package ' + packageVersion + ' - rebuild with npm run build:ext');
    process.exit(1);
  }
  const shots = parseShotList(fs.readFileSync(SHOT_LIST_FILE, 'utf8'));
  if (shots.length === 0) {
    console.error('capture: no frames parsed from ' + SHOT_LIST_FILE);
    process.exit(1);
  }
  let selected = auto ? shots.filter((shot) => AUTO_SHOTS[shot.id]) : shots;
  if (only.length > 0) selected = selected.filter((shot) => only.includes(shot.id));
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
  const environment = collectEnvironment(context, manifestVersion);
  const rl = auto ? null : readline.createInterface({ input: process.stdin, output: process.stdout });
  const captured = [];
  try {
    for (const shot of selected) {
      const page = await context.newPage();
      const url = auto ? 'chrome-extension://' + EXTENSION_ID + '/' + AUTO_SHOTS[shot.id] : 'about:blank';
      await page.goto(url, { waitUntil: 'load', timeout: 30000 });
      let prompt = shot.prompt;
      let localAiState = 'not recorded (auto draft)';
      let redactions = 'operator review pending';
      if (auto) {
        await page.waitForTimeout(800);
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

module.exports = { slugify: slugify, parseShotList: parseShotList, frameFilename: frameFilename };
