/**
 * Automated LiteLLM adapter E2E (dev-only).
 *
 * Starts the gateway detection service (fixture NER), the mock OpenAI upstream
 * and two LiteLLM proxy instances (mask config and block config), then checks:
 *   A. input masking: the upstream receives placeholders, never raw values;
 *   B. streamed tool-call output masking: the client SSE has no raw values;
 *   C. block mode: LiteLLM answers 400 for a blocked entity.
 *
 * Requires a built dist-gateway and a .venv with litellm[proxy] installed.
 * Fixed local ports: gateway 8787, mock upstream 4010, LiteLLM 4000 and 4001.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const spikeDir = path.join(root, 'gateway-service', 'adapters', 'litellm', 'spike');
const gatewayEntry = path.join(root, 'dist-gateway', 'gateway-service', 'src', 'server.js');
const litellmBin = path.join(root, '.venv', 'bin', 'litellm');
const mockEntry = path.join(spikeDir, 'mock-upstream.mjs');

if (!existsSync(gatewayEntry) || !existsSync(litellmBin)) {
  console.log('litellm e2e: skipped (run npm run build:gateway and install litellm in .venv)');
  process.exit(0);
}

const children = [];
function start(command, args, options = {}) {
  const child = spawn(command, args, options);
  children.push(child);
  return child;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(url);
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error(`timed out waiting for ${url}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const upstreamRequests = [];
const mock = start(process.execPath, [mockEntry], { stdio: ['ignore', 'pipe', 'inherit'] });
mock.stdout.setEncoding('utf8');
mock.stdout.on('data', (chunk) => {
  for (const line of chunk.split('\n')) {
    if (!line.trim()) continue;
    try {
      upstreamRequests.push(JSON.parse(line));
    } catch {
      // Startup line, not JSON.
    }
  }
});

start(process.execPath, [gatewayEntry], {
  env: { ...process.env, PG_GATEWAY_NER: 'fixture', PG_GATEWAY_ACCESS_LOG: '0' },
  stdio: 'ignore',
});
start(litellmBin, ['--config', path.join(spikeDir, 'config.yaml'), '--port', '4000'], {
  stdio: 'ignore',
});
start(litellmBin, ['--config', path.join(spikeDir, 'config-block.yaml'), '--port', '4001'], {
  stdio: 'ignore',
});

const auth = { authorization: 'Bearer sk-litellm', 'content-type': 'application/json' };

try {
  await waitFor('http://127.0.0.1:8787/v1/health');
  await waitFor('http://127.0.0.1:4000/health/liveliness');
  await waitFor('http://127.0.0.1:4001/health/liveliness');

  // A. Input masking reaches the upstream as placeholders.
  const rawText = 'Bitte kontaktiere max@example.com und Anna Müller.';
  // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- local loopback mock only (dev e2e)
  const responseA = await fetch('http://127.0.0.1:4000/v1/chat/completions', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ model: 'mock-gpt', messages: [{ role: 'user', content: rawText }] }),
  });
  assert(responseA.ok, `mask request failed: ${responseA.status}`);
  await sleep(150);
  const forwarded = upstreamRequests.filter((entry) => String(entry.body).includes('Bitte kontaktiere')).at(-1);
  assert(forwarded, 'the upstream did not receive the request');
  assert(
    forwarded.body.includes('<EMAIL_ADDRESS>') && forwarded.body.includes('<PERSON>'),
    'input was not masked before the upstream call'
  );
  assert(
    !forwarded.body.includes('max@example.com') && !forwarded.body.includes('Anna Müller'),
    'input leaked raw values to the upstream'
  );

  // B. Streamed tool-call arguments are masked in the client SSE.
  // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- local loopback mock only (dev e2e)
  const responseB = await fetch('http://127.0.0.1:4000/v1/chat/completions', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      model: 'mock-gpt',
      stream: true,
      messages: [{ role: 'user', content: 'lookup contact' }],
      tools: [{ type: 'function', function: { name: 'lookup_contact', parameters: { type: 'object' } } }],
    }),
  });
  assert(responseB.ok, `stream request failed: ${responseB.status}`);
  const sse = await responseB.text();
  assert(
    sse.includes('<EMAIL_ADDRESS>') && sse.includes('<PERSON>'),
    'streamed tool-call arguments were not masked'
  );
  assert(
    !sse.includes('max@example.com') && !sse.includes('Anna Müller'),
    'streamed tool-call arguments leaked raw values'
  );

  // C. Block mode refuses the request.
  // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- local loopback mock only (dev e2e)
  const responseC = await fetch('http://127.0.0.1:4001/v1/chat/completions', {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({
      model: 'mock-gpt',
      messages: [{ role: 'user', content: 'Bitte kontaktiere max@example.com' }],
    }),
  });
  assert(responseC.status === 400, `block mode returned ${responseC.status}, expected 400`);
  const blockBody = await responseC.text();
  assert(blockBody.includes('Blocked entity detected'), 'block response has no block reason');

  // D. Load: latency through LiteLLM + the guardrail round-trip.
  const loadCount = 30;
  const loadLatencies = [];
  for (let index = 0; index < loadCount; index += 1) {
    const started = performance.now();
    // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- local loopback mock only (dev e2e)
    const responseD = await fetch('http://127.0.0.1:4000/v1/chat/completions', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        model: 'mock-gpt',
        messages: [{ role: 'user', content: `Kontakt ${index}: max@example.com` }],
      }),
    });
    if (!responseD.ok) {
      throw new Error(`load request ${index} failed: ${responseD.status} ${await responseD.text()}`);
    }
    await responseD.text();
    loadLatencies.push(performance.now() - started);
  }
  loadLatencies.sort((a, b) => a - b);
  const percentile = (p) =>
    loadLatencies[Math.min(loadLatencies.length - 1, Math.ceil((p / 100) * loadLatencies.length) - 1)];
  console.log(
    `litellm load: n=${loadCount} p50=${percentile(50).toFixed(1)}ms p95=${percentile(95).toFixed(1)}ms`
  );

  console.log('litellm e2e: ok (input masking, streamed tool-call masking, block, load)');
} finally {
  for (const child of children.reverse()) child.kill('SIGTERM');
}
