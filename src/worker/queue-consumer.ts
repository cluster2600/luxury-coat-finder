import type { MessageBatch } from '@cloudflare/workers-types';
import type { Env, ScrapeQueueMessage } from './types';
import { BlockedError, PlatformPausedError } from './utils/governor-client';
import { processScrapeQueue } from './services/scraper';

import { SCHEDULED_PLATFORMS } from './services/schedule';
export { SCHEDULED_PLATFORMS, SCHEDULED_QUERIES } from './services/schedule';

export default {
  async queue(batch: MessageBatch<ScrapeQueueMessage>, env: Env): Promise<void> {
    console.log(`Processing ${batch.messages.length} queue messages`);

    // Browser Rendering limits concurrent sessions; keep a few in flight.
    const maxConcurrent = Math.max(1, Math.min(parseInt(env.MAX_CONCURRENT_SCRAPERS || '3', 10) || 3, 3));
    const running = new Set<Promise<void>>();

    for (const queueMessage of batch.messages) {
      const message = queueMessage.body;
      const promise: Promise<void> = processScrapeQueue(message, env, queueMessage.attempts < 3)
        .then(() => queueMessage.ack())
        .catch(error => {
          const blocked = error instanceof BlockedError || (error instanceof PlatformPausedError && error.reason === 'blocked');
          console.error(`Failed ${message.kind ?? 'search'} message ${message.jobId}:`, error);
          if (blocked || queueMessage.attempts >= 3) queueMessage.ack();
          else queueMessage.retry({ delaySeconds: error instanceof PlatformPausedError
            ? Math.min(43200, Math.ceil(error.retryAfterMs / 1000)) : 60 * queueMessage.attempts });
        })
        .finally(() => {
          running.delete(promise);
        });
      running.add(promise);
      if (running.size >= maxConcurrent) await Promise.race(running);
    }

    await Promise.all(running);
  },
};

// Separate D1 request budgets and failure domains. Maintenance must still
// run when a site is blocked or a search exhausts its platform's budget.
export async function scheduledScrape(event: { cron: string; scheduledTime?: number }, env: Env): Promise<void> {
  const stamp = new Date(event.scheduledTime ?? Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const id = `cron-${stamp}`;
  const { errors } = await env.SCRAPE_RUN.createBatch({ instances: [
    ...SCHEDULED_PLATFORMS.map(platform => ({
      id: `${id}-${platform}`,
      params: { reason: 'cron' as const, phase: 'search' as const, platforms: [platform] },
    })),
    { id: `${id}-maintenance`, params: { reason: 'cron', phase: 'maintenance' } },
  ] });
  // Replayed cron events reuse the same IDs. Report every other failure
  // so a missing platform (especially maintenance) is visible to the trigger.
  const failures = errors.filter(error => error.code !== 10405);
  if (failures.length) throw new Error('Workflow creation failed: ' +
    failures.map(error => `${error.id ?? error.index} (${error.code})`).join(', '));
}