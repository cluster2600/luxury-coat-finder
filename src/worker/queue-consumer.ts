import type { MessageBatch } from '@cloudflare/workers-types';
import type { Env, ScrapeQueueMessage } from './types';
import { processScrapeQueue } from './services/scraper';

export { SCHEDULED_PLATFORMS, SCHEDULED_QUERIES } from './workflows/scrape-run';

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

/**
 * Cron: start a durable scraping run (Workflow). Every search and the
 * maintenance pass are separate steps with their own retries and history.
 */
export async function scheduledScrape(event: { cron: string; scheduledTime?: number }, env: Env): Promise<void> {
  const stamp = new Date(event.scheduledTime ?? Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  try {
    const instance = await env.SCRAPE_RUN.create({ id: `cron-${stamp}`, params: { reason: 'cron' } });
    console.log(`Started scrape run ${instance.id} for ${event.cron}`);
  } catch (error) {
    console.error('Could not start scrape run:', error);
  }
}