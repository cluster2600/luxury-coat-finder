import type { Env } from '../types';

/**
 * Scraping events in Workers Analytics Engine (dataset `lcf_events`).
 *   blob1 = event, blob2 = platform, blob3 = product id, blob4 = note
 *   double1 = value (count, cards found, CHF cents…), index1 = platform
 * Query with the Analytics Engine SQL API, e.g.
 *   SELECT blob1 AS event, blob2 AS platform, SUM(_sample_interval) AS n
 *   FROM lcf_events WHERE timestamp > NOW() - INTERVAL '1' DAY GROUP BY event, platform
 */
export type MetricEvent =
  | 'search_page' | 'search_empty'
  | 'page_read' | 'page_skipped' | 'page_error' | 'blocked' | 'removed'
  | 'visual_check' | 'visual_short' | 'visual_book'
  | 'price_change' | 'alert';

export function track(
  env: Pick<Env, 'METRICS'>,
  event: MetricEvent,
  platform: string,
  extra: { productId?: string; note?: string; value?: number } = {},
): void {
  try {
    env.METRICS?.writeDataPoint({
      blobs: [event, platform, extra.productId ?? '', (extra.note ?? '').slice(0, 200)],
      doubles: [extra.value ?? 1],
      indexes: [platform],
    });
  } catch {
    // Metrics must never break scraping.
  }
}
