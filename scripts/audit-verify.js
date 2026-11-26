#!/usr/bin/env node
/**
 * Offline verifier for a Privacy Guardrail audit export.
 *
 * Usage:
 *   node scripts/audit-verify.js <export.json> [--key <base64-audit-key>]
 *
 * Without --key it verifies the hash chain, sequence, and checkpoint
 * consistency. With --key it also verifies the checkpoint HMAC and the export
 * signature. The canonicalization must match
 * src/shared/audit/audit-log.ts; tests/shared/audit-cli.test.ts guards this.
 */

const crypto = require('crypto');
const fs = require('fs');

const GENESIS = 'GENESIS';

function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function hmacHex(key, text) {
  return crypto.createHmac('sha256', key).update(text, 'utf8').digest('hex');
}

function sortedObject(value) {
  const sorted = {};
  for (const key of Object.keys(value).sort()) sorted[key] = value[key];
  return sorted;
}

function canonicalEvent(event) {
  return JSON.stringify({
    version: event.version,
    id: event.id,
    sequence: event.sequence,
    timestamp: event.timestamp,
    type: event.type,
    severity: event.severity,
    source: event.source,
    actorId: event.actorId,
    deviceId: event.deviceId,
    policyVersion: event.policyVersion ?? null,
    policyKeys: event.policyKeys ?? null,
    ruleIds: event.ruleIds ?? null,
    categories: event.categories ? sortedObject(event.categories) : null,
    spanCount: event.spanCount ?? null,
    recordCount: event.recordCount ?? null,
    confirmedCount: event.confirmedCount ?? null,
    ignoredCount: event.ignoredCount ?? null,
    blockedCount: event.blockedCount ?? null,
    overrideCount: event.overrideCount ?? null,
    durationMs: event.durationMs ?? null,
    errorCode: event.errorCode ?? null,
    reasonCode: event.reasonCode ?? null,
    prevHash: event.prevHash,
  });
}

function canonicalCheckpoint(checkpoint) {
  return JSON.stringify({
    version: checkpoint.version,
    count: checkpoint.count,
    firstSequence: checkpoint.firstSequence,
    firstPrevHash: checkpoint.firstPrevHash,
    headHash: checkpoint.headHash,
    updatedAt: checkpoint.updatedAt,
    keyId: checkpoint.keyId,
  });
}

function verify(exported, keyBase64) {
  const errors = [];
  const events = Array.isArray(exported.events) ? exported.events : null;
  if (!events) return { ok: false, errors: ['export has no events array'], count: 0 };
  const checkpoint = exported.checkpoint;
  if (!checkpoint) return { ok: false, errors: ['export has no checkpoint'], count: events.length };

  if (events.length === 0) {
    if (checkpoint.count !== 0) errors.push('checkpoint count is non-zero for an empty log');
    return { ok: errors.length === 0, errors, count: 0 };
  }

  const key = keyBase64 ? Buffer.from(keyBase64, 'base64') : null;
  if (key) {
    const expected = hmacHex(key, canonicalCheckpoint(checkpoint));
    if (expected !== checkpoint.hmac) errors.push('checkpoint HMAC does not match');
    if (exported.signature) {
      const body = `${exported.exportedAt}\n${events.map((event) => event.hash).join('\n')}`;
      const signature = hmacHex(key, body);
      if (signature !== exported.signature.value) errors.push('export signature does not match');
    }
  }

  for (let i = 0; i < events.length; i += 1) {
    const event = events[i];
    const expectedSequence = i === 0 ? checkpoint.firstSequence : events[i - 1].sequence + 1;
    if (event.sequence !== expectedSequence) {
      errors.push(`sequence mismatch at index ${i}: expected ${expectedSequence}, got ${event.sequence}`);
      break;
    }
    const expectedPrev = i === 0 ? checkpoint.firstPrevHash : events[i - 1].hash;
    if (event.prevHash !== expectedPrev) {
      errors.push(`prevHash mismatch at sequence ${event.sequence}`);
      break;
    }
    const { hash, ...withoutHash } = event;
    if (sha256Hex(canonicalEvent(withoutHash)) !== hash) {
      errors.push(`hash mismatch at sequence ${event.sequence}`);
      break;
    }
  }

  if (events.length !== checkpoint.count) {
    errors.push(`checkpoint count ${checkpoint.count} does not match ${events.length} events`);
  }
  const first = events[0];
  const last = events[events.length - 1];
  if (first.sequence !== checkpoint.firstSequence || first.prevHash !== checkpoint.firstPrevHash) {
    errors.push('checkpoint first anchor does not match the first event');
  }
  if (last.hash !== checkpoint.headHash) {
    errors.push('checkpoint head hash does not match the last event');
  }

  return { ok: errors.length === 0, errors, count: events.length };
}

function main(argv) {
  const [file, ...rest] = argv;
  if (!file) {
    console.error('Usage: node scripts/audit-verify.js <export.json> [--key <base64-audit-key>]');
    process.exitCode = 2;
    return;
  }
  let key;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--key') {
      key = rest[i + 1];
      i += 1;
    } else {
      console.error(`Unknown option: ${rest[i]}`);
      process.exitCode = 2;
      return;
    }
  }

  let exported;
  try {
    exported = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`Cannot read export: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
    return;
  }

  const result = verify(exported, key);
  if (result.ok) {
    console.log(`OK: ${result.count} event(s) verified${key ? ' (chain, checkpoint, signature)' : ' (chain and checkpoint consistency)'}.`);
    return;
  }
  console.error(`FAIL: ${result.errors.join('; ')}`);
  process.exitCode = 1;
}

if (require.main === module) {
  main(process.argv.slice(2));
}

module.exports = { verify, canonicalEvent, canonicalCheckpoint, GENESIS };
