import {
  createProcessSignerClient,
  parseSignerSignature,
  SignerError,
} from '../../src/console-api/signer';

const KEY_ID = '0123456789abcdef0123456789abcdef';
const SIGNATURE = Buffer.alloc(64, 7).toString('base64');
const REQUEST = {
  action: 'publish' as const,
  bundleHash: 'a'.repeat(64),
  keyId: KEY_ID,
  ledgerRecordHash: 'b'.repeat(64),
  at: 1_800_000_000_000,
};

describe('console API signer boundary', () => {
  test('accepts a detached signature for the configured key only', () => {
    expect(parseSignerSignature({ keyId: KEY_ID, signature: SIGNATURE, at: 5 }, KEY_ID)).toEqual({
      keyId: KEY_ID,
      signature: SIGNATURE,
      at: 5,
    });
    expect(() => parseSignerSignature({ keyId: 'f'.repeat(32), signature: SIGNATURE }, KEY_ID))
      .toThrow(SignerError);
    expect(() => parseSignerSignature({ keyId: KEY_ID, signature: 'not-base64' }, KEY_ID))
      .toThrow(SignerError);
    expect(() => parseSignerSignature(null, KEY_ID)).toThrow(SignerError);
    expect(() => parseSignerSignature({ keyId: KEY_ID, signature: SIGNATURE }, 'not-a-key-id'))
      .toThrow(SignerError);
  });

  test('calls a separate process with the request on stdin', async () => {
    const answer = JSON.stringify({ keyId: KEY_ID, signature: SIGNATURE, at: 9 });
    const client = createProcessSignerClient({
      command: process.execPath,
      args: [
        '-e',
        `let data = ''; process.stdin.on('data', (chunk) => { data += chunk; });`
        + `process.stdin.on('end', () => { if (!data.includes('ledgerRecordHash')) process.exit(1);`
        + ` process.stdout.write(${JSON.stringify(answer)}); });`,
      ],
      keyId: KEY_ID,
    });

    await expect(client.sign(REQUEST)).resolves.toEqual({ keyId: KEY_ID, signature: SIGNATURE, at: 9 });
  });

  test('fails closed on a failing signer process', async () => {
    const client = createProcessSignerClient({
      command: process.execPath,
      args: ['-e', "process.stdin.resume(); process.stdin.on('end', () => process.exit(3));"],
      keyId: KEY_ID,
    });

    await expect(client.sign(REQUEST)).rejects.toThrow(SignerError);
  });
});
