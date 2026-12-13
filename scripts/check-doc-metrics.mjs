/**
 * Fails when an inline test count in docs/ drifts from docs/status/metrics.json.
 *
 * Lines that are explicitly historical (dated, versioned, or marked "Stand")
 * are skipped: they describe a past state on purpose. Run
 * `npm run docs:metrics` to refresh the authoritative numbers.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const metricsPath = path.join(root, 'docs/status/metrics.json');

if (!existsSync(metricsPath)) {
  console.log('doc metrics: docs/status/metrics.json missing; run npm run docs:metrics');
  process.exit(0);
}
const metrics = JSON.parse(readFileSync(metricsPath, 'utf8'));

function* markdownFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'archive') yield* markdownFiles(full);
    } else if (entry.name.endsWith('.md')) {
      yield full;
    }
  }
}

const toNumber = (raw) => Number(raw.replace(/[.,]/g, ''));
const patterns = [
  { label: 'Jest tests', regex: /(\d[\d.,]*)\s+Jest(?:-|\s)?(?:Tests|tests)/g, expected: metrics.jest.tests },
  { label: 'Go tests', regex: /(\d[\d.,]*)\s+Go(?:-|\s)?(?:Tests|tests)/g, expected: metrics.go.tests },
];
const isHistorical = (line) =>
  /20\d\d-\d\d-\d\d|v\d+\.\d+\.\d+|Stand|histor|generated test report/i.test(line);

const problems = [];
for (const file of markdownFiles(path.join(root, 'docs'))) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    if (isHistorical(line)) return;
    for (const { label, regex, expected } of patterns) {
      regex.lastIndex = 0;
      let match;
      while ((match = regex.exec(line)) !== null) {
        if (toNumber(match[1]) !== expected) {
          problems.push(
            `${path.relative(root, file)}:${index + 1}: ${label} ${match[1]} != ${expected}`
          );
        }
      }
    }
  });
}

if (problems.length > 0) {
  console.error('Documentation metrics drifted:');
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error('Run npm run docs:metrics and update the numbers, or mark the line as historical.');
  process.exit(1);
}
console.log('Documentation metrics match docs/status/metrics.json.');
