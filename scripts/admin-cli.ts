/**
 * Privacy Guardrail admin CLI.
 *
 * Commands:
 *   validate <policy.json>                 validate a managed policy
 *   sign <policy.json> [--out <path>]      detached Ed25519 signature
 *   verify <policy.json> [--sig <path>]    verify a detached signature
 *   diff <old.json> <new.json>             redacted structural diff
 *   simulate <policy.json> [--corpus dir]  effective settings and rule dry run
 *   bundle <policy.json>                   create a signed policy bundle
 *   verify-bundle <bundle.json>            validate and verify a bundle
 *   rules <action> <bundle.json>           rule-lifecycle status/transitions
 *
 * Exit codes: 0 pass, 1 validation failure, 2 usage or I/O.
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign as signBytes,
  verify as verifyBytes,
  type KeyObject,
} from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  createPolicyBundle,
  diffPolicies,
  simulatePolicy,
  validatePolicy,
  validatePolicyBundle,
  type CorpusText,
} from '../src/console-core/policy-core';
import {
  applyRuleTransition,
  currentRuleState,
  emptyRuleLedger,
  RuleLifecycleError,
  parseRuleLedger,
  verifyRuleLedger,
  type RuleLifecycleAction,
  type RuleLifecycleLedger,
} from '../src/console-core/lifecycle-core';
import { validateCompanyRuleBundle } from '../src/shared/company-rule-bundle';
import { normalizeCompanyRuleBundle } from '../src/shared/company-rule-schema';

const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const SIGNATURE_HEADER = 'PG-SIG-1';
const MAX_CORPUS_BYTES = 1_000_000;

interface Flags {
  json: boolean;
  showValues: boolean;
  out?: string;
  sig?: string;
  key?: string;
  publicKey?: string;
  corpus?: string;
  version?: string;
  expires?: string;
  issued?: string;
  counter?: string;
  lastCounter?: string;
  actor?: string;
  ledger?: string;
}

const USAGE = `Usage: admin-cli <command> [options]

Commands:
  validate <policy.json>                 Validate a managed policy
  bundle <policy.json>                   Build a signed-policy envelope
  sign <policy.json|bundle.json>         Sign with PG_POLICY_SIGNING_KEY
  verify <policy.json|bundle.json>       Verify with PG_POLICY_PUBLIC_KEY
  verify-bundle <bundle.json>            Verify envelope, expiry, counter, signature
  diff <old.json> <new.json>             Redacted structural diff
  simulate <policy.json> [--corpus dir]  Effective settings and rule dry run
  rules <action> <bundle.json>           draft/review/approve/publish/retire
  rules status <bundle.json>             Current lifecycle state
  rules verify-ledger <bundle.json>      Verify the hash chain

Options:
  --json          Machine-readable output
  --show-values   Include non-sensitive scalar values in a diff
  --out <path>    Signature output path (default <policy>.sig)
  --sig <path>    Signature input path (default <policy>.sig)
  --key <base64>  Ed25519 seed (default PG_POLICY_SIGNING_KEY)
  --public-key <base64>  Ed25519 public key (default PG_POLICY_PUBLIC_KEY)
  --corpus <path> .txt file or directory for the simulator
  --version <n>   Policy version for bundle
  --expires <iso|epoch-ms>  Bundle expiry
  --issued <iso|epoch-ms>   Bundle issue time (default now)
  --counter <n>   Rollback counter for bundle
  --last-counter <n>  Reject a bundle below this counter
  --actor <name>  Actor for a rule-lifecycle transition (or PG_ACTOR)
  --ledger <path> Lifecycle ledger (default <bundle>.lifecycle.json)
  --help          Show this help`;

// Flag spec tables replace the former parsing switch: boolean flags never
// consume a value, value flags reuse takeValue with its exact missing-value
// error (pinned by tests/admin-cli.characterization.test.ts).
const BOOLEAN_FLAGS: Record<string, 'json' | 'showValues'> = {
  json: 'json',
  'show-values': 'showValues',
};
const VALUE_FLAGS: Record<
  string,
  'out' | 'sig' | 'key' | 'publicKey' | 'corpus' | 'version' | 'expires' | 'issued' | 'counter' | 'lastCounter' | 'actor' | 'ledger'
> = {
  out: 'out',
  sig: 'sig',
  key: 'key',
  'public-key': 'publicKey',
  corpus: 'corpus',
  version: 'version',
  expires: 'expires',
  issued: 'issued',
  counter: 'counter',
  'last-counter': 'lastCounter',
  actor: 'actor',
  ledger: 'ledger',
};

function parseArgs(argv: string[]): { command: string; positionals: string[]; flags: Flags } {
  const flags: Flags = { json: false, showValues: false };
  const positionals: string[] = [];
  let command = '';

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    // INTENT (accepted 2026-12-20): --help/-h anywhere in argv wins over the
    // command — a CLI-wide panic button (pinned by the F10 characterization).
    if (arg === '--help' || arg === '-h') {
      command = 'help';
      continue;
    }
    if (!arg.startsWith('--')) {
      if (!command) command = arg;
      else positionals.push(arg);
      continue;
    }

    // INTENT (accepted 2026-12-20): split('=', 2) truncates inline values at a
    // second '=' — flag values in this CLI never contain '=' (pinned by F1).
    const [name, inline] = arg.slice(2).split('=', 2);
    const takeValue = (): string => {
      if (inline !== undefined) return inline;
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`--${name} requires a value`);
      index += 1;
      return value;
    };

    const booleanKey = BOOLEAN_FLAGS[name];
    if (booleanKey !== undefined) {
      flags[booleanKey] = true;
      continue;
    }
    const valueKey = VALUE_FLAGS[name];
    if (valueKey !== undefined) {
      flags[valueKey] = takeValue();
      continue;
    }
    // INTENT (accepted 2026-12-20): unknown options are usage errors (exit 2);
    // irrelevant-but-known flags are silently ignored (pinned by F9).
    throw new Error(`Unknown option --${name}`);
  }

  return { command, positionals, flags };
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function seedToKey(seedBase64: string): { privateKey: KeyObject; publicRaw: Buffer } {
  const seed = Buffer.from(seedBase64, 'base64');
  if (seed.length !== 32) {
    throw new Error(`key has ${seed.length} bytes, expected 32`);
  }
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const spki = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return { privateKey, publicRaw: Buffer.from(spki.subarray(spki.length - 32)) };
}

function keyId(publicRaw: Buffer): string {
  return createHash('sha256').update(publicRaw).digest().subarray(0, 16).toString('hex');
}

function parseSignature(raw: string): { keyId: string | null; signature: Buffer } {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('signature file is empty');
  if (trimmed.startsWith(SIGNATURE_HEADER)) {
    const fields = trimmed.split(/\s+/);
    if (fields.length !== 3 || fields[0] !== SIGNATURE_HEADER) {
      throw new Error(`signature header must be "${SIGNATURE_HEADER} <keyId> <base64 signature>"`);
    }
    if (!/^[0-9a-f]{32}$/.test(fields[1])) {
      throw new Error('signature key id must be 32 hex characters');
    }
    return { keyId: fields[1], signature: decodeSignature(fields[2]) };
  }
  return { keyId: null, signature: decodeSignature(trimmed) };
}

function decodeSignature(value: string): Buffer {
  const signature = Buffer.from(value, 'base64');
  if (signature.length !== 64) {
    throw new Error(`signature has ${signature.length} bytes, expected 64`);
  }
  return signature;
}

function formatSignature(id: string, signature: Buffer): string {
  return `${SIGNATURE_HEADER} ${id} ${signature.toString('base64')}\n`;
}

function publicKeyFromRaw(publicRaw: Buffer): KeyObject {
  return createPublicKey({
    key: Buffer.concat([SPKI_ED25519_PREFIX, publicRaw]),
    format: 'der',
    type: 'spki',
  });
}

function decodePublicKey(value: string): Buffer {
  const raw = Buffer.from(value, 'base64');
  if (raw.length !== 32) {
    throw new Error(`public key has ${raw.length} bytes, expected 32`);
  }
  return raw;
}

function loadCorpus(path: string): CorpusText[] {
  const info = statSync(path);
  const files = info.isDirectory()
    ? readdirSync(path)
      .filter((name) => name.toLowerCase().endsWith('.txt'))
      .sort()
      .map((name) => join(path, name))
    : [path];

  const corpus: CorpusText[] = [];
  for (const file of files) {
    const data = readFileSync(file);
    if (data.length > MAX_CORPUS_BYTES) {
      throw new Error(`${file} exceeds ${MAX_CORPUS_BYTES} bytes`);
    }
    corpus.push({ name: file.split(/[\\/]/).pop() ?? file, text: data.toString('utf8') });
  }
  if (corpus.length === 0) throw new Error('corpus contains no .txt files');
  return corpus;
}

function runValidate(path: string, flags: Flags): number {
  const result = validatePolicy(readJson(path));
  if (flags.json) {
    printJson({ policy: path, ...result });
  } else {
    console.log(`Policy: ${path}`);
    console.log(`Status: ${result.valid ? 'valid' : 'invalid'}`);
    console.log(`Locked fields: ${result.locked.length ? result.locked.join(', ') : '(none)'}`);
    for (const error of result.errors) console.log(`  ERROR ${error}`);
  }
  return result.valid ? 0 : 1;
}

function runDiff(oldPath: string, newPath: string, flags: Flags): number {
  const entries = diffPolicies(readJson(oldPath), readJson(newPath), {
    showValues: flags.showValues,
  });
  if (flags.json) {
    printJson({ old: oldPath, new: newPath, changes: entries });
  } else {
    console.log(`Diff: ${oldPath} -> ${newPath}`);
    if (entries.length === 0) console.log('No changes.');
    for (const entry of entries) {
      const marker = entry.change === 'added' ? '+' : entry.change === 'removed' ? '-' : '~';
      console.log(`${marker} ${entry.path}`);
    }
  }
  return 0;
}

function runSimulate(path: string, flags: Flags): number {
  const corpus = flags.corpus ? loadCorpus(flags.corpus) : [];
  const result = simulatePolicy(readJson(path), corpus);
  if (flags.json) {
    printJson({ policy: path, ...result });
  } else {
    console.log(`Policy: ${path}`);
    console.log(`Status: ${result.valid ? 'valid' : 'invalid'}`);
    console.log(
      `Effective: protection=${result.effective.enabled ? 'on' : 'off'} `
      + `failClosed=${result.effective.failClosed ? 'on' : 'off'} `
      + `rules=${result.effective.enabled ? 'on' : 'off'} `
      + `replacement=${result.effective.defaultReplacementMode}`,
    );
    console.log(
      `Lists: allow=${result.effective.allowlistCount} `
      + `block=${result.effective.blocklistCount} `
      + `curated=${result.effective.curatedUrlsCount}`,
    );
    console.log(`Groups enabled: ${result.effective.groupsEnabled.join(', ') || '(none)'}`);
    console.log(
      `Rules: ${result.rules.total} total, ${result.rules.enabled} enabled, `
      + `${result.rules.disabled} disabled`,
    );
    if (flags.corpus) {
      console.log(`Corpus: ${result.corpus.texts} texts, ${result.corpus.matches} matches`);
      for (const match of result.rules.matches) {
        console.log(`  ${match.ruleId}: ${match.matches}`);
      }
    }
    for (const error of result.errors) console.log(`  ERROR ${error}`);
  }
  return result.valid ? 0 : 1;
}

function runSign(path: string, flags: Flags): number {
  const seed = flags.key ?? process.env.PG_POLICY_SIGNING_KEY ?? '';
  if (!seed) throw new Error('--key or PG_POLICY_SIGNING_KEY is required');
  const { privateKey, publicRaw } = seedToKey(seed);
  const id = keyId(publicRaw);
  const data = readFileSync(path);
  const signature = signBytes(null, data, privateKey);
  const output = flags.out ?? `${path}.sig`;
  writeFileSync(output, formatSignature(id, signature), { mode: 0o600 });

  if (flags.json) printJson({ policy: path, signature: output, keyId: id });
  else console.log(`Signed ${path} -> ${output} (keyId ${id})`);
  return 0;
}

function parseInteger(value: string, name: string): number {
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a non-negative integer`);
  return Number(value);
}

function parseWhen(value: string, name: string): number {
  if (/^\d+$/.test(value)) return Number(value);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`--${name} must be an ISO timestamp or epoch milliseconds`);
  }
  return parsed;
}

function requirePublicKey(flags: Flags): { publicRaw: Buffer; id: string } {
  const publicKeyBase64 = flags.publicKey ?? process.env.PG_POLICY_PUBLIC_KEY ?? '';
  if (!publicKeyBase64) throw new Error('--public-key or PG_POLICY_PUBLIC_KEY is required');
  const publicRaw = decodePublicKey(publicKeyBase64);
  return { publicRaw, id: keyId(publicRaw) };
}

function verifyDetached(path: string, flags: Flags): { valid: boolean; keyId: string } {
  const { publicRaw, id } = requirePublicKey(flags);
  const parsed = parseSignature(readFileSync(flags.sig ?? `${path}.sig`, 'utf8'));
  // A key-id mismatch is a signature failure, not a usage error: verify and
  // verify-bundle both report invalid (exit 1) instead of crashing (fixed 2026-12-20).
  const keyIdMatches = !parsed.keyId || parsed.keyId === id;
  const valid = keyIdMatches
    && verifyBytes(null, readFileSync(path), publicKeyFromRaw(publicRaw), parsed.signature);
  return { valid, keyId: id };
}

function runVerify(path: string, flags: Flags): number {
  const result = verifyDetached(path, flags);
  if (flags.json) printJson({ policy: path, valid: result.valid, keyId: result.keyId });
  else console.log(result.valid ? `Valid signature (keyId ${result.keyId})` : 'Invalid signature');
  return result.valid ? 0 : 1;
}

function runBundle(path: string, flags: Flags): number {
  if (!flags.version || !flags.expires || !flags.counter) {
    throw new Error('bundle requires --version, --expires, and --counter');
  }
  const issuedAt = flags.issued ? parseWhen(flags.issued, 'issued') : Date.now();
  const bundle = createPolicyBundle(readJson(path), {
    policyVersion: parseInteger(flags.version, 'version'),
    issuedAt,
    expiresAt: parseWhen(flags.expires, 'expires'),
    rollbackCounter: parseInteger(flags.counter, 'counter'),
  });
  const output = flags.out ?? path.replace(/\.json$/i, '') + '.bundle.json';
  writeFileSync(output, `${JSON.stringify(bundle, null, 2)}\n`, { mode: 0o600 });

  if (flags.json) printJson({ input: path, bundlePath: output, ...bundle });
  else console.log(`Bundled ${path} -> ${output} (version ${bundle.policyVersion}, counter ${bundle.rollbackCounter})`);
  return 0;
}

function runVerifyBundle(path: string, flags: Flags): number {
  const lastCounter = flags.lastCounter ? parseInteger(flags.lastCounter, 'last-counter') : null;
  const validation = validatePolicyBundle(readJson(path), Date.now(), lastCounter);
  if (!validation.valid) {
    if (flags.json) printJson({ bundle: path, valid: false, errors: validation.errors });
    else for (const error of validation.errors) console.log(`  ERROR ${error}`);
    return 1;
  }

  const signature = verifyDetached(path, flags);
  const valid = signature.valid;
  if (flags.json) {
    printJson({
      bundle: path,
      valid,
      keyId: signature.keyId,
      policyVersion: validation.bundle?.policyVersion,
      rollbackCounter: validation.bundle?.rollbackCounter,
      expiresAt: validation.bundle?.expiresAt,
    });
  } else if (valid) {
    console.log(
      `Valid bundle (keyId ${signature.keyId}, version ${validation.bundle?.policyVersion}, `
      + `counter ${validation.bundle?.rollbackCounter})`,
    );
  } else {
    console.log('Invalid signature');
  }
  return valid ? 0 : 1;
}

/**
 * True when an fs error means the ledger file does not exist yet.
 *
 * INTENT (accepted 2026-12-20): a missing ledger is the genesis state —
 * every rules subcommand treats it as a valid empty ledger ("valid
 * (0 records)", pinned by the F3 characterization) instead of an error.
 */
function isMissingLedgerFile(error: unknown): boolean {
  // Realm-safe on purpose: a missing file must start an empty ledger even
  // when the fs error was created outside this module's realm (test VMs).
  const message = error instanceof Error ? error.message : String(error);
  return /readFileSync|ENOENT/.test(message);
}

function readLedger(path: string): RuleLifecycleLedger {
  try {
    return parseRuleLedger(readJson(path));
  } catch (error) {
    if (isMissingLedgerFile(error)) return emptyRuleLedger();
    throw error;
  }
}

function writeLedger(path: string, ledger: RuleLifecycleLedger): void {
  writeFileSync(path, `${JSON.stringify(ledger, null, 2)}\n`, { mode: 0o600 });
}

function ruleBundleInfo(path: string): { ruleIds: string[]; bundleHash: string } {
  const raw = readJson(path);
  const bundle = normalizeCompanyRuleBundle(raw);
  const validation = validateCompanyRuleBundle(bundle.rules);
  if (!validation.valid) {
    throw new Error(`rule bundle is invalid: ${validation.errors[0] ?? 'unknown error'}`);
  }
  return {
    ruleIds: bundle.rules.map((rule) => rule.id),
    bundleHash: createHash('sha256').update(readFileSync(path)).digest('hex'),
  };
}

type RuleBundleInfo = ReturnType<typeof ruleBundleInfo>;

async function runRuleStatus(bundlePath: string, ledgerPath: string, info: RuleBundleInfo, flags: Flags): Promise<number> {
  // readLedger maps a missing file to an empty ledger; corruption must fail loudly.
  const ledger = readLedger(ledgerPath);
  const current = currentRuleState(ledger, info.bundleHash);
  if (flags.json) {
    printJson({ bundle: bundlePath, bundleHash: info.bundleHash, state: current });
  } else if (!current) {
    console.log(`State: none (${info.bundleHash.slice(0, 12)}…)`);
  } else {
    console.log(
      `State: ${current.state} (actor ${current.actor}, ${new Date(current.at).toISOString()})`,
    );
  }
  return 0;
}

async function runRuleVerifyLedger(bundlePath: string, ledgerPath: string, info: RuleBundleInfo, flags: Flags): Promise<number> {
  const ledger = readLedger(ledgerPath);
  const errors = await verifyRuleLedger(ledger);
  if (flags.json) printJson({ ledger: ledgerPath, valid: errors.length === 0, errors });
  else if (errors.length === 0) console.log(`Ledger valid (${ledger.records.length} records)`);
  else for (const error of errors) console.log(`  ERROR ${error}`);
  return errors.length === 0 ? 0 : 1;
}

async function runRuleTransition(subcommand: string, bundlePath: string, ledgerPath: string, info: RuleBundleInfo, flags: Flags): Promise<number> {
  const actions: readonly RuleLifecycleAction[] = ['draft', 'review', 'approve', 'publish', 'retire'];
  if (!actions.includes(subcommand as RuleLifecycleAction)) {
    throw new Error(`unknown rule action ${subcommand}`);
  }
  const actor = flags.actor ?? process.env.PG_ACTOR ?? '';
  if (!actor) throw new Error('--actor or PG_ACTOR is required');
  if (info.ruleIds.length === 0) throw new Error('rule bundle contains no rules');

  const ledger = readLedger(ledgerPath);
  const result = await applyRuleTransition(ledger, {
    bundleHash: info.bundleHash,
    ruleIds: info.ruleIds,
    action: subcommand as RuleLifecycleAction,
    actor,
  });
  writeLedger(ledgerPath, result.ledger);

  if (flags.json) {
    printJson({ bundle: bundlePath, ledger: ledgerPath, record: result.record });
  } else {
    console.log(
      `${result.record.action} -> ${result.record.state} by ${result.record.actor} `
      + `(${result.record.ruleIds.length} rules, ${result.record.hash.slice(0, 12)}…)`,
    );
  }
  return 0;
}

type RuleSubcommandHandler = (
  bundlePath: string,
  ledgerPath: string,
  info: RuleBundleInfo,
  flags: Flags,
) => Promise<number>;

const RULE_SUBCOMMANDS: Record<string, RuleSubcommandHandler> = {
  status: runRuleStatus,
  'verify-ledger': runRuleVerifyLedger,
};

async function runRules(positionals: string[], flags: Flags): Promise<number> {
  const [subcommand, bundlePath] = positionals;
  if (!subcommand || !bundlePath) {
    throw new Error('rules requires <action> <bundle.json>');
  }
  // Bundle validation intentionally precedes the action dispatch: every rules
  // subcommand operates on a verified bundle (pinned by characterization).
  const info = ruleBundleInfo(bundlePath);
  const ledgerPath = flags.ledger ?? `${bundlePath}.lifecycle.json`;
  const handler = RULE_SUBCOMMANDS[subcommand];
  if (handler) return handler(bundlePath, ledgerPath, info, flags);
  return runRuleTransition(subcommand, bundlePath, ledgerPath, info, flags);
}

// Registry mirrors the previous switch: same arity gates, same usage/exit
// semantics (pinned by characterization).
type CommandHandler = (positionals: string[], flags: Flags) => Promise<number> | number;

type CommandSpec =
  | { arity: number; arityError: string; handler: CommandHandler }
  | { handler: CommandHandler };

const COMMANDS: Record<string, CommandSpec> = {
  help: { handler: async () => { console.log(USAGE); return 0; } },
  validate: { arity: 1, arityError: 'validate requires one policy file', handler: (positionals, flags) => runValidate(positionals[0], flags) },
  diff: { arity: 2, arityError: 'diff requires old and new policy files', handler: (positionals, flags) => runDiff(positionals[0], positionals[1], flags) },
  simulate: { arity: 1, arityError: 'simulate requires one policy file', handler: (positionals, flags) => runSimulate(positionals[0], flags) },
  sign: { arity: 1, arityError: 'sign requires one policy file', handler: (positionals, flags) => runSign(positionals[0], flags) },
  verify: { arity: 1, arityError: 'verify requires one policy file', handler: (positionals, flags) => runVerify(positionals[0], flags) },
  bundle: { arity: 1, arityError: 'bundle requires one policy file', handler: (positionals, flags) => runBundle(positionals[0], flags) },
  'verify-bundle': { arity: 1, arityError: 'verify-bundle requires one bundle file', handler: (positionals, flags) => runVerifyBundle(positionals[0], flags) },
  rules: { handler: (positionals, flags) => runRules(positionals, flags) },
};

export async function main(argv: string[]): Promise<number> {
  try {
    const { command, positionals, flags } = parseArgs(argv);
    const spec = COMMANDS[command];
    if (!spec) {
      console.error(USAGE);
      return 2;
    }
    if ('arity' in spec && positionals.length !== spec.arity) {
      throw new Error(spec.arityError);
    }
    return await spec.handler(positionals, flags);
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return error instanceof RuleLifecycleError ? 1 : 2;
  }
}

if (require.main === module) {
  void main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  }).catch((error) => {
    // INTENT (accepted 2026-12-20): main never rejects (it catches internally),
    // so this is defensive wiring for future edits — a rejection maps to exit 2.
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  });
}
