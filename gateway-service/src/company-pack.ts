/**
 * Company-pack loading for the gateway service (ADR 0010, fail-closed).
 *
 * The pack is read from PG_GATEWAY_COMPANY_PACK (file path), its detached
 * signature from `<pack>.sig`, and the trust root directory from
 * PG_GATEWAY_COMPANY_TRUST_ROOT. Verification and rule application happen at
 * startup: an invalid pack must prevent the service from ever accepting
 * traffic — it would otherwise look healthy while its company rules detect
 * nothing (fail-closed chain: bad pack => no start => plugin 503s).
 *
 * Env unset => company mode off, existing deployments unchanged.
 * The secured-factory compose stack always sets both variables.
 */
import * as fs from 'node:fs';

import { updateCompanyRules } from '../../mcp-server/src/engine';
import { verifyCompanyBundle } from '../../mcp-server/src/enterprise';

export interface CompanyPackStatus {
  packId: string;
  packVersion: string;
  publisher: string;
  keyId: string;
  ruleCount: number;
  appliedRuleCount: number;
}

/**
 * Loads, verifies and applies the configured company pack.
 * Returns null when no pack is configured. Throws on any failure
 * (missing files, bad signature, unknown/revoked key, engine rejection).
 */
export async function loadCompanyPackFromEnv(): Promise<CompanyPackStatus | null> {
  const packPath = process.env.PG_GATEWAY_COMPANY_PACK;
  if (!packPath) return null;
  const trustRootDir = process.env.PG_GATEWAY_COMPANY_TRUST_ROOT;
  if (!trustRootDir) {
    throw new Error(
      'PG_GATEWAY_COMPANY_TRUST_ROOT is required when PG_GATEWAY_COMPANY_PACK is set'
    );
  }
  const pack = fs.readFileSync(packPath);
  const signature = fs.readFileSync(`${packPath}.sig`, 'utf8');
  const bundle = verifyCompanyBundle({ pack, signature, trustRootDir });
  const appliedRuleCount = await updateCompanyRules(bundle.rules);
  return {
    packId: bundle.packId,
    packVersion: bundle.packVersion,
    publisher: bundle.publisher,
    keyId: bundle.keyId,
    ruleCount: bundle.rules.length,
    appliedRuleCount,
  };
}
