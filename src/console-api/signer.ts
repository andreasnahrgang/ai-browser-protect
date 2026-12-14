/**
 * Signer boundary of the console API (ADR 0022 §4, step 3.3b).
 *
 * The API never holds the signing key. It sends the hash of the exact bundle
 * bytes, the configured key id, and the ledger record hash that proves the
 * four-eyes publish, and receives a detached signature. `console-signer` is a
 * separate process with its own OS identity and custody; this module knows
 * only the call contract, so the private key cannot reach the web/API process.
 *
 * Fail closed: without a configured client or key id, or on any error, timeout,
 * or malformed answer, the publish is refused and nothing is appended.
 */
import { spawn } from 'node:child_process';

export const SIGNER_KEY_ID_PATTERN = /^[0-9a-f]{32}$/;
export const SIGNER_TIMEOUT_MS = 5_000;
export const SIGNER_MAX_RESPONSE_BYTES = 4 * 1024;

/** Metadata only: never bundle bytes, policy content, or key material. */
export interface SignerRequest {
  action: 'publish';
  /** SHA-256 of the exact bundle bytes that were approved. */
  bundleHash: string;
  /** Key id the signer must use; the answer must echo it. */
  keyId: string;
  /** `hash` of the ledger record that carries the four-eyes approval. */
  ledgerRecordHash: string;
  at: number;
}

export interface SignerSignature {
  keyId: string;
  /** Detached Ed25519 signature over the bundle bytes, base64. */
  signature: string;
  /** Epoch milliseconds the signer reports; never trusted as authority. */
  at: number;
}

export interface SignerClient {
  sign(request: SignerRequest): Promise<SignerSignature>;
}

export class SignerError extends Error {
  constructor() {
    super('signer-failed');
    this.name = 'SignerError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validate the signer answer at the trust boundary. An answer for another key
 * or with a malformed signature is rejected, never passed to the caller.
 */
export function parseSignerSignature(raw: unknown, expectedKeyId: string): SignerSignature {
  if (!SIGNER_KEY_ID_PATTERN.test(expectedKeyId)) throw new SignerError();
  if (!isRecord(raw)) throw new SignerError();
  if (raw.keyId !== expectedKeyId) throw new SignerError();
  const signature = raw.signature;
  if (typeof signature !== 'string' || signature.length > 1024) throw new SignerError();
  if (Buffer.from(signature, 'base64').length !== 64) throw new SignerError();
  const at = typeof raw.at === 'number' && Number.isInteger(raw.at) && raw.at > 0 ? raw.at : Date.now();
  return { keyId: expectedKeyId, signature, at };
}

export interface ProcessSignerOptions {
  /** `console-signer` executable; only this process sees the private key. */
  command: string;
  args?: readonly string[];
  keyId: string;
  timeoutMs?: number;
}

/**
 * SignerClient that calls a separate process: one JSON request on stdin, one
 * JSON signature on stdout. Output is capped and the call is bounded, so a
 * hung or chatty signer cannot stall or flood the API.
 */
export function createProcessSignerClient(options: ProcessSignerOptions): SignerClient {
  return {
    sign(request) {
      if (!SIGNER_KEY_ID_PATTERN.test(options.keyId) || request.keyId !== options.keyId) {
        return Promise.reject(new SignerError());
      }
      return new Promise<SignerSignature>((resolve, reject) => {
        const child = spawn(options.command, [...(options.args ?? [])], {
          stdio: ['pipe', 'pipe', 'ignore'],
        });
        const chunks: Buffer[] = [];
        let bytes = 0;
        let settled = false;

        const fail = (): void => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          child.kill();
          reject(new SignerError());
        };

        const timer = setTimeout(fail, options.timeoutMs ?? SIGNER_TIMEOUT_MS);
        timer.unref?.();

        child.stdout.on('data', (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > SIGNER_MAX_RESPONSE_BYTES) {
            fail();
            return;
          }
          chunks.push(chunk);
        });
        child.on('error', fail);
        child.stdin.on('error', fail);
        child.on('close', (code) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (code !== 0) {
            reject(new SignerError());
            return;
          }
          try {
            resolve(parseSignerSignature(JSON.parse(Buffer.concat(chunks).toString('utf8')), options.keyId));
          } catch {
            reject(new SignerError());
          }
        });
        child.stdin.end(`${JSON.stringify(request)}\n`);
      });
    },
  };
}
