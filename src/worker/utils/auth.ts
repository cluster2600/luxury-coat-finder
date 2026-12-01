import type { Context, Next } from 'hono';
import type { Env } from '../types';

/** Constant-time string comparison (avoids leaking the token through timing). */
function safeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Reads a secret from its Secrets Store binding, falling back to a plain
 * Worker secret / .dev.vars value. Returns undefined when neither is set.
 */
export async function readSecret(
  store: Env['ADMIN_TOKEN_STORE'],
  plain: string | undefined,
): Promise<string | undefined> {
  if (store) {
    try {
      const value = await store.get();
      if (value) return value;
    } catch (error) {
      console.error('Secrets Store read failed:', error);
    }
  }
  return plain || undefined;
}

/**
 * Guards owner-only endpoints with `Authorization: Bearer <owner token>`.
 * Fails closed: if the secret is not configured, nobody gets in.
 */
export async function requireOwner(c: Context<{ Bindings: Env }>, next: Next) {
  const expected = await readSecret(c.env.ADMIN_TOKEN_STORE, c.env.ADMIN_TOKEN);
  if (!expected) {
    return c.json({ data: null, error: 'Owner token not configured on the server' }, 503);
  }
  const header = c.req.header('authorization') || '';
  const token = header.replace(/^Bearer\s+/i, '');
  if (!token || !safeEqual(token, expected)) {
    return c.json({ data: null, error: 'Unauthorized' }, 401);
  }
  await next();
}

/** Per-IP API rate limit using the Workers rate-limiting binding. */
export async function rateLimit(c: Context<{ Bindings: Env }>, next: Next) {
  const limiter = c.env.API_RATE_LIMITER;
  if (limiter) {
    const key = c.req.header('cf-connecting-ip') || 'unknown';
    const { success } = await limiter.limit({ key });
    if (!success) return c.json({ data: null, error: 'Rate limit exceeded' }, 429);
  }
  await next();
}
