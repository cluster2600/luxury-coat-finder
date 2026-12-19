/// <reference types="@cloudflare/workers-types" />
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import type { Env, ScrapeJobRow } from '../types';
import { processScrapeQueue } from '../services/scraper';
import { classifySuit } from '../utils/parse';
import { runMaintenance, type MaintenanceSummary } from '../services/maintenance';

export interface ScrapeRunParams {
  reason: 'cron' | 'manual';
  phase?: 'search' | 'maintenance';
  platforms?: string[];
  queries?: string[];
  vintedCategoryPages?: number;
}

import { SCHEDULED_PLATFORMS, scheduledSearches, suitTemplate, VINTED_CATEGORY_INCREMENTAL_PAGES, VINTED_COATS_CATEGORY_TEMPLATE } from '../services/schedule';
export * from '../services/schedule';

export interface SearchStepResult {
  platform: string;
  query: string;
  jobId: string;
  status: string;
  found: number;
  added: number;
  updated: number;
  error: string | null;
}

/** Runs one search synchronously (same code path as a queued search job). */
export async function runSearchJob(
  env: Env,
  platform: string,
  query: string,
  reason: string,
  opts: { label?: string; urlTemplate?: string; startPage?: number } = {},
): Promise<SearchStepResult> {
  const jobId = `${reason}_${platform}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
  // One Vinted page holds ~96 coats, and Vinted only tolerates a visit every few minutes.
  const maxPages = platform === 'vinted' || reason === 'cron' ? 1 : 2;
  const params = {
    maxPages,
    useBrowser: true,
    priority: 3,
    ...(opts.urlTemplate ? { urlTemplate: opts.urlTemplate } : {}),
    ...(opts.startPage ? { startPage: opts.startPage } : {}),
  };
  const label = opts.label ?? query;
  await env.DB.prepare(`
    INSERT INTO scrape_jobs (id, platform_id, job_type, status, search_query, search_params, started_at)
    VALUES (?, ?, 'search', 'pending', ?, ?, ?)
  `).bind(jobId, platform, label, JSON.stringify(params), new Date().toISOString()).run();

  await processScrapeQueue({ kind: 'search', jobId, platformId: platform, searchQuery: query, searchParams: params, maxPages, useBrowser: true, priority: 3 }, env);

  const job = await env.DB.prepare('SELECT * FROM scrape_jobs WHERE id = ?').bind(jobId).first<ScrapeJobRow>();
  return {
    platform,
    query: label,
    jobId,
    status: job?.status ?? 'unknown',
    found: job?.products_found ?? 0,
    added: job?.products_new ?? 0,
    updated: job?.products_updated ?? 0,
    error: job?.error_message ? job.error_message.slice(0, 300) : null,
  };
}

/** One page of the Vinted men's Coats category (no keyword — the whole section). */
export async function runVintedCoatsCategoryPage(env: Env, page: number, reason: string): Promise<SearchStepResult> {
  return runSearchJob(env, 'vinted', '', reason, {
    label: `coats category p${page}`,
    urlTemplate: VINTED_COATS_CATEGORY_TEMPLATE,
    startPage: page,
  });
}

/**
 * One scraping run: every platform × query as its own durable step (platforms
 * in parallel, queries in order), then maintenance. Each step is retried on
 * infrastructure errors and shows in the dashboard with its result. Page reads,
 * photo checks and photo storage fan out through the queue from there.
 */
export class ScrapeRunWorkflow extends WorkflowEntrypoint<Env, ScrapeRunParams> {
  async run(event: WorkflowEvent<ScrapeRunParams>, step: WorkflowStep) {
    const reason = event.payload.reason ?? 'manual';

    const maintain = () => step.do(
      'maintenance',
      { retries: { limit: 2, delay: '1 minute' }, timeout: '10 minutes' },
      () => runMaintenance(this.env),
    );
    if (event.payload.phase === 'maintenance') {
      // Let the twelve searches and three category pages finish their
      // three-minute Vinted intervals before scheduling detail requests.
      if (reason === 'cron') await step.sleep('reserve search slots', '1 hour');
      return { maintenance: await maintain() };
    }

    const platforms = await step.do('list active platforms', async () => {
      const wanted = event.payload.platforms?.length ? event.payload.platforms : SCHEDULED_PLATFORMS;
      const rows = await this.env.DB.prepare(
        `SELECT id FROM platforms WHERE is_active = 1 AND id IN (${wanted.map(() => '?').join(',')})`,
      ).bind(...wanted).all<{ id: string }>();
      return rows.results.map(row => row.id);
    });

    // Leave room for all 15 paced visits before scheduled maintenance.
    // Busy slots may spend up to 12 extra minutes across the Vinted run.
    let vintedRetryMinutes = reason === 'cron' ? 12 : Infinity;
    const searches = await Promise.all(platforms.map(async platform => {
      const results: SearchStepResult[] = [];
      const planned = event.payload.queries?.length
        ? event.payload.queries.map(query => ({ query, suit: classifySuit(query) === true }))
        : scheduledSearches(platform, event.timestamp.getTime());
      for (const [index, { query, suit }] of planned.entries()) {
        const name = `${index} ${suit ? 'suit' : 'search'} ${platform}: ${query}`;
        const options = suit ? { label: `suit: ${query}`, urlTemplate: suitTemplate(platform, query) } : {};
        if (index && platform === 'vinted') await step.sleep(`pace ${name}`, '3 minutes');
        const run = (suffix = '') => step.do(name + suffix,
          { retries: { limit: 2, delay: '2 minutes', backoff: 'exponential' }, timeout: '10 minutes' },
          () => runSearchJob(this.env, platform, query, reason, options));
        let result = await run();
        for (let attempt = 1; attempt <= 2 && result.error?.includes('is busy; retry'); attempt++) {
          const minutes = Math.min(10, Number(/retry in (\d+) min/.exec(result.error)?.[1]) || 3);
          if (platform === 'vinted') {
            if (minutes > vintedRetryMinutes) break;
            vintedRetryMinutes -= minutes;
          }
          await step.sleep(`defer ${name} ${attempt}`, `${minutes} minutes`);
          result = await run(` retry ${attempt}`);
        }
        results.push(result);
        // A detail read taking one slot must not cancel later paced searches.
        if (result.error?.includes('paused after a block') ||
            (platform !== 'vinted' && result.error?.includes('is busy; retry'))) break;
      }
      return results;
    }));

    // Vinted Coats category: scheduled runs refresh the newest pages;
    // a manual run with vintedCategoryPages walks the whole section
    // (bulk backfill), one durable step per page, stopping at the first
    // empty page or when the platform pauses after a block. Cards are
    // upserted idempotently, so a resumed crawl never duplicates rows.
    const bulkPages = Math.min(Math.max(event.payload.vintedCategoryPages ?? 0, 0), 500);
    const targetCategoryPages = platforms.includes('vinted') && !searches.flat().some(r => r.platform === 'vinted' && r.error?.includes('paused after a block'))
      ? Math.max(bulkPages, reason === 'cron' ? VINTED_CATEGORY_INCREMENTAL_PAGES : 0)
      : 0;
    const categoryFailures: SearchStepResult[] = [];
    let categoryPages = 0;
    let categoryFound = 0;
    let categoryAdded = 0;
    for (let page = 1; page <= targetCategoryPages; page++) {
      await step.sleep(`pace category p${page}`, '3 minutes');
      let result = await step.do(
        `vinted coats category p${page}`,
        { retries: { limit: 2, delay: '2 minutes', backoff: 'exponential' }, timeout: '10 minutes' },
        () => runVintedCoatsCategoryPage(this.env, page, reason),
      );
      // Governor-busy is backpressure, not an empty page: the 90 s slot wait
      // is shorter than Vinted's 180 s spacing, so a busy result (found 0)
      // would otherwise end the crawl here. Wait out the reported retry
      // interval, then resubmit the same page (each attempt its own durable
      // step) a few times before treating it as empty.
      for (let attempt = 1; attempt <= 3 && result.error && /is busy; retry/.test(result.error); attempt++) {
        const waitMinutes = Math.min(Math.max(Number(/retry in (\d+) min/.exec(result.error)?.[1] ?? 2), 1), 10);
        if (waitMinutes > vintedRetryMinutes) break;
        vintedRetryMinutes -= waitMinutes;
        await step.sleep(`vinted busy wait p${page} ${attempt}`, `${waitMinutes} minutes`);
        result = await step.do(
          `vinted coats category p${page} retry ${attempt}`,
          { retries: { limit: 2, delay: '2 minutes', backoff: 'exponential' }, timeout: '10 minutes' },
          () => runVintedCoatsCategoryPage(this.env, page, reason),
        );
      }
      if (result.error || result.status === 'failed') categoryFailures.push(result);
      categoryPages++;
      categoryFound += result.found;
      categoryAdded += result.added;
      if (result.error && /paused after a block/.test(result.error)) break;
      if (result.found === 0) break;
    }

    const maintenance: MaintenanceSummary | null = event.payload.phase === 'search' ? null : await maintain();

    const flat = searches.flat();
    return {
      searches: flat.length,
      found: flat.reduce((sum, r) => sum + r.found, 0),
      added: flat.reduce((sum, r) => sum + r.added, 0),
      categoryPages,
      categoryFound,
      categoryAdded,
      failed: flat.filter(r => r.status === 'failed' || r.error).concat(categoryFailures)
        .map(r => `${r.platform}/${r.query}: ${r.error ?? r.status}`),
      maintenance,
    };
  }
}
