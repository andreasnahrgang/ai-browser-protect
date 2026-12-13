#!/usr/bin/env node
/**
 * Minimal pgscan-compatible CLI for the Claude Code hook.
 *
 * Reads text from stdin (`--stdin`) and prints a metadata-only JSON report in
 * the shape the hook consumes: { files: [{ path, findings }] }. It reuses the
 * same WASM engine as the MCP server, never logs text and never reaches the
 * network.
 */
const path = require('node:path');

process.env.PG_MCP_WASM_DIR ??= path.join(__dirname, '..', 'engine');

const engine = require(path.join(__dirname, '..', 'dist', 'mcp-server', 'src', 'engine.js'));
const findings = require(path.join(__dirname, '..', 'dist', 'mcp-server', 'src', 'findings.js'));

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--stdin') options.stdin = true;
    else if (argv[index] === '--min-confidence') options.minConfidence = Number(argv[index + 1]);
  }
  return options;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

(async () => {
  const options = parseArgs(process.argv.slice(2));
  const text = options.stdin || !process.stdin.isTTY ? await readStdin() : '';
  const config = { ner_enabled: false, ner_provider: 'off' };
  if (Number.isFinite(options.minConfidence)) config.min_confidence = options.minConfidence;

  const spans = await engine.detectPii(text, config);
  const report = { files: [{ path: '<stdin>', findings: findings.toMetadataFindings(spans) }] };
  process.stdout.write(JSON.stringify(report));
})().catch((error) => {
  process.stderr.write(`[pgscan] ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
