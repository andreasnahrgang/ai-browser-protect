/**
 * Test 6: the content script keeps managed policy after a raw local write.
 *
 * The container serves a synthetic page at the real `https://chatgpt.com/`
 * origin, loads the enterprise build, and mounts a managed policy with
 * `enabled: false`. The script:
 *   1. confirms the chip is "Protection is off",
 *   2. raw-writes `pg_settings.enabled = true` from the service worker,
 *   3. confirms the chip stays off and the managed policy still wins,
 *   4. dispatches a paste and confirms it was not intercepted.
 *
 * This verifies the policy/content-script regression path, not the real
 * ChatGPT DOM. Run the smoke checklist against a real account for that.
 */

import { chromium } from 'playwright';

const CDP = process.env.TEST6_CDP ?? 'http://127.0.0.1:9338';
const EXTENSION_ID = 'gpjhocajjbfabmaamiabdnnmckfapbkl';

function fail(message) {
  console.error(`FAIL Test 6: ${message}`);
  process.exitCode = 1;
}

const browser = await chromium.connectOverCDP(CDP);
try {
  const context = browser.contexts()[0];
  if (!context) throw new Error('no browser context');

  const page = context.pages().find((candidate) => candidate.url().startsWith('https://chatgpt.com'));
  if (!page) throw new Error('chatgpt.com fixture page not found');

  const readChip = () => page.evaluate(() => {
    const host = document.getElementById('pg-page-status-chip-host');
    return host?.shadowRoot?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  });

  let before = null;
  for (let i = 0; i < 30; i += 1) {
    before = await readChip();
    if (before?.includes('Protection is off')) break;
    await page.waitForTimeout(500);
  }
  if (!before?.includes('Protection is off')) {
    fail(`expected the disabled chip before the raw write, got: ${before}`);
    throw new Error('precondition failed');
  }

  const worker = context.serviceWorkers().find((candidate) => candidate.url().includes('service-worker.js'));
  if (!worker) throw new Error('extension service worker not found');

  const policyBefore = await worker.evaluate(async () => chrome.storage.managed.get(null));
  if (policyBefore.enabled !== false) {
    fail(`expected managed enabled=false, got ${JSON.stringify(policyBefore)}`);
    throw new Error('precondition failed');
  }

  await worker.evaluate(async () => {
    const current = (await chrome.storage.local.get('pg_settings')).pg_settings;
    await chrome.storage.local.set({
      pg_settings: { ...current, enabled: true, minConfidence: 0.31 },
    });
  });

  await page.waitForTimeout(2500);

  const localAfter = await worker.evaluate(async () => chrome.storage.local.get('pg_settings'));
  const policyAfter = await worker.evaluate(async () => chrome.storage.managed.get(null));
  const after = await readChip();

  if (localAfter.pg_settings.enabled !== true) {
    fail('the raw local write did not land');
    throw new Error('raw write failed');
  }
  if (policyAfter.enabled !== false) {
    fail('the managed policy changed unexpectedly');
    throw new Error('policy changed');
  }
  if (!after?.includes('Protection is off')) {
    fail(`the content script applied the raw local write; chip: ${after}`);
    throw new Error('policy precedence failed');
  }

  const paste = await page.evaluate(() => {
    const target = document.getElementById('prompt-textarea');
    const event = new Event('paste', { bubbles: true, cancelable: true, composed: true });
    Object.defineProperty(event, 'clipboardData', {
      value: {
        getData: () => 'Synthetic test text with alice@example.com that must not be intercepted.',
      },
    });
    target.dispatchEvent(event);
    return {
      prevented: event.defaultPrevented,
      observedPrevented: window.__pgPastePrevented,
      observedEvents: window.__pgPasteEvents,
    };
  });

  if (paste.prevented || paste.observedPrevented) {
    fail(`the paste was intercepted while the policy disabled protection: ${JSON.stringify(paste)}`);
    throw new Error('paste interception failed');
  }

  console.log('PASS Test 6');
  console.log('  chip before : Protection is off');
  console.log('  chip after  : Protection is off');
  console.log(`  local raw write: enabled=${localAfter.pg_settings.enabled}, minConfidence=${localAfter.pg_settings.minConfidence}`);
  console.log(`  managed policy: enabled=${policyAfter.enabled}`);
  console.log(`  paste: prevented=${paste.prevented}, observedPrevented=${paste.observedPrevented}`);
  console.log('  scope: synthetic page at the exact origin; real-site smoke test remains separate.');
} finally {
  await browser.close();
}
