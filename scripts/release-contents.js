const fs = require('fs');
const path = require('path');

const FORBIDDEN_PACKAGE_PREFIXES = [
  '.private-docs/',
  'docs/issues/',
  'research/',
  'benchmarks/cache/',
  'benchmarks/corpora/',
  'benchmarks/results',
  'benchmarks/comparison',
  'tests-local/',
  'generated/',
  '.model-sources/',
  '.venv/',
  'coverage/',
  'node_modules/',
  'crate/pkg/',
  'crate/target/',
  'release/',
];

const FORBIDDEN_PACKAGE_FILES = new Set([
  '.DS_Store',
]);

const REQUIRED_PACKAGE_FILES = [
  'LICENSE',
  'NOTICE',
  'TERMS.html',
  'TERMS.md',
  'THIRD_PARTY_NOTICES.md',
];

function toPosixPath(value) {
  return value.split(path.sep).join('/');
}

function isForbiddenPackageEntry(relativePath) {
  if (relativePath.endsWith('.map')) return true;
  if (FORBIDDEN_PACKAGE_FILES.has(path.basename(relativePath))) return true;
  // Chrome Web Store rejects any nested file named manifest.json — it treats
  // every one as a competing extension manifest. The prepared NER model dirs
  // contain a metadata manifest.json that is not needed at runtime.
  if (relativePath !== 'manifest.json' && path.basename(relativePath) === 'manifest.json') return true;
  return FORBIDDEN_PACKAGE_PREFIXES.some((prefix) => relativePath === prefix.slice(0, -1) || relativePath.startsWith(prefix));
}

function listPackageEntries(distDir) {
  if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
    throw new Error(`Extension build output is missing: ${distDir}`);
  }

  const entries = [];
  const excluded = [];

  function walk(dir) {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const absolutePath = path.join(dir, dirent.name);
      const relativePath = toPosixPath(path.relative(distDir, absolutePath));

      if (dirent.isDirectory()) {
        walk(absolutePath);
        continue;
      }

      if (!dirent.isFile()) continue;

      if (isForbiddenPackageEntry(relativePath)) {
        excluded.push(relativePath);
        continue;
      }

      entries.push({ absolutePath, relativePath });
    }
  }

  walk(distDir);
  entries.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  excluded.sort();

  if (!entries.some((entry) => entry.relativePath === 'manifest.json')) {
    throw new Error('Package contents must include dist/manifest.json.');
  }

  const entryNames = new Set(entries.map((entry) => entry.relativePath));
  const missingRequiredFiles = REQUIRED_PACKAGE_FILES.filter((fileName) => !entryNames.has(fileName));
  if (missingRequiredFiles.length > 0) {
    throw new Error(`Package contents must include required legal files: ${missingRequiredFiles.join(', ')}.`);
  }

  return { entries, excluded };
}

module.exports = {
  FORBIDDEN_PACKAGE_PREFIXES,
  REQUIRED_PACKAGE_FILES,
  isForbiddenPackageEntry,
  listPackageEntries,
};
