import type { Env } from '../types';

/**
 * Cloudflare Access sign-in. Access protects only /auth/login; after signing
 * in there, the browser holds a CF_Authorization cookie (an RS256 JWT signed
 * by the team's keys) that the Worker verifies on owner API calls. The API
 * itself stays outside Access so bearer-token scripts keep working.
 */

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }

let cachedKeys: { at: number; keys: Jwk[] } | null = null;

async function teamKeys(teamDomain: string): Promise<Jwk[]> {
  if (cachedKeys && Date.now() - cachedKeys.at < 3600_000) return cachedKeys.keys;
  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600 } } as RequestInit);
  if (!response.ok) throw new Error(`Access certs HTTP ${response.status}`);
  const body = await response.json() as { keys?: Jwk[] };
  cachedKeys = { at: Date.now(), keys: body.keys ?? [] };
  return cachedKeys.keys;
}

function base64UrlDecode(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
}

export interface AccessIdentity {
  email: string | null;
  sub: string;
}

/** Returns the signed-in identity, or null if the token is missing or invalid. */
export async function verifyAccessJwt(token: string, env: Pick<Env, 'ACCESS_TEAM_DOMAIN' | 'ACCESS_AUD'>): Promise<AccessIdentity | null> {
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { kid?: string; alg?: string };
    const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as {
      aud?: string | string[]; exp?: number; nbf?: number; iss?: string; email?: string; sub?: string;
    };
    if (header.alg !== 'RS256') return null;

    const now = Math.floor(Date.now() / 1000);
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.includes(env.ACCESS_AUD)) return null;
    if (!payload.exp || payload.exp < now) return null;
    if (payload.nbf && payload.nbf > now + 60) return null;
    if (payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;

    const jwk = (await teamKeys(env.ACCESS_TEAM_DOMAIN)).find(key => key.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true } as JsonWebKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      base64UrlDecode(parts[2]) as unknown as ArrayBuffer,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return valid ? { email: payload.email ?? null, sub: payload.sub ?? '' } : null;
  } catch {
    return null;
  }
}

/** The Access token from the Access header (behind Access) or the session cookie. */
export function accessTokenFrom(headers: { header(name: string): string | undefined }): string {
  const fromHeader = headers.header('cf-access-jwt-assertion');
  if (fromHeader) return fromHeader;
  const cookie = headers.header('cookie') || '';
  return cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1] ?? '';
}
