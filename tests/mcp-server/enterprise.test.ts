/**
 * Enterprise gates (S9 V2 A3): signed company bundles, fail-closed
 * policy_check, and a metadata-only SIEM seam.
 */
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { updateCompanyRules } from '../../mcp-server/src/engine';
import {
  CompanyBundleError,
  verifyCompanyBundle,
} from '../../mcp-server/src/enterprise';
import { policyCheckHandler, redactHandler, scanTextHandler } from '../../mcp-server/src/server';
import { setSiemEmitter, type SiemEvent } from '../../mcp-server/src/siem';
import type { WasmCompanyRule } from '../../src/shared/message-types';

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

const EMAIL = 'max.mustermann@example.com';
const IBAN = 'DE89 3704 0044 0532 0130 00';
const SAMPLE = `Kunde Max (${EMAIL}) zahlt auf ${IBAN}.`;

let tmpDir: string;
let publicKey: KeyObject;
let privateKey: KeyObject;
let keyId: string;

function keyIdFor(key: KeyObject): string {
  const jwk = key.export({ format: 'jwk' }) as { x?: string };
  if (!jwk.x) throw new Error('no JWK x');
  return createHash('sha256').update(Buffer.from(jwk.x, 'base64url')).digest('hex').slice(0, 32);
}

function makePack(packKeyId: string): string {
  return JSON.stringify(
    {
      schemaVersion: 2,
      packId: 'fixture-pack',
      packVersion: '1.0.0',
      publisher: 'Privacy Guardrail tests',
      createdAt: '2026-12-14T00:00:00Z',
      minExtensionVersion: '0.6.0',
      keyId: packKeyId,
      rules: [
        {
          id: 'project-code',
          name: 'Project code',
          description: 'Fixture rule.',
          pattern: '\\bPRJ-[0-9]{4}\\b',
          entityType: 'PROJECT_CODE',
          displayLabel: 'Project',
          replacementTemplate: 'PROJECT',
          priority: 150,
          enabled: true,
          severity: 'high',
        },
      ],
    },
    null,
    2
  );
}

function signPack(pack: string, key: KeyObject, signerKeyId: string): string {
  const signature = sign(null, Buffer.from(pack, 'utf8'), key).toString('base64');
  return `PG-SIG-1 ${signerKeyId} ${signature}`;
}

function installKey(key: KeyObject): void {
  const pem = key.export({ type: 'spki', format: 'pem' }) as string;
  fs.writeFileSync(path.join(tmpDir, `${keyIdFor(key)}.pub`), pem);
}

function rejectionCode(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(CompanyBundleError);
    return (error as CompanyBundleError).code;
  }
  throw new Error('expected a CompanyBundleError');
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-enterprise-'));
  const pair = generateKeyPairSync('ed25519');
  publicKey = pair.publicKey;
  privateKey = pair.privateKey;
  keyId = keyIdFor(publicKey);
  installKey(publicKey);
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
  delete process.env.PG_MCP_COMPANY_TRUST_ROOT;
  delete process.env.PG_MCP_ENTERPRISE;
  setSiemEmitter(null);
});

describe('signed company bundles (Ed25519 trust root)', () => {
  test('a signed bundle from a trusted key is accepted', () => {
    const pack = makePack(keyId);
    const bundle = verifyCompanyBundle({
      pack,
      signature: signPack(pack, privateKey, keyId),
      trustRootDir: tmpDir,
    });

    expect(bundle).toMatchObject({
      packId: 'fixture-pack',
      packVersion: '1.0.0',
      publisher: 'Privacy Guardrail tests',
      keyId,
    });
    expect(bundle.rules).toEqual([
      expect.objectContaining({
        id: 'project-code',
        entity_type: 'PROJECT_CODE',
        replacement: 'PROJECT',
        source: 'company-secret',
        severity: 'high',
      }),
    ]);
  });

  test('a tampered bundle is rejected as an invalid signature', () => {
    const pack = makePack(keyId);
    const signature = signPack(pack, privateKey, keyId);
    const tampered = pack.replace('PRJ-[0-9]{4}', 'PRJ-[0-9]{5}');

    expect(
      rejectionCode(() => verifyCompanyBundle({ pack: tampered, signature, trustRootDir: tmpDir }))
    ).toBe('PACK_SIGNATURE_INVALID');
  });

  test('a bundle naming an unknown key is rejected', () => {
    const stranger = generateKeyPairSync('ed25519');
    const strangerKeyId = keyIdFor(stranger.publicKey);
    const pack = makePack(strangerKeyId);

    expect(
      rejectionCode(() =>
        verifyCompanyBundle({
          pack,
          signature: signPack(pack, stranger.privateKey, strangerKeyId),
          trustRootDir: tmpDir,
        })
      )
    ).toBe('PACK_KEY_UNKNOWN');
  });

  test('a missing signature and a revoked key are rejected', () => {
    const pack = makePack(keyId);
    expect(
      rejectionCode(() => verifyCompanyBundle({ pack, trustRootDir: tmpDir }))
    ).toBe('PACK_SIGNATURE_MISSING');

    fs.writeFileSync(
      path.join(tmpDir, 'revoked.json'),
      JSON.stringify({ keyIds: [keyId], packIds: [] })
    );
    expect(
      rejectionCode(() =>
        verifyCompanyBundle({
          pack,
          signature: signPack(pack, privateKey, keyId),
          trustRootDir: tmpDir,
        })
      )
    ).toBe('PACK_REVOKED');
  });
});

const PROJECT_RULE: WasmCompanyRule = {
  id: 'policy-project-code',
  pattern: 'PRJ-[0-9]{4}',
  entity_type: 'PROJECT_CODE',
  replacement: '[PROJECT_CODE]',
  priority: 150,
  source: 'company-secret',
  severity: 'high',
};

describeWasm('policy_check in enterprise mode', () => {
  afterEach(async () => {
    await updateCompanyRules([]);
  });

  test('without a verified bundle it fails closed with an error class', async () => {
    process.env.PG_MCP_COMPANY_TRUST_ROOT = tmpDir;

    const missing = await policyCheckHandler({ text: 'Projekt PRJ-4711.' });
    expect(missing.isError).toBe(true);
    expect((missing.structuredContent as any).error_class).toBe('PACK_BUNDLE_MISSING');
    expect(JSON.stringify(missing)).not.toContain('PRJ-4711');

    const direct = await policyCheckHandler({ text: 'Projekt PRJ-4711.', companyRules: [PROJECT_RULE] });
    expect(direct.isError).toBe(true);
    expect((direct.structuredContent as any).error_class).toBe('ENTERPRISE_RULES_UNVERIFIED');
  });

  test('rules come only from the verified bundle', async () => {
    process.env.PG_MCP_COMPANY_TRUST_ROOT = tmpDir;
    const pack = makePack(keyId);

    const response = await policyCheckHandler({
      text: `Projekt PRJ-4711 für ${EMAIL}.`,
      companyBundle: { pack, signature: signPack(pack, privateKey, keyId) },
    });
    const body = response.structuredContent as Record<string, any>;

    expect(body.ok).toBe(true);
    expect(body.rule_ids).toEqual(['project-code']);
    expect(body.company_bundle).toEqual({
      pack_id: 'fixture-pack',
      pack_version: '1.0.0',
      key_id: keyId,
    });
    const serialized = JSON.stringify(response);
    expect(serialized).not.toContain('PRJ-4711');
    expect(serialized).not.toContain(EMAIL);
  });

  test('a tampered bundle fails with the signature error class', async () => {
    process.env.PG_MCP_COMPANY_TRUST_ROOT = tmpDir;
    const pack = makePack(keyId);
    const signature = signPack(pack, privateKey, keyId);

    const response = await policyCheckHandler({
      text: 'Projekt PRJ-4711.',
      companyBundle: { pack: pack.replace('PRJ-[0-9]{4}', 'PRJ-[0-9]+'), signature },
    });
    expect(response.isError).toBe(true);
    expect((response.structuredContent as any).error_class).toBe('PACK_SIGNATURE_INVALID');
  });
});

describeWasm('SIEM metadata emitter', () => {
  test('redact emits counts and duration only, never content', async () => {
    const events: SiemEvent[] = [];
    setSiemEmitter((event) => events.push(event));

    await redactHandler({ text: SAMPLE });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ tool: 'redact', decision: 'redact' });
    for (const key of Object.keys(events[0])) {
      expect(['tool', 'decision', 'count', 'duration_ms', 'by_type', 'max_severity']).toContain(key);
    }
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain(EMAIL);
    expect(serialized).not.toContain(IBAN);
    expect(serialized).not.toContain(SAMPLE);
  });

  test('a block decision emits metadata and an allow emits nothing', async () => {
    const events: SiemEvent[] = [];
    setSiemEmitter((event) => events.push(event));

    await policyCheckHandler({ text: SAMPLE, enforcementMode: 'block' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ tool: 'policy_check', decision: 'block' });
    expect(events[0].count).toBeGreaterThan(0);
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain(EMAIL);
    expect(serialized).not.toContain(IBAN);

    await scanTextHandler({ text: 'Danke für die Zusammenfassung.' });
    expect(events).toHaveLength(1);
  });

  test('a throwing emitter never breaks the tool call', async () => {
    setSiemEmitter(() => {
      throw new Error('sink down');
    });

    const response = await redactHandler({ text: SAMPLE });
    expect((response.structuredContent as any).ok).toBe(true);
  });
});
