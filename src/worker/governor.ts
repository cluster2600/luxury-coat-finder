/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers';

/**
 * One instance per platform (idFromName(platformId)). Every browser visit to
 * that platform asks it for a slot first, so visits are spaced evenly across
 * all queue consumers, and a block pauses the platform everywhere at once.
 * (The previous KV flag took up to a minute to reach other locations, so
 * bursts slipped through.) Single-threaded by design: no races.
 */

export type GovernorOutcome = 'ok' | 'blocked' | 'error';

export type AcquireResult =
  | { ok: true; waitMs: number }
  | { ok: false; reason: 'blocked' | 'busy'; retryAfterMs: number };

export interface GovernorStatus {
  platform: string;
  spacingMs: number;
  blockedUntil: string | null;
  backoffLevel: number;
  lastOkAt: string | null;
  lastBlockAt: string | null;
  lastBlockNote: string | null;
  today: { date: string; ok: number; blocked: number; error: number };
}

interface State {
  platform: string;
  nextSlotAt: number;
  blockedUntil: number;
  backoffLevel: number;
  okStreak: number;
  lastOkAt: number | null;
  lastBlockAt: number | null;
  lastBlockNote: string | null;
  today: { date: string; ok: number; blocked: number; error: number };
}

/** Minimum gap between two visits to a platform. */
export const PLATFORM_SPACING_MS: Record<string, number> = {
  // Vinted blocks after a few reads a minute apart, on both engines (02.12.2026).
  vinted: 180_000,
  grailed: 8_000,
  vestiaire: 5_000,
  sanpetuna: 5_000,
  ricardo: 6_000,
  tutti: 8_000,
};

/** First pause after a block; doubles on each repeat block, up to a day. */
const BASE_BACKOFF_MS = 2 * 3600_000;
const MAX_BACKOFF_MS = 24 * 3600_000;
/** Successful visits needed before the backoff level steps back down. */
const RECOVERY_STREAK = 10;

const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const iso = (time: number | null) => (time ? new Date(time).toISOString() : null);

export class PlatformGovernor extends DurableObject {
  private async load(platform: string): Promise<State> {
    const stored = await this.ctx.storage.get<State>('state');
    const now = Date.now();
    const state: State = stored ?? {
      platform,
      nextSlotAt: 0,
      blockedUntil: 0,
      backoffLevel: 0,
      okStreak: 0,
      lastOkAt: null,
      lastBlockAt: null,
      lastBlockNote: null,
      today: { date: day(now), ok: 0, blocked: 0, error: 0 },
    };
    if (state.today.date !== day(now)) state.today = { date: day(now), ok: 0, blocked: 0, error: 0 };
    return state;
  }

  /**
   * Reserves the next visit slot. ok=true with waitMs: sleep that long, then
   * visit. ok=false: the platform is paused (blocked) or the queue of visits
   * is longer than maxWaitMs; try again later.
   */
  async acquire(platform: string, maxWaitMs = 45_000): Promise<AcquireResult> {
    const state = await this.load(platform);
    const now = Date.now();
    if (state.blockedUntil > now) {
      return { ok: false, reason: 'blocked', retryAfterMs: state.blockedUntil - now };
    }
    const spacing = PLATFORM_SPACING_MS[platform] ?? 5_000;
    const slot = Math.max(now, state.nextSlotAt);
    if (slot - now > maxWaitMs) {
      return { ok: false, reason: 'busy', retryAfterMs: slot - now };
    }
    state.nextSlotAt = slot + spacing;
    await this.ctx.storage.put('state', state);
    return { ok: true, waitMs: slot - now };
  }

  async report(platform: string, outcome: GovernorOutcome, note?: string): Promise<void> {
    const state = await this.load(platform);
    const now = Date.now();
    state.today[outcome] += 1;
    if (outcome === 'ok') {
      state.lastOkAt = now;
      state.okStreak += 1;
      if (state.okStreak >= RECOVERY_STREAK && state.backoffLevel > 0) {
        state.backoffLevel -= 1;
        state.okStreak = 0;
      }
    } else if (outcome === 'blocked') {
      const pause = Math.min(BASE_BACKOFF_MS * 2 ** state.backoffLevel, MAX_BACKOFF_MS);
      state.blockedUntil = Math.max(state.blockedUntil, now + pause);
      state.backoffLevel = Math.min(state.backoffLevel + 1, 4);
      state.okStreak = 0;
      state.lastBlockAt = now;
      state.lastBlockNote = (note || '').slice(0, 200) || null;
    }
    await this.ctx.storage.put('state', state);
  }

  async status(platform: string): Promise<GovernorStatus> {
    const state = await this.load(platform);
    return {
      platform: state.platform,
      spacingMs: PLATFORM_SPACING_MS[platform] ?? 5_000,
      blockedUntil: state.blockedUntil > Date.now() ? iso(state.blockedUntil) : null,
      backoffLevel: state.backoffLevel,
      lastOkAt: iso(state.lastOkAt),
      lastBlockAt: iso(state.lastBlockAt),
      lastBlockNote: state.lastBlockNote,
      today: state.today,
    };
  }

  /** Owner override: lift a pause (e.g. after checking the site by hand). */
  async unblock(platform: string): Promise<void> {
    const state = await this.load(platform);
    state.blockedUntil = 0;
    await this.ctx.storage.put('state', state);
  }
}
