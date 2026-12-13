#!/usr/bin/env node
// Measures gateway NER quality against the OpenPII benchmark corpus.
// The gateway runs with the real transformers provider; the benchmark harness
// scores our spans against the labelled gold spans (byte offsets).
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

function registerTypeScript() {
  require.extensions['.ts'] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8');
    const output = ts.transpileModule(source, {
      fileName: filename,
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        resolveJsonModule: true,
        skipLibCheck: true,
      },
    }).outputText;
    module._compile(output, filename);
  };
}

async function main() {
  registerTypeScript();
  const {
    runBenchmarkDetection,
    formatBenchmarkDetectionSummary,
  } = require('../benchmark/detection-harness.ts');
  const { createGatewayServer } = require('../dist-gateway/gateway-service/src/server.js');

  const server = createGatewayServer({
    ner: 'transformers',
    accessLog: false,
    rateLimit: { max: 100_000, windowMs: 60_000 },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const detector = async (text) => {
    const response = await fetch(`${base}/v1/analyze`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) throw new Error(`gateway /v1/analyze failed: ${response.status}`);
    const body = await response.json();
    return {
      spans: body.findings.map(({ entity_type, start_byte, end_byte, score, source }) => ({
        entity_type,
        start: start_byte,
        end: end_byte,
        // The reporting helpers expect the original span text.
        text: Buffer.from(text, 'utf8').subarray(start_byte, end_byte).toString('utf8'),
        score,
        source,
      })),
    };
  };

  const originalLog = console.log;
  console.log = () => {};
  try {
    const result = await runBenchmarkDetection({
      corpusPath: path.resolve('benchmarks/corpora/openpii-generated.jsonl'),
      detector,
    });
    console.log = originalLog;
    const json = `${JSON.stringify(result, null, 2)}\n`;
    fs.mkdirSync(path.resolve('benchmarks/cache'), { recursive: true });
    fs.writeFileSync(path.resolve('benchmarks/cache/gateway-ner-quality.json'), json);
    if (process.argv.includes('--json')) {
      process.stdout.write(json);
    }
    try {
      process.stdout.write(`${formatBenchmarkDetectionSummary(result)}\n`);
    } catch (error) {
      process.stderr.write(
        `summary formatting failed: ${error instanceof Error ? error.message : String(error)}\n`
      );
    }
  } finally {
    console.log = originalLog;
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
