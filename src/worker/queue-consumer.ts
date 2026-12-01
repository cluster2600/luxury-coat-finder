import type { Env, ScrapeQueueMessage } from './types';
import { processScrapeQueue } from './services/scraper';

interface QueueMessage<T> {
  body: T;
  ack(): void;
  retry(): void;
}

export default {
  async queue(batch: { messages: QueueMessage<ScrapeQueueMessage>[] }, env: Env): Promise<void> {
    console.log(`Processing ${batch.messages.length} scrape jobs`);

    const maxConcurrent = Math.max(1, Math.min(parseInt(env.MAX_CONCURRENT_SCRAPERS || '5'), 3));
    const queue = [...batch.messages];
    const running: Promise<void>[] = [];

    for (const queueMessage of queue) {
      const message = queueMessage.body;
      const promise = processScrapeQueue(message, env)
        .then(() => {
          queueMessage.ack();
          console.log(`Completed scrape job ${message.jobId}`);
        })
        .catch(error => {
          console.error(`Failed scrape job ${message.jobId}:`, error);
          // The scraper records its own failure in D1; acknowledge it so a bad
          // listing cannot create an endless retry loop.
          queueMessage.ack();
        })
        .finally(() => {
          const index = running.indexOf(promise);
          if (index > -1) running.splice(index, 1);
        });
      
      running.push(promise);
      
      // Wait if we've reached max concurrency
      if (running.length >= maxConcurrent) {
        await Promise.race(running);
      }
    }
    
    // Wait for all remaining jobs
    await Promise.all(running);
    
    console.log('All scrape jobs processed');
  },
};

// Cron trigger for scheduled scraping
export async function scheduledScrape(event: { cron: string }, env: Env): Promise<void> {
  console.log(`Running scheduled scrape: ${event.cron}`);
  
  try {
    // Get active platforms with their default search queries
    const platforms = await env.DB.prepare(`
      SELECT id, name, search_url_template FROM platforms
      WHERE is_active = 1 AND id IN ('vestiaire', 'grailed', 'vinted')
    `).all<{ id: string; name: string; search_url_template: string }>();
    
    // Default search queries for luxury coats
    const searchQueries = [
      'cashmere coat size 52',
      'alpaca coat size 52',
      'camel hair coat size 52',
      'vicuna coat size 52',
      'luxury coat size 52 long',
    ];
    
    for (const platform of platforms.results) {
      for (const query of searchQueries) {
        const jobId = `scheduled_${platform.id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
        const now = new Date().toISOString();
        
        // Check if we already have a recent job for this platform/query
        const recent = await env.DB.prepare(`
          SELECT id FROM scrape_jobs 
          WHERE platform_id = ? AND search_query = ? AND status IN ('pending', 'running')
          AND started_at > datetime('now', '-6 hours')
        `).bind(platform.id, query).first();
        
        if (recent) {
          console.log(`Skipping ${platform.id} - ${query}: recent job exists`);
          continue;
        }
        
        await env.DB.prepare(`
          INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
          VALUES (?, ?, 'search', 'pending', ?, ?, ?)
        `).bind(
          jobId,
          platform.id,
          query,
          JSON.stringify({ maxPages: 5, useBrowser: true, priority: 3 }),
          now
        ).run();
        
        await env.SCRAPE_QUEUE.send({
          jobId,
          platformId: platform.id,
          searchQuery: query,
          searchParams: { maxPages: 5, useBrowser: true },
          maxPages: 5,
          useBrowser: true,
          priority: 3,
        });
        
        console.log(`Queued scheduled scrape: ${platform.id} - ${query}`);
      }
    }
  } catch (error) {
    console.error('Scheduled scrape error:', error);
  }
}