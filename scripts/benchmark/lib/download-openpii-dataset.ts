/**
 * Download AI4Privacy OpenPII dataset files into the local benchmark cache.
 *
 * Run through `scripts/run-typescript-tool.js` (see
 * `npm run benchmark:openpii:download`), which supplies the CommonJS
 * transpiler this project's tooling runs on.
 */

import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';

import { ArgCursor } from './cli-args';

const ROOT = path.resolve(__dirname, '../../..');
export const DEFAULT_DATASET = 'ai4privacy/pii-masking-openpii-1m';
export const DEFAULT_REVISION = 'main';
export const DEFAULT_CACHE_DIR = path.join(ROOT, 'benchmarks', 'cache', 'openpii');
export const DEFAULT_FILES = ['data/train.jsonl', 'data/validation.jsonl'];
export const MANIFEST_FILE = 'manifest.json';

export interface DownloadOptions {
  cacheDir: string;
  dataset: string;
  revision: string;
  files: string[];
  force: boolean;
  help: boolean;
}

export interface DownloadResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  body: unknown;
  json(): Promise<unknown>;
}

export type FetchLike = (url: string) => Promise<DownloadResponse>;

export interface DownloadDeps {
  fetch?: FetchLike;
  now?: () => Date;
  write?: (message: string) => void;
}

export interface DatasetRepoInfo {
  sha?: unknown;
  id?: unknown;
  siblings?: Array<{ lfs?: { oid?: unknown } }>;
}

interface ManifestFileEntry {
  repoPath: string;
  path: string;
  url: string;
  bytes: number;
  state: 'skipped' | 'downloaded';
  skipped: boolean;
  downloaded: boolean;
}

export interface OpenPiiManifest {
  dataset: string;
  requestedRevision: string;
  revision: string;
  resolvedRevision?: string;
  sourceUrl: string;
  cacheDir: string;
  downloadedAt: string;
  files: ManifestFileEntry[];
}

export function usage(): string {
  return `
Download AI4Privacy OpenPII dataset files into the local ignored benchmark cache.

Usage:
  node scripts/run-typescript-tool.js scripts/benchmark/lib/run-download-openpii-dataset.ts [--cache-dir <path>] [--dataset <id>] [--revision <rev>] [--file <path>] [--force]

Options:
  --cache-dir <path>  Cache directory. Default: benchmarks/cache/openpii
  --dataset <id>      Hugging Face dataset id. Default: ${DEFAULT_DATASET}
  --revision <rev>    Hugging Face revision or commit. Default: ${DEFAULT_REVISION}
  --file <path>       Dataset repository file to download. Repeatable.
  --force             Redownload files that already exist.
  --help              Show this help.
`.trim();
}

export function parseArgs(argv: string[]): DownloadOptions {
  const options: DownloadOptions = {
    cacheDir: DEFAULT_CACHE_DIR,
    dataset: DEFAULT_DATASET,
    revision: DEFAULT_REVISION,
    files: [],
    force: false,
    help: false,
  };

  const args = new ArgCursor(argv);
  while (!args.done) {
    const arg = args.next();

    switch (arg) {
      case '--cache-dir':
        options.cacheDir = path.resolve(ROOT, args.value());
        break;
      case '--dataset':
        options.dataset = args.value();
        break;
      case '--revision':
        options.revision = args.value();
        break;
      case '--file':
        options.files.push(args.value());
        break;
      case '--force':
        options.force = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  if (options.files.length === 0) options.files = [...DEFAULT_FILES];
  validateOptions(options);
  return options;
}

function validateOptions(options: DownloadOptions): void {
  if (options.help) return;
  if (!options.dataset || options.dataset.startsWith('-')) {
    throw new Error('--dataset must be a non-empty dataset id.');
  }
  if (!options.revision || options.revision.startsWith('-')) {
    throw new Error('--revision must be a non-empty revision.');
  }
  for (const repoFile of options.files) {
    normalizeRepoPath(repoFile);
  }
}

export async function downloadOpenPiiDataset(
  options: DownloadOptions,
  deps: DownloadDeps = {},
): Promise<{ manifest: OpenPiiManifest; manifestPath: string }> {
  const activeFetch = deps.fetch ?? (globalThis.fetch as FetchLike | undefined);
  const now = deps.now ?? (() => new Date());
  const write = deps.write ?? (() => {});

  if (typeof activeFetch !== 'function') {
    throw new Error('No fetch implementation is available in this Node runtime.');
  }

  try {
    fs.mkdirSync(options.cacheDir, { recursive: true });
  } catch (error) {
    throw new Error(`Unable to create cache directory ${options.cacheDir}: ${errorMessage(error)}`);
  }

  const repo = await fetchDatasetInfo(options.dataset, options.revision, activeFetch);
  const manifest: OpenPiiManifest = {
    dataset: options.dataset,
    requestedRevision: options.revision,
    revision: options.revision,
    resolvedRevision: resolveRevision(repo),
    sourceUrl: datasetUrl(options.dataset),
    cacheDir: toRootRelativePath(options.cacheDir),
    downloadedAt: now().toISOString(),
    files: [],
  };

  for (const repoFile of options.files) {
    const normalizedRepoFile = normalizeRepoPath(repoFile);
    const url = datasetFileUrl(options.dataset, options.revision, normalizedRepoFile);
    const targetPath = path.join(options.cacheDir, normalizedRepoFile);

    if (fs.existsSync(targetPath) && !options.force) {
      const stat = fs.statSync(targetPath);
      manifest.files.push({
        repoPath: normalizedRepoFile,
        path: toRootRelativePath(targetPath),
        url,
        bytes: stat.size,
        state: 'skipped',
        skipped: true,
        downloaded: false,
      });
      write(`Using cached ${toRootRelativePath(targetPath)}\n`);
      continue;
    }

    write(`Downloading ${normalizedRepoFile}...\n`);
    await downloadFile(url, targetPath, activeFetch);
    const stat = fs.statSync(targetPath);
    manifest.files.push({
      repoPath: normalizedRepoFile,
      path: toRootRelativePath(targetPath),
      url,
      bytes: stat.size,
      state: 'downloaded',
      skipped: false,
      downloaded: true,
    });
  }

  const manifestPath = path.join(options.cacheDir, MANIFEST_FILE);
  try {
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  } catch (error) {
    throw new Error(`Unable to write manifest ${manifestPath}: ${errorMessage(error)}`);
  }
  write(`Manifest: ${toRootRelativePath(manifestPath)}\n`);
  return { manifest, manifestPath };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  await downloadOpenPiiDataset(options, {
    write: (message) => process.stdout.write(message),
  });
}

export async function fetchDatasetInfo(
  dataset: string,
  revision: string,
  activeFetch: FetchLike = globalThis.fetch as FetchLike,
): Promise<DatasetRepoInfo | null> {
  const url = `https://huggingface.co/api/datasets/${encodePathSegments(dataset)}/revision/${encodeURIComponent(revision)}`;
  try {
    const response = await activeFetch(url);
    if (!response.ok) return null;
    return (await response.json()) as DatasetRepoInfo;
  } catch {
    return null;
  }
}

export async function downloadFile(
  url: string,
  targetPath: string,
  activeFetch: FetchLike = globalThis.fetch as FetchLike,
): Promise<void> {
  const response = await activeFetch(url);
  if (!response.ok || !response.body) {
    throw new Error(
      `Failed to download ${url}: HTTP ${response.status} ${response.statusText ?? ''}`.trim(),
    );
  }

  const tempPath = `${targetPath}.tmp`;
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  } catch (error) {
    throw new Error(
      `Unable to prepare download directory ${path.dirname(targetPath)}: ${errorMessage(error)}`,
    );
  }

  try {
    await pipeline(readableBody(response.body), fs.createWriteStream(tempPath));
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw new Error(`Unable to write downloaded file ${targetPath}: ${errorMessage(error)}`);
  }

  try {
    fs.renameSync(tempPath, targetPath);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw new Error(`Unable to finalize downloaded file ${targetPath}: ${errorMessage(error)}`);
  }
}

function readableBody(body: unknown): NodeJS.ReadableStream {
  if (typeof (body as { pipe?: unknown }).pipe === 'function') {
    return body as NodeJS.ReadableStream;
  }
  const webBody = body as { getReader?: () => unknown } | null;
  if (Readable.fromWeb && webBody && typeof webBody.getReader === 'function') {
    return Readable.fromWeb(body as Parameters<typeof Readable.fromWeb>[0]);
  }
  return Readable.from(body as Iterable<unknown>);
}

function datasetUrl(dataset: string): string {
  return `https://huggingface.co/datasets/${encodePathSegments(dataset)}`;
}

export function datasetFileUrl(dataset: string, revision: string, repoFile: string): string {
  return `${datasetUrl(dataset)}/resolve/${encodeURIComponent(revision)}/${encodePathSegments(repoFile)}`;
}

function encodePathSegments(value: string): string {
  return String(value)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function normalizeRepoPath(repoFile: string): string {
  if (!repoFile || repoFile.startsWith('-')) {
    throw new Error('--file must be a non-empty repository path.');
  }
  if (path.isAbsolute(repoFile)) {
    throw new Error(`Dataset file paths must be repository-relative: ${repoFile}`);
  }
  const normalized = repoFile.split('\\').join('/');
  if (normalized.split('/').includes('..')) {
    throw new Error(`Dataset file paths cannot traverse directories: ${repoFile}`);
  }
  return normalized;
}

function resolveRevision(repo: DatasetRepoInfo | null): string | undefined {
  const candidate = repo?.sha ?? repo?.id ?? repo?.siblings?.[0]?.lfs?.oid;
  return typeof candidate === 'string' ? candidate : undefined;
}

function toRootRelativePath(filePath: string): string {
  return path.relative(ROOT, filePath).split(path.sep).join('/');
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
