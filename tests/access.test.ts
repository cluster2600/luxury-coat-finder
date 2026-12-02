import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { accessTokenFrom, verifyAccessJwt } from '../src/worker/utils/access';

const env = { ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', ACCESS_AUD: 'aud-123' };
let privateKey: CryptoKey;
let publicJwk: JsonWebKey;

const b64url = (data: Uint8Array | string) =>
  Buffer.from(typeof data === 'string' ? data : data).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function sign(payload: Record<string, unknown>, kid = 'k1'): Promise<string> {
  const head = b64url(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const signature = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(signature)}`;
}

const now = () => Math.floor(Date.now() / 1000);
const valid = () => ({ aud: ['aud-123'], exp: now() + 600, iss: 'https://team.cloudflareaccess.com', email: 'owner@example.com', sub: 'u1' });

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  ) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: 'k1' }] }))));
});

afterEach(() => vi.clearAllMocks());

describe('verifyAccessJwt', () => {
  it('accepts a correctly signed token for this app', async () => {
    expect(await verifyAccessJwt(await sign(valid()), env)).toEqual({ email: 'owner@example.com', sub: 'u1' });
  });

  it('rejects another app, another team, an expired token or an unknown key', async () => {
    expect(await verifyAccessJwt(await sign({ ...valid(), aud: ['other-app'] }), env)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...valid(), iss: 'https://evil.cloudflareaccess.com' }), env)).toBeNull();
    expect(await verifyAccessJwt(await sign({ ...valid(), exp: now() - 10 }), env)).toBeNull();
    expect(await verifyAccessJwt(await sign(valid(), 'unknown-kid'), env)).toBeNull();
  });

  it('rejects a tampered payload and garbage', async () => {
    const token = await sign(valid());
    const [head, , sig] = token.split('.');
    const forged = `${head}.${b64url(JSON.stringify({ ...valid(), email: 'attacker@example.com' }))}.${sig}`;
    expect(await verifyAccessJwt(forged, env)).toBeNull();
    expect(await verifyAccessJwt('not-a-jwt', env)).toBeNull();
    expect(await verifyAccessJwt('', env)).toBeNull();
  });

  it('is disabled when Access is not configured', async () => {
    expect(await verifyAccessJwt(await sign(valid()), { ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' })).toBeNull();
  });
});

describe('accessTokenFrom', () => {
  const headers = (values: Record<string, string>) => ({ header: (name: string) => values[name.toLowerCase()] });
  it('reads the Access header first, then the CF_Authorization cookie', () => {
    expect(accessTokenFrom(headers({ 'cf-access-jwt-assertion': 'h', cookie: 'CF_Authorization=c' }))).toBe('h');
    expect(accessTokenFrom(headers({ cookie: 'a=1; CF_Authorization=c; b=2' }))).toBe('c');
    expect(accessTokenFrom(headers({}))).toBe('');
  });
});
