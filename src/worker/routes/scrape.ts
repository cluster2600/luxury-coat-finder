import { applyLabelCheck } from '../services/labels';
import { evaluateAfterLabelCheck } from '../services/alerts';
import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, ScrapeJobRow, ScrapeQueueMessage } from '../types';
import { productIdFromUrl } from '../services/scraper';
import { runMaintenance } from '../services/maintenance';
import { requireOwner } from '../utils/auth';
import { cutFromVisual, visualCheck } from '../services/visual-check';
import { fashionModelCheck, zeroShotCheck } from '../services/zero-shot';
import { platformStatus, unblockPlatform } from '../utils/governor-client';

export const scrapeRoute = new Hono<{ Bindings: Env }>();

// Every scrape call costs Browser Rendering and Workers AI time: owner only.
scrapeRoute.use('*', requireOwner);

async function createJob(
  env: Env,
  platformId: string,
  jobType: 'search' | 'detail',
  query: string,
  params: Record<string, unknown>,
): Promise<string> {
  const prefix = jobType === 'detail' ? 'detail' : 'scrape';
  const jobId = `${prefix}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  await env.DB.prepare(`
    INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
    VALUES (?, ?, ?, 'pending', ?, ?, ?)
  `).bind(jobId, platformId, jobType, query, JSON.stringify(params), new Date().toISOString()).run();
  return jobId;
}

async function activePlatform(env: Env, platformId: string) {
  return env.DB.prepare('SELECT id FROM platforms WHERE id = ? AND is_active = 1').bind(platformId).first();
}

const scrapeSchema = z.object({
  platformId: z.string(),
  query: z.string().min(1).max(200),
  // The scraper reads at most 2 result pages per job.
  maxPages: z.number().int().min(1).max(2).default(2),
});

scrapeRoute.post('/', zValidator('json', scrapeSchema), async (c) => {
  const { platformId, query, maxPages } = c.req.valid('json');
  if (!(await activePlatform(c.env, platformId))) {
    return c.json({ data: null, error: 'Platform not found or inactive' }, 404);
  }

  const params = { maxPages, useBrowser: true, priority: 5 };
  const jobId = await createJob(c.env, platformId, 'search', query, params);
  const message: ScrapeQueueMessage = { kind: 'search', jobId, platformId, searchQuery: query, searchParams: params, maxPages, useBrowser: true, priority: 5 };
  await c.env.SCRAPE_QUEUE.send(message);

  const job = await c.env.DB.prepare('SELECT * FROM scrape_jobs WHERE id = ?').bind(jobId).first<ScrapeJobRow>();
  return c.json({ data: job, error: null }, 202);
});

scrapeRoute.get('/jobs/:id', async (c) => {
  const job = await c.env.DB.prepare('SELECT * FROM scrape_jobs WHERE id = ?').bind(c.req.param('id')).first<ScrapeJobRow>();
  if (!job) return c.json({ data: null, error: 'Scrape job not found' }, 404);
  return c.json({ data: job, error: null });
});

scrapeRoute.get('/jobs', async (c) => {
  const platformId = c.req.query('platformId');
  const status = c.req.query('status');
  const limit = Math.min(Math.max(parseInt(c.req.query('limit') || '50', 10) || 50, 1), 500);
  const offset = Math.max(parseInt(c.req.query('offset') || '0', 10) || 0, 0);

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

  const jobs = await c.env.DB.prepare(query).bind(...params).all<ScrapeJobRow>();
  return c.json({ data: jobs.results, error: null });
});

// Only pending jobs can be cancelled; the consumer skips anything not pending.
scrapeRoute.post('/jobs/:id/cancel', async (c) => {
  const result = await c.env.DB.prepare(`
    UPDATE scrape_jobs SET status = 'cancelled', error_message = 'Cancelled by owner', completed_at = ?
    WHERE id = ? AND status = 'pending'
  `).bind(new Date().toISOString(), c.req.param('id')).run();
  if (!result.meta.changes) return c.json({ data: null, error: 'Job not found or no longer pending' }, 404);
  return c.json({ data: { success: true }, error: null });
});

scrapeRoute.post('/jobs/:id/retry', async (c) => {
  const job = await c.env.DB.prepare(`SELECT * FROM scrape_jobs WHERE id = ? AND status IN ('failed', 'cancelled')`)
    .bind(c.req.param('id'))
    .first<ScrapeJobRow>();
  if (!job) return c.json({ data: null, error: 'Job not found or not in failed state' }, 404);

  const searchParams = job.search_params ? JSON.parse(job.search_params) as Record<string, unknown> : {};
  const jobType = job.job_type === 'detail' ? 'detail' : 'search';
  const newJobId = await createJob(c.env, job.platform_id, jobType, job.search_query || '', searchParams);
  const maxPages = Math.min(Number(searchParams.maxPages) || 2, 2);
  await c.env.SCRAPE_QUEUE.send({
    kind: jobType,
    jobId: newJobId,
    platformId: job.platform_id,
    searchQuery: job.search_query || '',
    searchParams,
    maxPages,
    useBrowser: true,
    priority: 5,
  });

  const newJob = await c.env.DB.prepare('SELECT * FROM scrape_jobs WHERE id = ?').bind(newJobId).first<ScrapeJobRow>();
  return c.json({ data: newJob, error: null }, 202);
});

// Read one listing by URL (also refreshes a known listing).
scrapeRoute.post('/detail', zValidator('json', z.object({
  platformId: z.string(),
  productUrl: z.string().url(),
})), async (c) => {
  const { platformId, productUrl } = c.req.valid('json');
  const platform = await c.env.DB.prepare('SELECT base_url FROM platforms WHERE id = ? AND is_active = 1')
    .bind(platformId)
    .first<{ base_url: string }>();
  if (!platform) return c.json({ data: null, error: 'Platform not found or inactive' }, 404);

  const host = new URL(platform.base_url).hostname.replace(/^www\./, '');
  if (!new URL(productUrl).hostname.endsWith(host)) {
    return c.json({ data: null, error: `URL is not on ${host}` }, 400);
  }

  const productId = productIdFromUrl(platformId, productUrl);
  const jobId = await createJob(c.env, platformId, 'detail', productUrl, { productUrl });
  await c.env.SCRAPE_QUEUE.send({
    kind: 'detail',
    jobId,
    platformId,
    searchQuery: productUrl,
    searchParams: { productUrl },
    useBrowser: true,
    priority: 8,
  });
  return c.json({ data: { jobId, productId }, error: null }, 202);
});

// Start a scraping run now (same Workflow the cron starts).
scrapeRoute.post('/run', zValidator('json', z.object({
  platforms: z.array(z.string()).max(10).optional(),
  queries: z.array(z.string().min(1).max(100)).max(20).optional(),
  // Bulk-backfill the whole Vinted men's Coats category (pages until empty, max 500).
  vintedCategoryPages: z.number().int().min(0).max(500).optional(),
}).optional()), async (c) => {
  const body = c.req.valid('json') ?? {};
  const instance = await c.env.SCRAPE_RUN.create({ params: { reason: 'manual', ...body } });
  return c.json({ data: { id: instance.id, status: await instance.status() }, error: null }, 202);
});

// Status of a scraping run (step results arrive in `output` when complete).
scrapeRoute.get('/runs/:id', async (c) => {
  try {
    const instance = await c.env.SCRAPE_RUN.get(c.req.param('id'));
    return c.json({ data: { id: instance.id, ...(await instance.status()) }, error: null });
  } catch {
    return c.json({ data: null, error: 'Run not found' }, 404);
  }
});

// Lift a platform's pause after a block (e.g. after checking the site by hand).
scrapeRoute.post('/platforms/:id/unblock', async (c) => {
  const platformId = c.req.param('id');
  if (!(await activePlatform(c.env, platformId))) return c.json({ data: null, error: 'Platform not found or inactive' }, 404);
  await unblockPlatform(c.env, platformId);
  return c.json({ data: await platformStatus(c.env, platformId), error: null });
});

// Reads one listing's labels now and applies the corrections (normally queued by maintenance).
scrapeRoute.post('/label-check/:id', async (c) => {
  const id = c.req.param('id');
  const started = Date.now();
  const corrections = await applyLabelCheck(c.env, id);
  if (corrections.length > 0) await evaluateAfterLabelCheck(c.env, id);
  const row = await c.env.DB.prepare('SELECT label_facts FROM products WHERE id = ?').bind(id).first<{ label_facts: string | null }>();
  return c.json({ data: { id, facts: row?.label_facts ? JSON.parse(row.label_facts) : null, corrections, ms: Date.now() - started }, error: null });
});

// Experiment B: the same question answered by Marqo FashionSigLIP in a Container (nothing is saved).
scrapeRoute.post('/fashion-check/:id', async (c) => {
  const row = await c.env.DB.prepare('SELECT id, title, length_cm, stored_photos, image_urls, thumbnail_url FROM products WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ id: string; title: string; length_cm: number | null; stored_photos: string | null; image_urls: string | null; thumbnail_url: string | null }>();
  if (!row) return c.json({ data: null, error: 'Product not found' }, 404);
  const started = Date.now();
  try {
    const result = await fashionModelCheck(c.env, row);
    return c.json({ data: { id: row.id, title: row.title, measuredLengthCm: row.length_cm, result, ms: Date.now() - started }, error: null });
  } catch (error) {
    return c.json({ data: null, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});

// Experiment: zero-shot length/garment class from the photo with multimodal embeddings (nothing is saved).
scrapeRoute.post('/zero-shot/:id', async (c) => {
  const row = await c.env.DB.prepare('SELECT id, title, length_cm, stored_photos, image_urls, thumbnail_url FROM products WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ id: string; title: string; length_cm: number | null; stored_photos: string | null; image_urls: string | null; thumbnail_url: string | null }>();
  if (!row) return c.json({ data: null, error: 'Product not found' }, 404);
  const started = Date.now();
  try {
    const result = await zeroShotCheck(c.env, row);
    return c.json({ data: { id: row.id, title: row.title, measuredLengthCm: row.length_cm, result, ms: Date.now() - started }, error: null });
  } catch (error) {
    return c.json({ data: null, error: error instanceof Error ? error.message : String(error) }, 500);
  }
});

// Dry-run the photo check on one listing (nothing is saved).
scrapeRoute.post('/visual-check/:id', async (c) => {
  const row = await c.env.DB.prepare('SELECT id, title, image_urls, thumbnail_url, length_cm, cut FROM products WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ id: string; title: string; image_urls: string | null; thumbnail_url: string | null; length_cm: number | null; cut: string | null }>();
  if (!row) return c.json({ data: null, error: 'Product not found' }, 404);
  let images: string[] = [];
  try {
    images = JSON.parse(row.image_urls || '[]');
  } catch {
    images = [];
  }
  if (images.length === 0 && row.thumbnail_url) images = [row.thumbnail_url];
  const started = Date.now();
  const facts = await visualCheck(c.env, images, row.title);
  return c.json({
    data: { id: row.id, title: row.title, measuredLengthCm: row.length_cm, storedCut: row.cut, images: images.slice(0, 2), facts, cut: cutFromVisual(facts), ms: Date.now() - started },
    error: null,
  });
});

// Run housekeeping now (also runs with every cron).
scrapeRoute.post('/maintenance', async (c) => {
  const requested = Number.parseInt(c.req.query('backfill') ?? '', 10);
  const summary = await runMaintenance(c.env, {
    backfillLimit: Number.isNaN(requested) ? 20 : Math.min(Math.max(requested, 0), 300),
  });
  return c.json({ data: summary, error: null });
});
