/**
 * Company-pack loading for the gateway (B1): env-driven, fail-closed,
 * engine-verified. Mirrors the fixture style of tests/mcp-server/enterprise.test.ts.
 */
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { detectPii, updateCompanyRules } from '../../mcp-server/src/engine';
import { CompanyBundleError } from '../../mcp-server/src/enterprise';
import { loadCompanyPackFromEnv } from '../../gateway-service/src/company-pack';
import { createGatewayServer } from '../../gateway-service/src/server';

const WASM_BINARY = path.resolve(__dirname, '../../crate/pkg/privacy_guardrail_wasm_bg.wasm');
const describeWasm = fs.existsSync(WASM_BINARY) ? describe : describe.skip;

let tmpDir: string;
let publicKey: KeyObject;
let privateKey: KeyObject;
let keyId: string;
let packPath: string;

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

function signatureFor(pack: string): string {
  const signature = sign(null, Buffer.from(pack, 'utf8'), privateKey).toString('base64');
  return `PG-SIG-1 ${keyId} ${signature}`;
}

function writePackFiles(pack: string, signature: string): void {
  fs.writeFileSync(packPath, pack);
  fs.writeFileSync(`${packPath}.sig`, signature);
}

function setEnv(trustRoot: string | undefined): void {
  process.env.PG_GATEWAY_COMPANY_PACK = packPath;
  if (trustRoot !== undefined) process.env.PG_GATEWAY_COMPANY_TRUST_ROOT = trustRoot;
}

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-company-pack-'));
  const pair = generateKeyPairSync('ed25519');
  publicKey = pair.publicKey;
  privateKey = pair.privateKey;
  keyId = keyIdFor(publicKey);
  const pem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
  fs.writeFileSync(path.join(tmpDir, `${keyId}.pub`), pem);
  packPath = path.join(tmpDir, 'company-secrets.json');
});

afterEach(() => {
  delete process.env.PG_GATEWAY_COMPANY_PACK;
  delete process.env.PG_GATEWAY_COMPANY_TRUST_ROOT;
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('loadCompanyPackFromEnv (fail-closed, no engine required)', () => {
  test('without the pack env variable company mode is off', async () => {
    await expect(loadCompanyPackFromEnv()).resolves.toBeNull();
  });

  test('a pack without a trust-root env variable refuses to start', async () => {
    writePackFiles(makePack(keyId), signatureFor(makePack(keyId)));
    setEnv(undefined);
    await expect(loadCompanyPackFromEnv()).rejects.toThrow(
      /PG_GATEWAY_COMPANY_TRUST_ROOT is required/
    );
  });

  test('a tampered pack is rejected with the stable error class', async () => {
    const pack = makePack(keyId);
    writePackFiles(pack.replace('PRJ-[0-9]{4}', 'PRJ-[0-9]{5}'), signatureFor(pack));
    setEnv(tmpDir);
    await expect(loadCompanyPackFromEnv()).rejects.toMatchObject({
      name: 'CompanyBundleError',
      code: 'PACK_SIGNATURE_INVALID',
    } satisfies Partial<CompanyBundleError>);
  });

  test('a missing signature file fails closed', async () => {
    fs.writeFileSync(packPath, makePack(keyId));
    setEnv(tmpDir);
    await expect(loadCompanyPackFromEnv()).rejects.toThrow();
  });
});

describeWasm('company pack applied to the engine (B1 integration)', () => {
  afterEach(async () => {
    await updateCompanyRules([]);
  });

  test('a verified pack is applied and detectable', async () => {
    writePackFiles(makePack(keyId), signatureFor(makePack(keyId)));
    setEnv(tmpDir);

    const status = await loadCompanyPackFromEnv();
    expect(status).toMatchObject({
      packId: 'fixture-pack',
      packVersion: '1.0.0',
      keyId,
      ruleCount: 1,
      appliedRuleCount: 1,
    });

    const spans = await detectPii('Projekt PRJ-4711.', { ner_enabled: false, ner_provider: 'off' });
    // rule_id is set only by company rules; PiiSpan.source's TS type does not
    // (yet) include the 'company-secret' value the engine actually returns.
    const company = spans.filter((s) => s.rule_id === 'project-code');
    expect(company).toHaveLength(1);
    expect(company[0]).toMatchObject({ rule_id: 'project-code', entity_type: 'PROJECT_CODE' });
    expect(company[0].text).toBe('PRJ-4711');
  });

  test('the 256KiB plugin input cap leaves the engine budget intact (M3)', async () => {
    // Secret at the very END of a ~250KiB input (the plugin cap is 262144
    // bytes): if the engine's internal budget truncated the scan, this
    // finding would be missing and the cap would be unproven for the stack.
    writePackFiles(makePack(keyId), signatureFor(makePack(keyId)));
    setEnv(tmpDir);
    await loadCompanyPackFromEnv();

    const filler = 'no company secrets here. '.repeat(9700);
    const text = `${filler}PRJ-4711`;
    expect(Buffer.byteLength(text)).toBeGreaterThan(200 * 1024);
    expect(Buffer.byteLength(text)).toBeLessThan(256 * 1024);

    const spans = await detectPii(text, { ner_enabled: false, ner_provider: 'off' });
    expect(spans.some((s) => s.rule_id === 'project-code')).toBe(true);
  });
});

describe('/v1/ready reports the company pack', () => {
  test('the status is exposed metadata-only', async () => {
    const server = createGatewayServer({
      accessLog: false,
      companyPack: {
        packId: 'fixture-pack',
        packVersion: '1.0.0',
        publisher: 'Privacy Guardrail tests',
        keyId,
        ruleCount: 1,
        appliedRuleCount: 1,
      },
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/v1/ready`);
      expect(res.status).toBe(200);
      const body = (await res.json()) as { company: { packId: string } | null };
      expect(body.company).toMatchObject({ packId: 'fixture-pack' });
    } finally {
      server.close();
    }
  });

  test('without a pack the field is null (backwards compatible)', async () => {
    const server = createGatewayServer({ accessLog: false });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as { port: number }).port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/v1/ready`);
      const body = (await res.json()) as { company: unknown };
      expect(body.company).toBeNull();
    } finally {
      server.close();
    }
  });
});
