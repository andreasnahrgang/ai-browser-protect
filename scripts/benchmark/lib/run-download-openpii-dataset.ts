/**
 * Entry point for the OpenPII dataset download CLI.
 *
 * Run through `scripts/run-typescript-tool.js` (see
 * `npm run benchmark:openpii:download`), which supplies the CommonJS
 * transpiler this project's tooling runs on.
 */

import { main } from './download-openpii-dataset';

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
