import type { MessageBatch } from '@cloudflare/workers-types';
import type { Env, ScrapeQueueMessage } from './types';
import { processScrapeQueue } from './services/scraper';
import { runMaintenance } from './services/maintenance';

/** Platforms whose search pages the cron scrapes (the ones with working card selectors). */
export const SCHEDULED_PLATFORMS = ['vestiaire', 'grailed', 'vinted'];

/**
 * Searches run inside each platform's men's (coat) section. No size in the
 * query: platforms match "52" as text and drop listings that state the size
 * as "XL" or "42L"; size is filtered and ranked after the detail page is read.
 */
export const SCHEDULED_QUERIES = [
  'cashmere coat',
  'cashmere overcoat',
  'alpaca coat',
  'camel hair coat',
  'vicuna coat',
  'long cashmere coat',
];

export default {
  async queue(batch: MessageBatch<ScrapeQueueMessage>, env: Env): Promise<void> {
    console.log(`Processing ${batch.messages.length} queue messages`);

    // Browser Rendering limits concurrent sessions; keep a few in flight.
    const maxConcurrent = Math.max(1, Math.min(parseInt(env.MAX_CONCURRENT_SCRAPERS || '3', 10) || 3, 3));
    const running = new Set<Promise<void>>();

    for (const queueMessage of batch.messages) {
      const message = queueMessage.body;
      const promise: Promise<void> = processScrapeQueue(message, env)
        .catch(error => {
          // The scraper records its own failure in D1; acknowledge so a bad
          // listing cannot create an endless retry loop.
          console.error(`Failed ${message.kind ?? 'search'} message ${message.jobId}:`, error);
        })
        .finally(() => {
          queueMessage.ack();
          running.delete(promise);
        });
      running.add(promise);
      if (running.size >= maxConcurrent) await Promise.race(running);
    }

    await Promise.all(running);
  },
};

/** Cron: queue the default searches, then run housekeeping. */
export async function scheduledScrape(event: { cron: string }, env: Env): Promise<void> {
  console.log(`Running scheduled scrape: ${event.cron}`);
  const recentCutoff = new Date(Date.now() - 6 * 3600_000).toISOString();

  try {
    const platforms = await env.DB.prepare(`
      SELECT id FROM platforms WHERE is_active = 1 AND id IN (${SCHEDULED_PLATFORMS.map(() => '?').join(',')})
    `).bind(...SCHEDULED_PLATFORMS).all<{ id: string }>();

    for (const platform of platforms.results) {
      for (const query of SCHEDULED_QUERIES) {
        const recent = await env.DB.prepare(`
          SELECT id FROM scrape_jobs
          WHERE platform_id = ? AND search_query = ? AND status IN ('pending', 'running') AND started_at > ?
        `).bind(platform.id, query, recentCutoff).first();
        if (recent) {
          console.log(`Skipping ${platform.id} - ${query}: recent job exists`);
          continue;
        }

        const jobId = `scheduled_${platform.id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
        const params = { maxPages: 2, useBrowser: true, priority: 3 };
        await env.DB.prepare(`
          INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
          VALUES (?, ?, 'search', 'pending', ?, ?, ?)
        `).bind(jobId, platform.id, query, JSON.stringify(params), new Date().toISOString()).run();

        await env.SCRAPE_QUEUE.send({
          kind: 'search',
          jobId,
          platformId: platform.id,
          searchQuery: query,
          searchParams: params,
          maxPages: 2,
          useBrowser: true,
          priority: 3,
        });
      }
    }
  } catch (error) {
    console.error('Scheduled scrape error:', error);
  }

  try {
    await runMaintenance(env);
  } catch (error) {
    console.error('Maintenance error:', error);
  }
}
