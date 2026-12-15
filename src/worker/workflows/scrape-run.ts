/// <reference types="@cloudflare/workers-types" />
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers';
import type { Env, ScrapeJobRow } from '../types';
import { processScrapeQueue } from '../services/scraper';
import { runMaintenance, type MaintenanceSummary } from '../services/maintenance';

export interface ScrapeRunParams {
  reason: 'cron' | 'manual';
  platforms?: string[];
  queries?: string[];
  /** Vinted men's Coats category (2051): walk this many pages (bulk backfill). */
  vintedCategoryPages?: number;
}

/** Vinted men's Coats section (Men > Clothing > Outerwear > Coats). */
export const VINTED_COATS_CATEGORY_TEMPLATE = 'https://www.vinted.com/catalog/2051-coats?search_text={query}';
/** Category pages walked by every scheduled run (newest listings refresh). */
export const VINTED_CATEGORY_INCREMENTAL_PAGES = 3;

/** Platforms whose search pages the scheduled run covers (working card selectors). */
export const SCHEDULED_PLATFORMS = ['vestiaire', 'grailed', 'vinted', 'ricardo', 'tutti'];

/** Swiss marketplaces are searched in German and French, the languages sellers write in. */
export const PLATFORM_QUERIES: Record<string, string[]> = {
  ricardo: ['kaschmir mantel herren', 'kamelhaar mantel', 'alpaka mantel herren', 'manteau cachemire homme', 'vikunja mantel', 'manteau vigogne', 'vicuna mantel'],
  tutti: ['kaschmir mantel herren', 'kamelhaar mantel', 'alpaka mantel', 'manteau cachemire homme', 'vikunja mantel', 'manteau vigogne', 'vicuna mantel'],
};

/**
 * Vicuña is rare: besides the material searches, the houses that cut vicuña
 * coats are searched by name on every platform without a per-platform list.
 */
export const VICUNA_QUERIES = ['vicuna', 'vicuna overcoat', 'loro piana vicuna', 'kiton vicuna', 'zegna vicuna', 'brioni vicuna', 'cesare attolini vicuna'];

/**
 * Hidden vicuña: sellers who don't know what they have list it as a plain
 * wool or vintage coat. These searches bring such coats in so their labels
 * get read; the label check then flags the vicuña.
 */
/**
 * More listings: sellers often name the house and the cut, not the fibre.
 * The coat section and the parsers then sort out size, length and material.
 */
export const HOUSE_QUERIES = ['loro piana coat', 'kiton coat', 'brioni coat', 'zegna coat', 'brunello cucinelli coat', 'cesare attolini coat', 'isaia coat', 'belvest coat', 'canali coat', 'agnona coat', 'chesterfield coat', 'camel overcoat', 'ulster coat'];

export const HIDDEN_VICUNA_QUERIES = ['vintage wool overcoat', 'bespoke overcoat', 'tailor made overcoat', 'vintage camel overcoat', 'vintage brown overcoat'];

/**
 * Mohair was invisible before: no material column, no queries. Vintage Italian
 * sellers name the cloth (often a Moessmer mill label: "35% Mohair 65% pura
 * lana"), not the fibre searches above.
 */
export const MOHAIR_QUERIES = ['mohair coat', 'mohair overcoat', 'long mohair coat'];

/**
 * Exact-first hunt after a sold "Giorgio Armani vintage mohair, Made in Italy"
 * coat with a "G. Armani exclusive for MILANO VICE" label: Armani + mohair
 * first, then the house and the mill by name, then same-style substitutes.
 */
export const ARMANI_QUERIES = [
  'giorgio armani mohair coat',
  'armani mohair coat',
  'armani vintage coat',
  'giorgio armani coat',
  'moessmer mohair coat',
  'milano vice armani coat',
  // Sub-lines × fibres × cuts that produced the 2026-12-14 hunt's finds
  // (docs/armani-hunt-2026-12-14.md): sellers name the line and cut, proxies
  // like "emporio armani coat" surface stock the house-name queries miss.
  'emporio armani coat',
  'emporio armani overcoat',
  'emporio armani long coat',
  'emporio armani trench coat',
  'armani collezioni coat',
  'armani collezioni overcoat',
  'armani cashmere coat',
  'armani cashmere overcoat',
  'armani camel coat',
  'armani alpaca coat',
  'armani wool coat',
  'armani overcoat',
  'armani long coat',
  'armani trench coat',
  'armani chesterfield coat',
  'giorgio armani long coat',
  'giorgio armani overcoat',
  'giorgio armani trench coat',
  'giorgio armani cashmere coat',
  'giorgio armani vintage 90s coat',
  'borgonuovo 21 coat',
  'borgonuovo armani',
  'mani coat',
];

/**
 * Ralph Lauren men's (docs/ralph-lauren-mens-identification.md §7.4, §8):
 * sub-line × fibre × cut phrases that surface the coats that realise money.
 * "polo coat" is always qualified — bare, it pulls polo shirts, women's
 * coats and any camel coat. Bare "vicuna" is never queried (it is a Lauren
 * colourway name in resale, not the fibre).
 */
export const RALPH_LAUREN_QUERIES = [
  'ralph lauren purple label coat',
  'ralph lauren purple label cashmere coat',
  'ralph lauren purple label overcoat',
  'purple label cashmere coat',
  'purple label coat men',
  'corneliani polo coat',
  'corneliani ralph lauren coat',
  'ralph lauren cashmere coat',
  'ralph lauren cashmere overcoat',
  'ralph lauren camel coat',
  'ralph lauren camel hair coat',
  'ralph lauren wool overcoat',
  'ralph lauren overcoat',
  'ralph lauren long coat',
  'ralph lauren trench coat',
  'ralph lauren chesterfield coat',
  'ralph lauren balmacaan coat',
  'ralph lauren duffle coat',
  'black label ralph lauren coat',
  'ralph lauren black label overcoat',
  'polo by ralph lauren coat',
  'polo by ralph lauren cashmere coat',
  'polo by ralph lauren overcoat',
  'polo ralph lauren coat',
  'polo ralph lauren overcoat',
  'polo coat ralph lauren men',
  'vintage polo ralph lauren coat',
  'polo ralph lauren made in usa coat',
  'ralph lauren made in italy coat',
  'rrl coat',
  'double rl coat',
  'ralph lauren peacoat',
];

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
  ...VICUNA_QUERIES,
  ...HIDDEN_VICUNA_QUERIES,
  ...HOUSE_QUERIES,
  ...MOHAIR_QUERIES,
  ...ARMANI_QUERIES,
  ...RALPH_LAUREN_QUERIES,
];

// Vinted sellers write in their own language; vicuña is searched in each,
// and so are the plain wool coats a hidden vicuña would be sold as.
PLATFORM_QUERIES.vinted = [...SCHEDULED_QUERIES, 'manteau vigogne', 'vikunja mantel', 'cappotto vigogna', 'manteau laine vintage homme', 'wollmantel vintage herren', 'cappotto lana vintage uomo', 'manteau sur mesure homme', 'cappotto mohair uomo', 'manteau mohair homme', 'cappotto armani vintage uomo',
  // Armani in each seller language (2026-12-14 hunt: 49 primaries, 334-listing
  // pool). 'giaccone' is Italian sellers' word for a long coat; NL/PL produced
  // primaries the EN/FR queries missed entirely.
  'manteau armani homme', 'manteau long armani', 'armani collezioni manteau',
  'armani mantel herren', 'armani wintermantel', 'armani collezioni mantel', 'armani mantel kaschmir',
  'cappotto lungo armani uomo', 'giaccone armani uomo',
  'abrigo armani hombre', 'armani collezioni abrigo',
  'armani jas heren', 'armani kasjmier jas heren',
  'armani overcoat men', 'emporio armani overcoat men',
  // The "G. Armani exclusive for MILANO VICE" mohair coat (vinted.fr, €103, XL,
  // sold Dec 2026): sellers title it with fibre + cut, never the label — these
  // exact phrases catch a relist, then the photo label read flags it.
  'armani mohair edizione limitata', 'cappotto armani mohair limitata', 'giorgio armani mohair edizione limitata',
  // Ralph Lauren in each seller language (identification guide §7.4: Vinted is
  // weak for Purple coats but surfaces mainline/vintage Polo at low prices).
  'manteau ralph lauren homme', 'ralph lauren manteau long', 'purple label manteau',
  'ralph lauren mantel herren', 'ralph lauren wintermantel',
  'cappotto ralph lauren uomo', 'cappotto lungo ralph lauren',
  'abrigo ralph lauren hombre',
  'ralph lauren jas heren',
  'ralph lauren overcoat men', 'purple label coat men'];
PLATFORM_QUERIES.ricardo.push('wollmantel herren vintage', 'massanfertigung mantel', 'manteau laine homme vintage');
// Vicuña cloth for a tailor (kept apart from coats).
PLATFORM_QUERIES.ricardo.push('loro piana mantel', 'kiton mantel', 'brioni mantel', 'zegna mantel', 'cucinelli mantel', 'herrenmantel kaschmir', 'manteau homme laine cachemire', 'mohair mantel herren');
PLATFORM_QUERIES.tutti.push('loro piana mantel', 'kiton mantel', 'brioni mantel', 'zegna mantel', 'cucinelli mantel', 'herrenmantel kaschmir', 'mohair mantel herren');
PLATFORM_QUERIES.ricardo.push('vikunja stoff', 'tissu vigogne', 'vicuna stoff');
PLATFORM_QUERIES.tutti.push('vikunja stoff', 'tissu vigogne', 'wollmantel herren vintage', 'manteau laine homme');
// Armani by name on the Swiss marketplaces (2026-12-14 hunt: ricardo has 76
// live "Armani Mantel" results but held 1 Armani row, because no Armani
// query ever ran there). "Herren" matters: it surfaces older in-size stock
// buried under page 1 of the plain brand query.
PLATFORM_QUERIES.ricardo.push('armani mantel', 'giorgio armani mantel', 'armani collezioni mantel', 'armani wollmantel', 'armani kaschmir mantel', 'armani herren mantel', 'armani trenchcoat herren', 'armani wintermantel', 'manteau armani', 'manteau armani cachemire', 'manteau long armani');
PLATFORM_QUERIES.tutti.push('armani mantel', 'giorgio armani mantel', 'armani jeans mantel', 'armani kaschmir mantel', 'armani herren mantel', 'manteau armani', 'manteau armani homme');
// Ralph Lauren by name on the Swiss marketplaces (the live DB already holds
// Purple Label cashmere coats on ricardo that no RL query ever ran for).
PLATFORM_QUERIES.ricardo.push('ralph lauren mantel', 'ralph lauren herrenmantel', 'purple label mantel', 'ralph lauren kaschmir mantel', 'ralph lauren trenchcoat herren', 'ralph lauren wintermantel', 'manteau ralph lauren', 'manteau ralph lauren cachemire', 'manteau long ralph lauren');
PLATFORM_QUERIES.tutti.push('ralph lauren mantel', 'ralph lauren herrenmantel', 'purple label mantel', 'ralph lauren kaschmir mantel', 'manteau ralph lauren', 'manteau ralph lauren homme');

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

/**
 * Suits: the American Gigolo addition (docs/american-gigolo-armani-suits.md).
 * No size in the query (platforms match "52" as text and drop other size
 * labels); the 52-Long filter comes from the parsed size + length suffix
 * after the detail page and label photos are read. Vestiaire and Vinted
 * search their suits sections; the other platforms' shop search is used.
 */
export const SUIT_QUERIES = [
  'giorgio armani suit',
  'emporio armani suit',
  'armani collezioni suit',
  'armani vintage suit',
  'borgonuovo 21 suit',
  'mani armani suit',
  'armani double breasted suit',
  'armani unstructured suit',
];

export const PLATFORM_SUIT_QUERIES: Record<string, string[]> = {
  ricardo: ['armani anzug', 'giorgio armani anzug', 'armani herrenanzug', 'costume armani', 'complet armani'],
  tutti: ['armani anzug', 'costume armani', 'complet armani', 'armani herrenanzug'],
  vinted: [...SUIT_QUERIES, 'armani anzug herren', 'completo armani uomo', 'costume armani homme', 'traje armani hombre'],
};

export const SUIT_TEMPLATES: Record<string, string> = {
  vestiaire: 'https://www.vestiairecollective.com/men-clothing/suits/?q={query}',
  vinted: 'https://www.vinted.com/catalog/1789-suit-sets?search_text={query}',
};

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
  const maxPages = platform === 'vinted' ? 1 : 2;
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
    const queries = event.payload.queries?.length ? event.payload.queries : SCHEDULED_QUERIES;

    const platforms = await step.do('list active platforms', async () => {
      const wanted = event.payload.platforms?.length ? event.payload.platforms : SCHEDULED_PLATFORMS;
      const rows = await this.env.DB.prepare(
        `SELECT id FROM platforms WHERE is_active = 1 AND id IN (${wanted.map(() => '?').join(',')})`,
      ).bind(...wanted).all<{ id: string }>();
      return rows.results.map(row => row.id);
    });

    const searches = await Promise.all(platforms.map(async platform => {
      const results: SearchStepResult[] = [];
      const platformQueries = event.payload.queries?.length ? queries : PLATFORM_QUERIES[platform] ?? queries;
      for (const query of platformQueries) {
        const result = await step.do(
          `search ${platform}: ${query}`,
          { retries: { limit: 2, delay: '2 minutes', backoff: 'exponential' }, timeout: '10 minutes' },
          () => runSearchJob(this.env, platform, query, reason),
        );
        results.push(result);
        // A paused platform (blocked) will refuse the remaining queries too: stop early.
        if (result.error && /paused after a block/.test(result.error)) break;
      }
      // Suits (skipped on custom-query runs): same step-per-query pattern,
      // in each platform's suits section where one exists.
      if (!event.payload.queries?.length) {
        const suitQueries = PLATFORM_SUIT_QUERIES[platform] ?? SUIT_QUERIES;
        const suitTemplate = SUIT_TEMPLATES[platform];
        for (const query of suitQueries) {
          const result = await step.do(
            `suit ${platform}: ${query}`,
            { retries: { limit: 2, delay: '2 minutes', backoff: 'exponential' }, timeout: '10 minutes' },
            () => runSearchJob(this.env, platform, query, reason, { label: `suit: ${query}`, ...(suitTemplate ? { urlTemplate: suitTemplate } : {}) }),
          );
          results.push(result);
          if (result.error && /paused after a block/.test(result.error)) break;
        }
      }
      return results;
    }));

    // Vinted Coats category: scheduled runs refresh the newest pages;
    // a manual run with vintedCategoryPages walks the whole section
    // (bulk backfill), one durable step per page, stopping at the first
    // empty page or when the platform pauses after a block. Cards are
    // upserted idempotently, so a resumed crawl never duplicates rows.
    const wanted = event.payload.platforms?.length ? event.payload.platforms : SCHEDULED_PLATFORMS;
    const bulkPages = Math.min(Math.max(event.payload.vintedCategoryPages ?? 0, 0), 500);
    const targetCategoryPages = wanted.includes('vinted')
      ? Math.max(bulkPages, reason === 'cron' ? VINTED_CATEGORY_INCREMENTAL_PAGES : 0)
      : 0;
    let categoryPages = 0;
    let categoryFound = 0;
    let categoryAdded = 0;
    for (let page = 1; page <= targetCategoryPages; page++) {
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
        await step.sleep(`vinted busy wait p${page} ${attempt}`, `${waitMinutes} minutes`);
        result = await step.do(
          `vinted coats category p${page} retry ${attempt}`,
          { retries: { limit: 2, delay: '2 minutes', backoff: 'exponential' }, timeout: '10 minutes' },
          () => runVintedCoatsCategoryPage(this.env, page, reason),
        );
      }
      categoryPages++;
      categoryFound += result.found;
      categoryAdded += result.added;
      if (result.error && /paused after a block/.test(result.error)) break;
      if (result.found === 0) break;
    }

    const maintenance: MaintenanceSummary = await step.do(
      'maintenance',
      { retries: { limit: 2, delay: '1 minute' }, timeout: '10 minutes' },
      () => runMaintenance(this.env),
    );

    const flat = searches.flat();
    return {
      searches: flat.length,
      found: flat.reduce((sum, r) => sum + r.found, 0),
      added: flat.reduce((sum, r) => sum + r.added, 0),
      categoryPages,
      categoryFound,
      categoryAdded,
      failed: flat.filter(r => r.status === 'failed' || r.error).map(r => `${r.platform}/${r.query}: ${r.error}`),
      maintenance,
    };
  }
}
