/**
 * Node loader for the Privacy Guardrail WASM detection engine.
 *
 * Prefers the wasm-bindgen node target (crate/pkg-node), which loads via
 * plain require() in every runtime — including test sandboxes that reject
 * dynamic import(). Falls back to the web target (crate/pkg) with the
 * binary passed as bytes. No network access happens in either path.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { DetectionOptions, PiiSpan, WasmCompanyRule } from '../../src/shared/message-types';
import { logPerf } from './perf';

/** Minimal shape of the wasm-bindgen modules generated in crate/pkg(-node). */
interface WasmGlue {
  detect_pii(text: string, configJson: string): string;
  default_config(): string;
  update_company_rules(rulesJson: string): string;
  /** Only the web target has an init function; the nodejs target self-initializes. */
  default?(init?: { module_or_path?: Buffer | string }): Promise<unknown>;
}

const GLUE_FILE = 'privacy_guardrail_wasm.js';
const MAX_PARENT_HOPS = 6;

const ENGINE_SUBDIRS = ['crate/pkg-node', 'crate/pkg', 'pkg-node', 'pkg'];

/** Directory containing the engine artifacts (checked at two levels). */
function findEngineDir(): string {
  const fromEnv = process.env.PG_MCP_WASM_DIR;
  const candidates: string[] = [];
  if (fromEnv) candidates.push(fromEnv);
  let dir: string = __dirname;
  for (let hop = 0; hop <= MAX_PARENT_HOPS; hop++) {
    candidates.push(dir);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  candidates.push(process.cwd());
  for (const base of candidates) {
    for (const sub of ENGINE_SUBDIRS) {
      const candidate = path.join(base, sub);
      if (fs.existsSync(path.join(candidate, GLUE_FILE))) return candidate;
    }
  }
  return path.join(fromEnv || candidates[1] || process.cwd(), 'crate', 'pkg-node');
}

/**
 * Dynamic import kept out of TypeScript's reach so tsc emits a real dynamic
 * import() instead of rewriting it to require() in the CommonJS output.
 * Only used for the web-target fallback.
 */
const nativeImport = new Function('specifier', 'return import(specifier)') as (
  specifier: string
) => Promise<WasmGlue>;

let wasmPromise: Promise<WasmGlue> | null = null;

async function loadEngineOnce(): Promise<WasmGlue> {
  const engineDir = findEngineDir();
  const nodeGlue = path.join(engineDir, GLUE_FILE);
  if (engineDir.endsWith('pkg-node') && fs.existsSync(nodeGlue)) {
    // Nodejs target: self-initializes at require time (loads its sibling
    // .wasm synchronously). Plain require works in every runtime,
    // including test sandboxes that reject dynamic import().
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS glue must be required, not imported
    return require(nodeGlue) as WasmGlue;
  }
  const gluePath = nodeGlue;
  const wasmPath = path.join(engineDir, 'privacy_guardrail_wasm_bg.wasm');
  if (!fs.existsSync(gluePath) || !fs.existsSync(wasmPath)) {
    throw new Error(
      `WASM engine not found (looked in ${engineDir}). ` +
        'Build it with "npm run build:wasm" or set PG_MCP_WASM_DIR.'
    );
  }
  const mod = await nativeImport(pathToFileURL(gluePath).href);
  if (!mod.default) {
    throw new Error('WASM glue (web target) has no default init export.');
  }
  // Pass the binary as bytes; no fetch, no network.
  await mod.default({ module_or_path: fs.readFileSync(wasmPath) });
  return mod;
}

/** True once the engine has started loading (marks warm perf calls). */
export function isEngineReady(): boolean {
  return wasmPromise !== null;
}

/** Loads (and caches) the engine. One init per process, logged once. */
export function getEngine(): Promise<WasmGlue> {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      const t0 = performance.now();
      try {
        return await loadEngineOnce();
      } finally {
        logPerf({ event: 'engine_init', ms: Math.round(performance.now() - t0) });
      }
    })();
  }
  return wasmPromise;
}

/** Engine defaults, as documented in schemas/engine.contract.md. */
export async function defaultConfig(): Promise<Record<string, unknown>> {
  const engine = await getEngine();
  return JSON.parse(engine.default_config()) as Record<string, unknown>;
}

/**
 * Runs detection. An empty config string makes the engine use its defaults.
 * The returned spans contain the original matched values in `text` — callers
 * MUST strip that field before returning anything to a client.
 */
export async function detectPii(
  text: string,
  options?: DetectionOptions
): Promise<PiiSpan[]> {
  const engine = await getEngine();
  const configJson = options ? JSON.stringify(options) : '';
  return JSON.parse(engine.detect_pii(text, configJson)) as PiiSpan[];
}

/**
 * Applies company rules. An empty array clears all rules (engine contract).
 * Throws when the engine rejects the rule set (e.g. invalid regex pattern).
 */
export async function updateCompanyRules(rules: WasmCompanyRule[]): Promise<number> {
  const engine = await getEngine();
  const result = JSON.parse(engine.update_company_rules(JSON.stringify(rules))) as {
    success: boolean;
    applied?: number;
    errors?: string[];
  };
  if (!result.success) {
    throw new Error(`Company rules rejected: ${(result.errors ?? []).join('; ')}`);
  }
  return result.applied ?? 0;
}
