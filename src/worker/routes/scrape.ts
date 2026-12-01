import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, ScrapeJobData, ScrapeQueueMessage } from '../types';
import { productIdFromUrl } from '../services/scraper';

export const scrapeRoute = new Hono<{ Bindings: Env }>();

// Trigger a new scrape job
const scrapeSchema = z.object({
  platformId: z.string(),
  query: z.string().min(1),
  maxPages: z.number().min(1).max(50).default(10),
  useBrowser: z.boolean().default(false),
  priority: z.number().min(1).max(10).default(5),
});

scrapeRoute.post('/', zValidator('json', scrapeSchema), async (c) => {
  const { platformId, query, maxPages, useBrowser, priority } = c.req.valid('json');
  
  try {
    // Verify platform exists and is active
    const platform = await c.env.DB.prepare(`
      SELECT * FROM platforms WHERE id = ? AND is_active = 1
    `).bind(platformId).first();
    
    if (!platform) {
      return c.json({
        data: null,
        error: 'Platform not found or inactive',
      }, 404);
    }

    // Create scrape job
    const jobId = `scrape_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    
    await c.env.DB.prepare(`
      INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
      VALUES (?, ?, 'search', 'pending', ?, ?, ?)
    `).bind(
      jobId,
      platformId,
      query,
      JSON.stringify({ maxPages, useBrowser, priority }),
      now
    ).run();

    // Queue the scrape job
    const message: ScrapeQueueMessage = {
      jobId,
      platformId,
      searchQuery: query,
      searchParams: { maxPages, useBrowser },
      maxPages,
      useBrowser,
      priority,
    };

    await c.env.SCRAPE_QUEUE.send(message);

    // Get the created job
    const job = await c.env.DB.prepare(`
      SELECT * FROM scrape_jobs WHERE id = ?
    `).bind(jobId).first<ScrapeJobData>();

    return c.json({
      data: job,
      error: null,
    }, 202);
  } catch (error) {
    console.error('Trigger scrape error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to trigger scrape',
    }, 500);
  }
});

// Get scrape job status
scrapeRoute.get('/jobs/:id', async (c) => {
  const id = c.req.param('id');
  
  try {
    const job = await c.env.DB.prepare(`
      SELECT * FROM scrape_jobs WHERE id = ?
    `).bind(id).first<ScrapeJobData>();
    
    if (!job) {
      return c.json({
        data: null,
        error: 'Scrape job not found',
      }, 404);
    }

    return c.json({
      data: job,
      error: null,
    });
  } catch (error) {
    console.error('Get scrape job error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch scrape job',
    }, 500);
  }
});

// List scrape jobs
scrapeRoute.get('/jobs', async (c) => {
  const platformId = c.req.query('platformId');
  const status = c.req.query('status');
  const limit = parseInt(c.req.query('limit') || '50');
  const offset = parseInt(c.req.query('offset') || '0');
  
  try {
    let query = 'SELECT * FROM scrape_jobs WHERE 1=1';
    const params: unknown[] = [];
    
    if (platformId) {
      query += ' AND platform_id = ?';
      params.push(platformId);
    }
    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }
    
    query += ' ORDER BY started_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    
    const jobs = await c.env.DB.prepare(query).bind(...params).all<ScrapeJobData>();

    return c.json({
      data: jobs.results,
      error: null,
    });
  } catch (error) {
    console.error('List scrape jobs error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to list scrape jobs',
    }, 500);
  }
});

// Cancel a scrape job
scrapeRoute.post('/jobs/:id/cancel', async (c) => {
  const id = c.req.param('id');
  
  try {
    const job = await c.env.DB.prepare(`
      SELECT * FROM scrape_jobs WHERE id = ? AND status IN ('pending', 'running')
    `).bind(id).first<ScrapeJobData>();
    
    if (!job) {
      return c.json({
        data: null,
        error: 'Job not found or cannot be cancelled',
      }, 404);
    }

    await c.env.DB.prepare(`
      UPDATE scrape_jobs 
      SET status = 'failed', error_message = 'Cancelled by user', completed_at = ?
      WHERE id = ?
    `).bind(new Date().toISOString(), id).run();

    return c.json({
      data: { success: true },
      error: null,
    });
  } catch (error) {
    console.error('Cancel scrape job error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to cancel scrape job',
    }, 500);
  }
});

// Retry a failed scrape job
scrapeRoute.post('/jobs/:id/retry', async (c) => {
  const id = c.req.param('id');
  
  try {
    const job = await c.env.DB.prepare(`
      SELECT * FROM scrape_jobs WHERE id = ? AND status = 'failed'
    `).bind(id).first<ScrapeJobData>();
    
    if (!job) {
      return c.json({
        data: null,
        error: 'Job not found or not in failed state',
      }, 404);
    }

    // Create new job with same params
    const newJobId = `scrape_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const searchParams = job.search_params ? JSON.parse(job.search_params) : {};
    
    await c.env.DB.prepare(`
      INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
      VALUES (?, ?, 'search', 'pending', ?, ?, ?)
    `).bind(
      newJobId,
      job.platform_id,
      job.search_query,
      JSON.stringify(searchParams),
      now
    ).run();

    // Queue the new job
    const message: ScrapeQueueMessage = {
      jobId: newJobId,
      platformId: job.platform_id,
      searchQuery: job.search_query!,
      searchParams,
      maxPages: searchParams.maxPages || 10,
      useBrowser: searchParams.useBrowser || false,
      priority: 5,
    };

    await c.env.SCRAPE_QUEUE.send(message);

    const newJob = await c.env.DB.prepare(`
      SELECT * FROM scrape_jobs WHERE id = ?
    `).bind(newJobId).first<ScrapeJobData>();

    return c.json({
      data: newJob,
      error: null,
    }, 202);
  } catch (error) {
    console.error('Retry scrape job error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to retry scrape job',
    }, 500);
  }
});

// Manual product detail scrape
scrapeRoute.post('/detail', zValidator('json', z.object({
  platformId: z.string(),
  productUrl: z.string().url(),
})), async (c) => {
  const { platformId, productUrl } = c.req.valid('json');
  
  try {
    const platform = await c.env.DB.prepare(`
      SELECT * FROM platforms WHERE id = ? AND is_active = 1
    `).bind(platformId).first();
    
    if (!platform) {
      return c.json({
        data: null,
        error: 'Platform not found or inactive',
      }, 404);
    }

    const productId = productIdFromUrl(platformId, productUrl);

    // Queue a detail scrape (also refreshes an existing listing).
    const jobId = `detail_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    
    await c.env.DB.prepare(`
      INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
      VALUES (?, ?, 'detail', 'pending', ?, ?, ?)
    `).bind(
      jobId,
      platformId,
      productUrl,
      JSON.stringify({ productUrl }),
      now
    ).run();

    const message: ScrapeQueueMessage = {
      jobId,
      platformId,
      searchQuery: productUrl,
      searchParams: { productUrl },
      useBrowser: true,
      priority: 8,
    };

    await c.env.SCRAPE_QUEUE.send(message);

    return c.json({
      data: { jobId, productId },
      error: null,
    }, 202);
  } catch (error) {
    console.error('Detail scrape error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to trigger detail scrape',
    }, 500);
  }
});