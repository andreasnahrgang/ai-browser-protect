import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { ExtensionHarness } from './harness';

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

test('freezes the full extension detection pipeline output', async () => {
  const harness = await ExtensionHarness.launch({
    buildDir: path.resolve('dist'),
    headless: true,
    viewport: { width: 1200, height: 800 },
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    deepDiagnostics: false,
    recordTrace: false,
  });
  try {
    await harness.configure({ nerProvider: 'off', enabled: true });
    const corpus = JSON.parse(
      readFileSync(path.resolve('conformance/corpus.json'), 'utf8'),
    ) as Array<{ id: string; text: string }>;
    const records = [];
    for (const entry of corpus) {
      const { spans } = await harness.detectPii(entry.text, {
        ner_enabled: false,
        ner_provider: 'off',
      });
      records.push({
        id: entry.id,
        text: entry.text,
        nerProvider: 'off',
        spans: spans
          .map(({ entity_type, start, end, source }) => ({ entity_type, start, end, source }))
          .sort((a, b) => a.start - b.start || a.end - b.end),
      });
    }

    const goldenPath = path.resolve('conformance/extension-pipeline-golden.json');
    if (process.env.PG_UPDATE_GOLDEN === '1') {
      mkdirSync(path.dirname(goldenPath), { recursive: true });
      writeFileSync(goldenPath, `${JSON.stringify(records, null, 2)}\n`);
    }
    expect(existsSync(goldenPath)).toBe(true);
    expect(records).toEqual(JSON.parse(readFileSync(goldenPath, 'utf8')));
  } finally {
    await harness.close();
  }
});

test('freezes the full extension NER pipeline output', async () => {
  // Prepared model assets are gitignored; skip when the model-free build was used (CI DAST).
  test.skip(
    !existsSync(path.resolve('generated/models/ner/bardsai-eu-pii-anonimization-multilang/config.json')),
    'prepared NER model assets are missing; run npm run prepare:model:bardsai to enable this test'
  );
  test.setTimeout(180_000);
  const harness = await ExtensionHarness.launch({
    buildDir: path.resolve('dist'),
    headless: true,
    viewport: { width: 1200, height: 800 },
    locale: 'en-US',
    timezoneId: 'Europe/Berlin',
    deepDiagnostics: false,
    recordTrace: false,
  });
  try {
    await harness.configure({ nerProvider: 'transformers', enabled: true });
    // Warm the NER pipeline so the frozen spans do not race the first model load.
    await harness.detectPii('Warmup: Anna Müller wohnt in München.', {
      ner_enabled: true,
      ner_provider: 'transformers',
    });
    const corpus = JSON.parse(
      readFileSync(path.resolve('conformance/corpus.json'), 'utf8'),
    ) as Array<{ id: string; text: string }>;
    const records = [];
    for (const entry of corpus) {
      const { spans } = await harness.detectPii(entry.text, {
        ner_enabled: true,
        ner_provider: 'transformers',
      });
      records.push({
        id: entry.id,
        text: entry.text,
        nerProvider: 'transformers',
        spans: spans
          .map(({ entity_type, start, end, source }) => ({ entity_type, start, end, source }))
          .sort((a, b) => a.start - b.start || a.end - b.end),
      });
    }

    const goldenPath = path.resolve('conformance/extension-pipeline-ner-golden.json');
    if (process.env.PG_UPDATE_GOLDEN === '1') {
      mkdirSync(path.dirname(goldenPath), { recursive: true });
      writeFileSync(goldenPath, `${JSON.stringify(records, null, 2)}\n`);
    }
    expect(existsSync(goldenPath)).toBe(true);
    expect(records).toEqual(JSON.parse(readFileSync(goldenPath, 'utf8')));
  } finally {
    await harness.close();
  }
});
