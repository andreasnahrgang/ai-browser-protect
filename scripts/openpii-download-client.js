const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

async function fetchDatasetInfo(dataset, revision, activeFetch = globalThis.fetch) {
  const url = `https://huggingface.co/api/datasets/${encodePathSegments(dataset)}/revision/${encodeURIComponent(revision)}`;
  try {
    const response = await activeFetch(url);
    if (!response.ok) return null;
    return response.json();
  } catch {
    return null;
  }
}

async function downloadFile(url, targetPath, activeFetch = globalThis.fetch) {
  const response = await activeFetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status} ${response.statusText ?? ''}`.trim());
  }

  const tempPath = `${targetPath}.tmp`;
  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  } catch (error) {
    throw new Error(`Unable to prepare download directory ${path.dirname(targetPath)}: ${error.message}`);
  }

  try {
    await pipeline(readableBody(response.body), fs.createWriteStream(tempPath));
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw new Error(`Unable to write downloaded file ${targetPath}: ${error.message}`);
  }

  try {
    fs.renameSync(tempPath, targetPath);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw new Error(`Unable to finalize downloaded file ${targetPath}: ${error.message}`);
  }
}

function readableBody(body) {
  if (typeof body.pipe === 'function') return body;
  if (Readable.fromWeb && typeof body.getReader === 'function') return Readable.fromWeb(body);
  return Readable.from(body);
}

function datasetUrl(dataset) {
  return `https://huggingface.co/datasets/${encodePathSegments(dataset)}`;
}

function datasetFileUrl(dataset, revision, repoFile) {
  return `${datasetUrl(dataset)}/resolve/${encodeURIComponent(revision)}/${encodePathSegments(repoFile)}`;
}

function encodePathSegments(value) {
  return String(value)
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function resolveRevision(repo) {
  return repo?.sha ?? repo?.id ?? repo?.siblings?.[0]?.lfs?.oid;
}

module.exports = {
  datasetFileUrl,
  datasetUrl,
  downloadFile,
  fetchDatasetInfo,
  resolveRevision,
};
