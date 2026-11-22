import type { CompanySecretsStatus } from '../shared/company-secrets/status';
import type { StatusPill } from './view-models';

/**
 * The popup's one-line Company Secrets view.
 *
 * Hidden until the feature has something to say: a first run with no host and
 * no pack is "unconfigured", not a degraded state worth a permanent pill. An
 * administrator who wants the host-missing detail opens the options page.
 */
export function companySecretsPill(
  status: CompanySecretsStatus | null,
  now: number = Date.now(),
): StatusPill | null {
  if (!status || !isConfigured(status)) return null;

  const pack = packDescription(status);
  const version = status.packVersion ? `v${status.packVersion}` : null;
  const synced =
    status.lastSyncAt === null ? '' : ` Last sync ${ageLabel(status.lastSyncAt, now)}.`;
  const count = `${status.activeRuleCount} ${status.activeRuleCount === 1 ? 'rule' : 'rules'}`;

  if (status.lastErrorCode === 'PACK_REVOKED') {
    return {
      label: 'revoked',
      tone: 'danger',
      title: `Company secrets: the pack or its key was revoked, so no rules are active.${synced}`,
    };
  }
  if (status.signatureState === 'invalid') {
    const signature = status.lastErrorCode?.startsWith('PACK_SIGNATURE') ?? false;
    return {
      label: signature ? 'signature invalid' : 'pack rejected',
      tone: 'danger',
      title: `Company secrets: ${status.lastError ?? 'the pack was rejected'}. ${
        status.activeRuleCount > 0 ? `Still running ${count}.` : 'No rules are active.'
      }`,
    };
  }
  if (status.lastErrorCode) {
    return {
      label: status.lastErrorCode.startsWith('PACK_') ? 'pack rejected' : 'host error',
      tone: 'danger',
      title: `Company secrets: ${status.lastError ?? status.lastErrorCode}.${synced}`,
    };
  }
  if (status.rejectedRules.length > 0) {
    return {
      label: `${status.rejectedRules.length} rejected`,
      tone: 'danger',
      title: `Company secrets: the Rust pipeline rejected ${status.rejectedRules.length} rule(s). ${count} active.${synced}`,
    };
  }
  if (status.source === 'cache') {
    const age = status.cacheAgeHours === null ? null : `${Math.floor(status.cacheAgeHours)}h old`;
    const host = status.hostState === 'not-installed' ? ' The native host is not installed.' : '';
    return {
      label: compact(['cached', version, age]),
      tone: 'muted',
      title: `Company secrets: serving ${count} from the local cache.${age ? ` ${age}.` : ''}${pack}${host}`,
    };
  }
  if (status.hostState === 'not-installed') {
    return {
      label: 'host not installed',
      tone: 'muted',
      title:
        'Company secrets: the native host is not installed, so tenant rules cannot be read. ' +
        'No cached rules.',
    };
  }
  if (status.source === 'none') {
    return {
      label: 'no rules',
      tone: 'muted',
      title: `Company secrets: the host answered but no rules are active.${synced}`,
    };
  }
  return {
    label: compact([
      count,
      version,
      status.lastSyncAt === null ? null : ageLabel(status.lastSyncAt, now),
    ]),
    tone: 'ok',
    title: `Company secrets: ${count}.${pack}${synced}`,
  };
}

/** Join the parts a compact pill label shows without leaving stray separators. */
function compact(parts: Array<string | null>): string {
  return parts.filter((part): part is string => Boolean(part)).join(' · ');
}

function isConfigured(status: CompanySecretsStatus): boolean {
  return (
    status.packId !== null ||
    status.activeRuleCount > 0 ||
    status.source !== 'none' ||
    status.lastSyncAt !== null ||
    status.lastErrorCode !== null
  );
}

function packDescription(status: CompanySecretsStatus): string {
  if (!status.packId) return '';
  const version = status.packVersion ? ` v${status.packVersion}` : '';
  return ` Pack ${status.packId}${version}.`;
}

function ageLabel(timestamp: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
