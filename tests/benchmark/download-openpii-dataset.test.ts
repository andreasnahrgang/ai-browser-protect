import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

import {
  DEFAULT_CACHE_DIR,
  DEFAULT_DATASET,
  DEFAULT_FILES,
  DEFAULT_REVISION,
  MANIFEST_FILE,
  datasetFileUrl,
  downloadFile,
  downloadOpenPiiDataset,
  fetchDatasetInfo,
  main,
  parseArgs,
  usage,
  type DownloadOptions,
  type DownloadResponse,
  type FetchLike,
} from '../../scripts/benchmark/lib/download-openpii-dataset';

const REPO_ROOT = resolve(__dirname, '..', '..');

let tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'openpii-download-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  tempDirs = [];
});

function response(
  body: unknown,
  init: { ok?: boolean; status?: number; statusText?: string; json?: unknown } = {},
): DownloadResponse {
  const { ok = true, status = 200, statusText = 'OK', json = {} } = init;
  return { ok, status, statusText, body, json: async () => json };
}

function textResponse(content: string): DownloadResponse {
  return response(new Response(content).body);
}

function options(cacheDir: string, overrides: Partial<DownloadOptions> = {}): DownloadOptions {
  return {
    cacheDir,
    dataset: DEFAULT_DATASET,
    revision: DEFAULT_REVISION,
    files: [...DEFAULT_FILES],
    force: false,
    help: false,
    ...overrides,
  };
}

function fetchFor(files: Record<string, string>): jest.Mock<Promise<DownloadResponse>, [string]> {
  return jest.fn(async (url: string): Promise<DownloadResponse> => {
    if (url.includes('/api/datasets/')) return response(null, { json: { sha: 'resolved-sha' } });
    const repoPath = Object.keys(files).find((candidate) => url.endsWith(`/${candidate}`));
    if (!repoPath) return response(null, { ok: false, status: 404, statusText: 'Not Found' });
    return textResponse(files[repoPath]);
  });
}

describe('parseArgs', () => {
  test('defaults target the repo benchmark cache and curated files', () => {
    const parsed = parseArgs([]);

    expect(parsed).toEqual({
      cacheDir: join(REPO_ROOT, 'benchmarks', 'cache', 'openpii'),
      dataset: DEFAULT_DATASET,
      revision: DEFAULT_REVISION,
      files: [...DEFAULT_FILES],
      force: false,
      help: false,
    });
    expect(DEFAULT_CACHE_DIR).toBe(join(REPO_ROOT, 'benchmarks', 'cache', 'openpii'));
  });

  test('parses cache dir, dataset, revision, repeated files, and force', () => {
    const parsed = parseArgs([
      '--cache-dir',
      'tmp/cache',
      '--dataset',
      'org/data',
      '--revision',
      'abc123',
      '--file',
      'data/a.jsonl',
      '--file',
      'data/b.jsonl',
      '--force',
    ]);

    expect(parsed.cacheDir).toBe(resolve(REPO_ROOT, 'tmp/cache'));
    expect(parsed.dataset).toBe('org/data');
    expect(parsed.revision).toBe('abc123');
    expect(parsed.files).toEqual(['data/a.jsonl', 'data/b.jsonl']);
    expect(parsed.force).toBe(true);
  });

  test('rejects unknown flags and flags without values', () => {
    expect(() => parseArgs(['--nope'])).toThrow('Unknown option: --nope');
    expect(() => parseArgs(['--file'])).toThrow('--file requires a value.');
    expect(() => parseArgs(['--cache-dir', '--force'])).toThrow('--cache-dir requires a value.');
  });

  test('rejects repository paths that escape the dataset root', () => {
    expect(() => parseArgs(['--file', '../secrets.jsonl'])).toThrow(
      'Dataset file paths cannot traverse directories: ../secrets.jsonl',
    );
    expect(() => parseArgs(['--file', '/etc/passwd'])).toThrow(
      'Dataset file paths must be repository-relative: /etc/passwd',
    );
  });
});

describe('datasetFileUrl', () => {
  test('encodes the dataset, revision, and repo path segments', () => {
    expect(datasetFileUrl('org/data', 'rev/1', 'data/train file.jsonl')).toBe(
      'https://huggingface.co/datasets/org/data/resolve/rev%2F1/data/train%20file.jsonl',
    );
  });
});

describe('fetchDatasetInfo', () => {
  test('returns the repo metadata for a reachable revision', async () => {
    const fetchMock = fetchFor({});

    await expect(fetchDatasetInfo('org/data', 'rev 1', fetchMock)).resolves.toEqual({
      sha: 'resolved-sha',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://huggingface.co/api/datasets/org/data/revision/rev%201',
    );
  });

  test('returns null when the revision is missing or the request fails', async () => {
    const missing = jest.fn(async () => response(null, { ok: false, status: 404 }));
    const offline = jest.fn(async () => {
      throw new Error('offline');
    });

    await expect(fetchDatasetInfo('org/data', 'main', missing)).resolves.toBeNull();
    await expect(fetchDatasetInfo('org/data', 'main', offline)).resolves.toBeNull();
  });
});

describe('downloadOpenPiiDataset', () => {
  test('downloads missing files and records them in the manifest', async () => {
    const cacheDir = makeTempDir();
    const fetchMock = fetchFor({
      'data/train.jsonl': 'train\n',
      'data/validation.jsonl': 'val\n',
    });
    const write = jest.fn();

    const { manifest, manifestPath } = await downloadOpenPiiDataset(options(cacheDir), {
      fetch: fetchMock,
      now: () => new Date('2026-01-02T03:04:05.000Z'),
      write,
    });

    expect(readFileSync(join(cacheDir, 'data', 'train.jsonl'), 'utf8')).toBe('train\n');
    expect(readFileSync(join(cacheDir, 'data', 'validation.jsonl'), 'utf8')).toBe('val\n');
    expect(manifest).toMatchObject({
      dataset: DEFAULT_DATASET,
      requestedRevision: DEFAULT_REVISION,
      resolvedRevision: 'resolved-sha',
      downloadedAt: '2026-01-02T03:04:05.000Z',
    });
    expect(manifest.files).toEqual([
      expect.objectContaining({
        repoPath: 'data/train.jsonl',
        bytes: 6,
        state: 'downloaded',
        skipped: false,
        downloaded: true,
      }),
      expect.objectContaining({
        repoPath: 'data/validation.jsonl',
        bytes: 4,
        state: 'downloaded',
        skipped: false,
        downloaded: true,
      }),
    ]);
    expect(JSON.parse(readFileSync(manifestPath, 'utf8'))).toEqual(manifest);
    expect(write).toHaveBeenCalledWith('Downloading data/train.jsonl...\n');
    expect(write).toHaveBeenCalledWith(expect.stringContaining(`${MANIFEST_FILE}`));
  });

  test('reuses cached files without re-downloading them', async () => {
    const cacheDir = makeTempDir();
    mkdirSync(join(cacheDir, 'data'), { recursive: true });
    writeFileSync(join(cacheDir, 'data', 'train.jsonl'), 'cached');
    const fetchMock = fetchFor({ 'data/train.jsonl': 'fresh' });
    const write = jest.fn();

    const { manifest } = await downloadOpenPiiDataset(
      options(cacheDir, { files: ['data/train.jsonl'] }),
      { fetch: fetchMock, write },
    );

    expect(manifest.files).toEqual([
      expect.objectContaining({
        repoPath: 'data/train.jsonl',
        bytes: 6,
        state: 'skipped',
        skipped: true,
        downloaded: false,
      }),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(readFileSync(join(cacheDir, 'data', 'train.jsonl'), 'utf8')).toBe('cached');
    expect(write).toHaveBeenCalledWith(expect.stringContaining('Using cached '));
  });

  test('force re-downloads files that already exist', async () => {
    const cacheDir = makeTempDir();
    mkdirSync(join(cacheDir, 'data'), { recursive: true });
    writeFileSync(join(cacheDir, 'data', 'train.jsonl'), 'cached');
    const fetchMock = fetchFor({ 'data/train.jsonl': 'fresh' });

    await downloadOpenPiiDataset(options(cacheDir, { files: ['data/train.jsonl'], force: true }), {
      fetch: fetchMock,
      write: jest.fn(),
    });

    expect(readFileSync(join(cacheDir, 'data', 'train.jsonl'), 'utf8')).toBe('fresh');
  });

  test('reports a cache directory that cannot be created', async () => {
    const parent = makeTempDir();
    const cacheDir = join(parent, 'cache-file');
    writeFileSync(cacheDir, 'not a directory');

    await expect(
      downloadOpenPiiDataset(options(cacheDir), { fetch: jest.fn() as FetchLike }),
    ).rejects.toThrow(`Unable to create cache directory ${cacheDir}:`);
  });

  test('fails loudly when the runtime has no fetch', async () => {
    const original = globalThis.fetch;
    // @ts-expect-error -- simulate a runtime without fetch
    globalThis.fetch = undefined;

    try {
      await expect(
        downloadOpenPiiDataset(options(makeTempDir()), { fetch: undefined }),
      ).rejects.toThrow('No fetch implementation is available in this Node runtime.');
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('downloadFile', () => {
  test('reports a failed HTTP response without leaving a file', async () => {
    const cacheDir = makeTempDir();
    const fetchMock = jest.fn(async () =>
      response(null, { ok: false, status: 500, statusText: 'Server Error' }),
    );
    const target = join(cacheDir, 'data', 'train.jsonl');

    await expect(downloadFile('https://example.test/train', target, fetchMock)).rejects.toThrow(
      'Failed to download https://example.test/train: HTTP 500 Server Error',
    );
    expect(() => readFileSync(target)).toThrow();
  });
});

describe('CLI entry', () => {
  test('usage points at the TypeScript runner entry point', () => {
    expect(usage()).toContain(
      'node scripts/run-typescript-tool.js scripts/benchmark/lib/run-download-openpii-dataset.ts',
    );
  });

  test('--help prints usage without touching the cache', async () => {
    const writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      await main(['--help']);
      expect(writeSpy).toHaveBeenCalledWith(`${usage()}\n`);
    } finally {
      writeSpy.mockRestore();
    }
  });
});
