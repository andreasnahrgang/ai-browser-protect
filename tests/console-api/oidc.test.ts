import { createHash } from 'node:crypto';

import {
  OIDC_TRANSACTION_TTL_MS,
  createOidcClient,
  createPkcePair,
  decodeIdTokenClaims,
  idTokenClaimsValid,
  type IdTokenClaims,
  type OidcConfig,
  type OidcProvider,
  type TokenExchangeInput,
} from '../../src/console-api/oidc';

const ISSUER = 'https://idp.example.com/tenant';
const CLIENT_ID = 'console-web';
const REDIRECT_URI = 'https://console.example.com/api/auth/callback';

const config: OidcConfig = {
  issuer: ISSUER,
  clientId: CLIENT_ID,
  redirectUri: REDIRECT_URI,
  authorizationEndpoint: `${ISSUER}/authorize`,
};

// The signature segment is never checked by this module: the token endpoint
// is reached over TLS (OIDC Core §3.1.3.7). The double only has to look like
// a compact JWS.
function signedLikeToken(claims: Record<string, unknown>): string {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.test-signature`;
}

interface AttemptOptions {
  exchange?: 'ok' | 'null' | 'throw';
  code?: string;
  /** Epoch ms for begin and callback. */
  at?: number;
  callbackDelayMs?: number;
}

async function attempt(
  patch: (claims: Record<string, unknown>) => Record<string, unknown> = (claims) => claims,
  options: AttemptOptions = {},
) {
  const at = options.at ?? Date.now();
  const calls: TokenExchangeInput[] = [];
  let nonce = '';
  const provider: OidcProvider = {
    async exchangeCode(input) {
      calls.push(input);
      if (options.exchange === 'null') return null;
      if (options.exchange === 'throw') throw new Error('token endpoint down');
      return {
        idToken: signedLikeToken(
          patch({
            iss: ISSUER,
            aud: CLIENT_ID,
            exp: Math.floor(at / 1000) + 300,
            sub: 'alice@example.com',
            nonce,
          }),
        ),
      };
    },
  };
  const client = createOidcClient(config, provider);
  const { url, state } = client.beginLogin(at);
  const query = new URL(url).searchParams;
  nonce = query.get('nonce') ?? '';
  const claims = await client.completeLogin(
    { code: options.code ?? 'auth-code', state },
    at + (options.callbackDelayMs ?? 0),
  );
  return { claims, calls, query, state };
}

describe('console API OIDC client', () => {
  test('builds the authorization URL with S256 PKCE, state and nonce', () => {
    const client = createOidcClient(config, { exchangeCode: async () => null });
    const { url, state } = client.beginLogin(1_800_000_000_000);
    const target = new URL(url);
    const query = target.searchParams;

    expect(target.protocol).toBe('https:');
    expect(target.origin).toBe('https://idp.example.com');
    expect(target.pathname).toBe('/tenant/authorize');
    expect(query.get('response_type')).toBe('code');
    expect(query.get('client_id')).toBe(CLIENT_ID);
    expect(query.get('redirect_uri')).toBe(REDIRECT_URI);
    expect(query.get('scope')).toBe('openid');
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(query.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(query.get('nonce')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(query.get('state')).toBe(state);
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  test('gives every login a fresh state, nonce and verifier', () => {
    const client = createOidcClient(config, { exchangeCode: async () => null });
    const first = new URL(client.beginLogin().url).searchParams;
    const second = new URL(client.beginLogin().url).searchParams;
    expect(first.get('state')).not.toBe(second.get('state'));
    expect(first.get('nonce')).not.toBe(second.get('nonce'));
    expect(first.get('code_challenge')).not.toBe(second.get('code_challenge'));
  });

  test('derives the S256 challenge from the verifier it later exchanges', () => {
    const first = createPkcePair();
    const second = createPkcePair();
    expect(first.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.challenge).toBe(createHash('sha256').update(first.verifier).digest('base64url'));
    expect(first.verifier).not.toBe(second.verifier);
  });

  test('exchanges the code with the stored verifier and returns verified claims', async () => {
    const { claims, calls, query } = await attempt();
    expect(claims).toMatchObject({ iss: ISSUER, aud: CLIENT_ID, sub: 'alice@example.com' });
    expect(calls).toHaveLength(1);
    expect(calls[0].code).toBe('auth-code');
    expect(calls[0].redirectUri).toBe(REDIRECT_URI);
    expect(createHash('sha256').update(calls[0].codeVerifier).digest('base64url')).toBe(
      query.get('code_challenge'),
    );
  });

  test('accepts an audience list that contains the client id', async () => {
    const { claims } = await attempt((base) => ({ ...base, aud: ['another-api', CLIENT_ID] }));
    expect(claims).not.toBeNull();
  });

  test('consumes the state once, so a replayed or foreign callback fails', async () => {
    const at = Date.now();
    let nonce = '';
    const provider: OidcProvider = {
      async exchangeCode() {
        return {
          idToken: signedLikeToken({
            iss: ISSUER,
            aud: CLIENT_ID,
            exp: Math.floor(at / 1000) + 300,
            sub: 'alice@example.com',
            nonce,
          }),
        };
      },
    };
    const client = createOidcClient(config, provider);
    const login = client.beginLogin(at);
    nonce = new URL(login.url).searchParams.get('nonce') ?? '';

    expect(await client.completeLogin({ code: 'auth-code', state: login.state }, at)).not.toBeNull();
    expect(await client.completeLogin({ code: 'auth-code', state: login.state }, at)).toBeNull();
    expect(await client.completeLogin({ code: 'auth-code', state: 'A'.repeat(43) }, at)).toBeNull();
  });

  test('rejects an expired login transaction without calling the provider', async () => {
    const at = 1_800_000_000_000;
    const { claims, calls } = await attempt(undefined, {
      at,
      callbackDelayMs: OIDC_TRANSACTION_TTL_MS,
    });
    expect(claims).toBeNull();
    expect(calls).toHaveLength(0);
  });

  test.each([
    ['a foreign issuer', { iss: 'https://idp.attacker.example' }],
    ['a foreign audience', { aud: 'console-signer' }],
    ['an audience list without the client', { aud: ['console-signer', 'console-web-old'] }],
    ['an expired token', { exp: 1 }],
    ['a non-numeric expiry', { exp: 'soon' }],
    ['a foreign nonce', { nonce: 'a-different-nonce' }],
    ['a missing nonce', { nonce: undefined }],
    ['a missing subject', { sub: undefined }],
    ['a non-string subject', { sub: 42 }],
  ])('rejects a token with %s', async (_label, patch) => {
    const { claims, calls } = await attempt((base) => ({ ...base, ...patch }));
    expect(calls).toHaveLength(1);
    expect(claims).toBeNull();
  });

  test('fails closed when the token exchange fails or throws', async () => {
    expect((await attempt(undefined, { exchange: 'null' })).claims).toBeNull();
    expect((await attempt(undefined, { exchange: 'throw' })).claims).toBeNull();
  });

  test('rejects a malformed code or token shape', async () => {
    expect((await attempt(undefined, { code: 'bad code with spaces' })).claims).toBeNull();
    expect((await attempt(undefined, { code: '' })).claims).toBeNull();
    expect(decodeIdTokenClaims(undefined)).toBeNull();
    expect(decodeIdTokenClaims('not-a-jwt')).toBeNull();
    expect(decodeIdTokenClaims('a.b.c')).toBeNull();
    expect(decodeIdTokenClaims(`${'a'.repeat(20_000)}.e30.x`)).toBeNull();
  });

  test('checks claims only on an object with a non-empty expected nonce', () => {
    const claims: IdTokenClaims = { iss: ISSUER, aud: CLIENT_ID, exp: 4_000_000_000, sub: 'alice' };
    expect(idTokenClaimsValid({ claims, issuer: ISSUER, clientId: CLIENT_ID, nonce: '' })).toBe(false);
    expect(idTokenClaimsValid({ claims, issuer: '', clientId: CLIENT_ID, nonce: 'n' })).toBe(false);
    expect(idTokenClaimsValid({ claims: null, issuer: ISSUER, clientId: CLIENT_ID, nonce: 'n' })).toBe(
      false,
    );
  });

  test('refuses an unsafe or incomplete configuration', () => {
    const provider: OidcProvider = { exchangeCode: async () => null };
    expect(() => createOidcClient({ ...config, issuer: '' }, provider)).toThrow(TypeError);
    expect(() =>
      createOidcClient({ ...config, authorizationEndpoint: 'http://idp.example.com/authorize' }, provider),
    ).toThrow(TypeError);
    expect(() => createOidcClient({ ...config, redirectUri: 'http://console.example.com/cb' }, provider))
      .toThrow(TypeError);
    expect(() => createOidcClient(config, {} as OidcProvider)).toThrow(TypeError);
  });
});
