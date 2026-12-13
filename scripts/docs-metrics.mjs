/**
 * Generates docs/status/metrics.json from the real test runs.
 *
 * The docs must not hand-maintain test counts: this script records the
 * authoritative numbers, and scripts/check-doc-metrics.js fails when an inline
 * number in the documentation drifts from them.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cacheDir = path.join(root, 'benchmarks', 'cache');
const jestJsonPath = path.join(cacheDir, 'jest-metrics.json');
mkdirSync(cacheDir, { recursive: true });

execFileSync(
  'npx',
  ['jest', '--config', 'jest.config.js', '--runInBand', '--json', `--outputFile=${jestJsonPath}`],
  { cwd: root, stdio: 'ignore' }
);
const jestResult = JSON.parse(readFileSync(jestJsonPath, 'utf8'));

const goOutput = execFileSync('go', ['test', './...', '-json'], {
  cwd: path.join(root, 'native-messaging-host'),
  encoding: 'utf8',
});
const goTests = goOutput
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line))
  .filter((event) => event.Action === 'pass' && typeof event.Test === 'string').length;

const metrics = {
  generatedAt: new Date().toISOString(),
  gitCommit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  jest: { suites: jestResult.numTotalTestSuites, tests: jestResult.numTotalTests },
  go: { tests: goTests },
};

writeFileSync(path.join(root, 'docs/status/metrics.json'), `${JSON.stringify(metrics, null, 2)}\n`);
console.log(
  `docs metrics: ${metrics.jest.tests} Jest tests in ${metrics.jest.suites} suites, ${metrics.go.tests} Go tests`
);
