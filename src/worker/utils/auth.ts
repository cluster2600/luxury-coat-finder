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
 * Guards owner-only endpoints with `Authorization: Bearer <ADMIN_TOKEN>`.
 * Fails closed: if the secret is not configured, nobody gets in.
 */
export async function requireOwner(c: Context<{ Bindings: Env }>, next: Next) {
  const expected = c.env.ADMIN_TOKEN;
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
