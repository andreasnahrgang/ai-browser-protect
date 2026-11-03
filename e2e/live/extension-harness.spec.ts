import { access } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { clickExtensionShadowControl } from './harness/closed-shadow-control';
import { ExtensionHarness } from './harness/harness';

const HARNESS_PAGE_HTML = `<!doctype html>
<html>
  <body>
    <main>
      <form>
        <textarea id="prompt-textarea" style="width: 400px; height: 80px"></textarea>
        <button type="submit">Send</button>
      </form>
      <div data-message-author-role="assistant">Previous answer</div>
    </main>
  </body>
</html>`;

test('loads the unpacked extension, configures storage, and removes its temporary profile', async () => {
  const buildDir = path.resolve('dist');
  await access(path.join(buildDir, 'manifest.json'));
  const harness = await ExtensionHarness.launch({
    buildDir,
    headless: true,
    viewport: { width: 1200, height: 800 },
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    deepDiagnostics: false,
    recordTrace: false,
  });
  const profileDir = harness.profileDir;
  try {
    expect(harness.extensionId).toMatch(/^[a-p]{32}$/);
    await harness.configure({ nerProvider: 'off', enabled: true });
    const settings = await harness.serviceWorker.evaluate(async () => {
      const result = await chrome.storage.local.get('pg_settings');
      return result.pg_settings as { nerProvider?: string; enabled?: boolean };
    });
    expect(settings).toMatchObject({ nerProvider: 'off', enabled: true });
  } finally {
    await harness.close();
  }
  await expect(access(profileDir)).rejects.toThrow();
});

test('pastes, reviews, and confirms through the extension without leaking the raw value', async () => {
  const buildDir = path.resolve('dist');
  await access(path.join(buildDir, 'manifest.json'));
  const harness = await ExtensionHarness.launch({
    buildDir,
    headless: true,
    viewport: { width: 1200, height: 800 },
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    deepDiagnostics: false,
    recordTrace: false,
  });
  try {
    await harness.configure({ nerProvider: 'off', enabled: true });

    // The content script only injects on the sites the manifest lists, so a
    // local fixture would never exercise it. Serving fixture markup from the
    // chatgpt.com origin gives the real extension a real page to run on.
    await harness.page.route('https://chatgpt.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: HARNESS_PAGE_HTML }),
    );
    await harness.page.goto('https://chatgpt.com/harness');

    const rawValue = 'contact jane.doe@example.invalid for details';
    const pageAcceptedPaste = await harness.page.evaluate((text) => {
      const input = document.getElementById('prompt-textarea') as HTMLTextAreaElement;
      input.focus();
      const data = new DataTransfer();
      data.setData('text/plain', text);
      return input.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
          composed: true,
        }),
      );
    }, rawValue);
    // `false` means a capture listener called preventDefault: the extension
    // held the paste for review instead of letting the page insert it.
    expect(pageAcceptedPaste).toBe(false);

    await expect(harness.page.locator('#pg-review-overlay-host')).toHaveCount(1, {
      timeout: 30_000,
    });
    await clickExtensionShadowControl(harness.page, '#pg-review-overlay-host', {
      id: 'pg-confirm-btn',
    });

    const composerValue = () =>
      harness.page.evaluate(
        () => (document.getElementById('prompt-textarea') as HTMLTextAreaElement).value,
      );
    await expect.poll(composerValue, { timeout: 15_000 }).toContain('[EMAIL_1]');
    expect(await composerValue()).not.toContain('jane.doe@example.invalid');
    await expect(harness.page.locator('#pg-review-overlay-host')).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test('gives each browser harness a fresh temporary profile', async () => {
  const options = {
    buildDir: path.resolve('dist'),
    headless: true,
    viewport: { width: 1200, height: 800 },
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    deepDiagnostics: false,
    recordTrace: false,
  } as const;
  const first = await ExtensionHarness.launch(options);
  const firstProfile = first.profileDir;
  await first.close();
  const second = await ExtensionHarness.launch(options);
  try {
    expect(second.profileDir).not.toBe(firstProfile);
  } finally {
    await second.close();
  }
});
