/**
 * Entry point for the OpenPII detection benchmark CLI.
 *
 * Run through `scripts/run-typescript-tool.js` (see `npm run benchmark:openpii`),
 * which supplies the CommonJS transpiler this project's tooling runs on.
 */

import {
  benchmarkCliUsage,
  formatBenchmarkDetectionSummary,
  parseBenchmarkCliArgs,
  runBenchmarkDetection,
} from './detection-harness';

async function main(): Promise<void> {
  const options = parseBenchmarkCliArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(`${benchmarkCliUsage()}\n`);
    return;
  }

  const result = await runBenchmarkDetection(options);
  process.stdout.write(`${formatBenchmarkDetectionSummary(result)}\n`);
  if (options.outputPath) {
    process.stdout.write(`Wrote JSON report: ${options.outputPath}\n`);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
