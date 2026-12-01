import type { Env } from '../types';

/** Approximate rates, used only when the ECB feed is unreachable. 1 unit → CHF. */
export const FALLBACK_TO_CHF: Record<string, number> = {
  CHF: 1,
  EUR: 0.94,
  USD: 0.8,
  GBP: 1.07,
  JPY: 0.0054,
  SEK: 0.083,
  NOK: 0.078,
  DKK: 0.126,
  PLN: 0.22,
  CZK: 0.037,
  CAD: 0.58,
  AUD: 0.53,
};

const CACHE_KEY = 'fx:to-chf:v1';

/**
 * Daily ECB reference rates via frankfurter.app, cached in KV for 12 hours.
 * Returns how many CHF one unit of each currency is worth.
 */
export async function getRatesToChf(env: Pick<Env, 'CACHE'>): Promise<Record<string, number>> {
  try {
    const cached = await env.CACHE.get(CACHE_KEY, 'json') as Record<string, number> | null;
    if (cached) return { ...FALLBACK_TO_CHF, ...cached };
  } catch {
    // fall through to fetch
  }
  try {
    const response = await fetch('https://api.frankfurter.app/latest?from=CHF', { cf: { cacheTtl: 3600 } } as RequestInit);
    if (response.ok) {
      const body = await response.json() as { rates?: Record<string, number> };
      const toChf: Record<string, number> = { CHF: 1 };
      for (const [currency, perChf] of Object.entries(body.rates ?? {})) {
        if (perChf > 0) toChf[currency] = 1 / perChf;
      }
      await env.CACHE.put(CACHE_KEY, JSON.stringify(toChf), { expirationTtl: 12 * 3600 });
      return { ...FALLBACK_TO_CHF, ...toChf };
    }
  } catch (error) {
    console.warn('FX fetch failed, using fallback rates:', error);
  }
  return { ...FALLBACK_TO_CHF };
}

export function toChfCents(cents: number | null | undefined, currency: string | null | undefined, rates: Record<string, number>): number | null {
  if (cents === null || cents === undefined) return null;
  const rate = rates[(currency || 'EUR').toUpperCase()];
  return rate ? Math.round(cents * rate) : null;
}
