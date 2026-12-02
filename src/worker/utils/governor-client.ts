import type { Env } from '../types';
import type { GovernorStatus } from '../governor';

/** The platform is paused (it blocked us) or too busy right now. */
export class PlatformPausedError extends Error {
  constructor(public platform: string, public reason: 'blocked' | 'busy', public retryAfterMs: number) {
    super(`${platform} is ${reason === 'blocked' ? 'paused after a block' : 'busy'}; retry in ${Math.ceil(retryAfterMs / 60_000)} min`);
  }
}

/** Thrown by page readers when the platform served a rate-limit / bot page. */
export class BlockedError extends Error {}

const stub = (env: Pick<Env, 'GOVERNOR'>, platform: string) => env.GOVERNOR.get(env.GOVERNOR.idFromName(platform));

/**
 * Runs one browser visit to a platform inside its governor slot: waits for the
 * slot, runs `visit`, and reports ok / blocked / error back to the governor.
 */
export async function withPlatformSlot<T>(env: Pick<Env, 'GOVERNOR'>, platform: string, visit: () => Promise<T>, maxWaitMs = 45_000): Promise<T> {
  const governor = stub(env, platform);
  const slot = await governor.acquire(platform, maxWaitMs);
  if (!slot.ok) throw new PlatformPausedError(platform, slot.reason, slot.retryAfterMs);
  if (slot.waitMs > 0) await new Promise(resolve => setTimeout(resolve, slot.waitMs));
  try {
    const result = await visit();
    await governor.report(platform, 'ok');
    return result;
  } catch (error) {
    if (error instanceof BlockedError) await governor.report(platform, 'blocked', error.message);
    else await governor.report(platform, 'error', error instanceof Error ? error.message : String(error));
    throw error;
  }
}

export async function platformStatus(env: Pick<Env, 'GOVERNOR'>, platform: string): Promise<GovernorStatus> {
  return stub(env, platform).status(platform);
}

export async function unblockPlatform(env: Pick<Env, 'GOVERNOR'>, platform: string): Promise<void> {
  await stub(env, platform).unblock(platform);
}
