import type { Env, ScrapeQueueMessage } from '../types';
import {
  classifyCoat,
  detectColor,
  extractMaterials,
  hasTargetMaterial,
  isFabric,
  MATERIAL_KEYS,
  parseExplicitEuSize,
  parseExplicitLength,
  parsePrice,
  parseSizeField,
  validEuSize,
  validLength,
  normaliseBrand,
  detectGender,
  detectCut,
  cutFromLength,
  classifySuit,
  suitSet,
  detectFur,
  tailoringSize,
  type Gender,
} from '../utils/parse';
import { generateProductId } from '../utils/format';
import { getRatesToChf, toChfCents } from '../utils/fx';
import { compositionToText, extractListingFacts } from './ai-extract';
import { evaluateAfterLabelCheck, evaluateBatchAlerts, evaluateProductAlerts } from './alerts';
import { applyVisualCheck, cutFromVisual, isBookPhoto, visualCheck } from './visual-check';
import { applyPhotoLength } from './zero-shot';
import { applyLabelCheck, listingBrand, sellerFacts, reconcileLabel, type LabelRow } from './labels';
import { dateArmani, reviewLead } from '../utils/armani';
import { reserveAttempt, savedCutoff } from './attempts';
import { applyStyleCheck, styleFromText } from './style';
import { parseStoredPhotos, photoIdentity, storedPhotoDataUris, storePhotos, storePhotosForProduct } from './photos';
import { BlockedError, PlatformPausedError, withPlatformSlot } from '../utils/governor-client';
import { indexListings } from './semantic';
import { isVintedOrigin } from './schedule';
import { track } from '../utils/metrics';

export { BlockedError };

export interface ScrapedProduct {
  available?: boolean;
  source?: 'inventory' | 'detail' | 'unverified' | 'card';
  externalId: string;
  url: string;
  title: string;
  brand?: string | null;
  description?: string | null;
  priceText?: string | null;
  originalPriceText?: string | null;
  condition?: string | null;
  /** Text of a dedicated size field on the card (a bare "52" there is a size). */
  sizeField?: string | null;
  images: string[];
  sellerLocation?: string | null;
  listedAt?: string | null;
}

interface PlatformRow {
  id: string;
  name: string;
  base_url: string;
  search_url_template: string;
  selector_config: string | null;
}

interface BrowserElement {
  html: string;
  text: string;
  attributes: Array<{ name: string; value: string }>;
}

interface BrowserScrapeResponse {
  success: boolean;
  result?: Array<{ selector: string; results: BrowserElement[] }>;
}

interface AiSearchListing {
  title?: string;
  brand?: string | null;
  url?: string;
  price_text?: string | null;
  original_price_text?: string | null;
  size_text?: string | null;
  condition?: string | null;
  image_url?: string | null;
  seller_location?: string | null;
}

interface AiSearchExtraction {
  page_title?: string;
  page_excerpt?: string;
  products?: AiSearchListing[];
}

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Detail pages are re-read at most this often (prices and sold status change). */
export const ENRICH_REFRESH_DAYS = 7;
/** A card price seen this recently is trusted over anything read on the detail page. */
const CARD_PRICE_FRESH_DAYS = 3;
/** How long a search page may wait for its platform slot. */
const SEARCH_SLOT_WAIT_MS = 90_000;
/** Detail pages queued per search job. */
const ENRICH_PER_JOB = 3;

export function productIdFromUrl(platformId: string, productUrl: string): string {
  return generateProductId(platformId, externalIdFromUrl(new URL(productUrl), platformId));
}

export async function processScrapeQueue(message: ScrapeQueueMessage, env: Env, retryTransient = false): Promise<void> {
  if (env.LOCAL_MODE) throw new Error('Cloud queues are disabled in local mode');
  if (message.kind === 'enrich' && message.productId) {
    await enrichProduct(env, message.productId, { throwOnFailure: true });
    return;
  }
  if (message.kind === 'embed' && message.productIds?.length) {
    await indexListings(env, message.productIds);
    return;
  }
  if (message.kind === 'photos' && message.productId) {
    await storePhotosForProduct(env, message.productId);
    return;
  }
  if (message.kind === 'visual' && message.productId) {
    await applyVisualCheck(env, message.productId);
    return;
  }
  if (message.kind === 'style' && message.productId) {
    const result = await applyStyleCheck(env, message.productId);
    if (result?.closure) await evaluateAfterLabelCheck(env, message.productId);
    return;
  }
  if (message.kind === 'label' && message.productId) {
    const corrections = await applyLabelCheck(env, message.productId, true);
    // Label facts can make a listing match (hidden fibre, corrected size, or
    // the Milano Vice flag) after detail enrichment already evaluated alerts.
    if (corrections.length > 0) await evaluateAfterLabelCheck(env, message.productId);
    return;
  }
  if (message.kind === 'length' && message.productId) {
    await applyPhotoLength(env, message.productId);
    return;
  }

  const { jobId, platformId, searchQuery, maxPages = 1 } = message;
  const startedAt = Date.now();
  const errors: string[] = [];
  let products: ScrapedProduct[] = [];
  let productsNew = 0;
  let productsUpdated = 0;

  // A job cancelled while it sat in the queue must not run.
  const job = await env.DB.prepare('SELECT status FROM scrape_jobs WHERE id = ?').bind(jobId).first<{ status: string }>();
  if (job && job.status !== 'pending') {
    console.log(`Skipping job ${jobId}: status ${job.status}`);
    return;
  }

  try {
    await env.DB.prepare(`UPDATE scrape_jobs SET status = 'running', started_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), jobId)
      .run();

    const platform = await env.DB.prepare('SELECT * FROM platforms WHERE id = ? AND is_active = 1')
      .bind(platformId)
      .first<PlatformRow>();
    if (!platform) throw new Error(`Platform ${platformId} not found or inactive`);
    const rates = await getRatesToChf(env);

    const detailUrl = typeof message.searchParams?.productUrl === 'string' ? message.searchParams.productUrl : null;
    if (detailUrl) {
      const result = await scrapeDetailListing(env, platform, detailUrl, rates);
      await finishJob(env, jobId, 'completed', 1, result === 'new' ? 1 : 0, result === 'updated' ? 1 : 0, errors, startedAt);
      return;
    }

    const selector = platform.selector_config ? JSON.parse(platform.selector_config) : {};
    if (!selector.productCard) throw new Error(`Platform ${platformId} has no product-card selector`);

    // Cap work per job so a scheduled batch cannot hold a queue consumer open indefinitely.
    const pageCount = Math.max(1, Math.min(maxPages, 2));
    const startPage = typeof message.searchParams?.startPage === 'number' && message.searchParams.startPage > 0
      ? Math.floor(message.searchParams.startPage)
      : 1;
    const urlTemplate = typeof message.searchParams?.urlTemplate === 'string' ? message.searchParams.urlTemplate : undefined;
    for (let pageNumber = startPage; pageNumber < startPage + pageCount; pageNumber++) {
      const url = buildSearchUrl(platform, searchQuery, pageNumber, urlTemplate);
      try {
        // Search pages can wait longer than a single detail read.
        const cards = await withPlatformSlot(env, platformId, () => withEngines(platformId, engine => scrapeCards(env, url, selector.productCard, engine)), SEARCH_SLOT_WAIT_MS);
        track(env, cards.length ? 'search_page' : 'search_empty', platformId, { value: cards.length, note: searchQuery });
        if (cards.length === 0) {
          // A second visit cannot fit the Vinted slot. Report the empty
          // result without triggering a cascade of governor-busy retries.
          if (platformId === 'vinted') {
            errors.push(`Page ${pageNumber}: no readable listing cards`);
            break;
          }
          // The AI fallback is a second visit; it also tells a block page apart from an empty result.
          const fallback = await withPlatformSlot(env, platformId, () => withEngines(platformId, async engine => {
            const result = await extractListingsWithAi(env, url, platform, engine);
            if (result.products.length === 0 && BLOCK_PATTERN.test(result.diagnostic)) throw new BlockedError(result.diagnostic);
            return result;
          }), SEARCH_SLOT_WAIT_MS);
          products.push(...fallback.products);
          if (fallback.products.length === 0) {
            errors.push(`Page ${pageNumber}: no listings found (${fallback.diagnostic})`);
            break;
          }
        } else {
          for (const card of cards) {
            const product = parseListingCard(card, platform, url);
            if (product) products.push(product);
          }
        }
      } catch (error) {
        if (retryTransient && ((error instanceof PlatformPausedError && error.reason === 'busy') || isTransientBrowserError(error))) throw error;
        errors.push(`Page ${pageNumber}: ${errorMessage(error)}`);
        break;
      }
    }

    products = dedupeProducts(products).filter(product => !isPlaceholderListing(product));

    // Clearly-not-a-garment listings (sneakers, keychains, scarves) are not stored at all,
    // except vicuña cloth lengths, which are kept apart for a tailor. Suits are
    // stored too, stamped garment='suit' in saveProduct.
    const coats = products.filter(product => classifyCoat(product.title) !== false
      || /\b(?:blazer|sakko|giacca|sport jacket|suit jacket)\b/i.test(product.title)
      || classifySuit(product.title) === true
      || (isFabric(product.title) && Boolean(extractMaterials(product.title).vicuna)));
    const scopedGender: Gender | null = /\/(?:5-men|men-clothing)\b|catalog\/2051\b/.test(`${platform.search_url_template} ${urlTemplate ?? ''}`) ? 'men' : null;
    const skipped = products.length - coats.length;

    // Keep the D1 subrequest budget independent of the number of cards on a page.
    for (let i = 0; i < coats.length; i += 50) {
      const chunk = coats.slice(i, i + 50);
      // Store every match, but spend only one notification budget per job.
      const lastChunk = i + chunk.length === coats.length;
      const added = await saveProducts(chunk, platformId, env, rates, scopedGender, lastChunk);
      productsNew += added;
      productsUpdated += chunk.length - added;
    }

    const queued = await queueEnrichment(env, platformId, coats);
    if (skipped) console.log(`Job ${jobId}: skipped ${skipped} non-coat listings, queued ${queued} detail reads`);

    await finishJob(env, jobId, errors.length ? 'failed' : 'completed', products.length, productsNew, productsUpdated, errors, startedAt);
  } catch (error) {
    if (retryTransient && ((error instanceof PlatformPausedError && error.reason === 'busy') || isTransientBrowserError(error))) {
      // Queue retries re-enter via the pending guard. Workflow jobs instead
      // consume the failed status and defer in their own durable step.
      await env.DB.prepare("UPDATE scrape_jobs SET status='pending', error_message=? WHERE id=? AND status='running'")
        .bind(errorMessage(error).slice(0, 300), jobId).run();
      throw error;
    }
    errors.push(errorMessage(error));
    await finishJob(env, jobId, 'failed', products.length, productsNew, productsUpdated, errors, startedAt);
  }
}

/**
 * Search cards rarely state size, length or composition, so every plausible
 * candidate gets its detail page read (once per ENRICH_REFRESH_DAYS).
 * Listings that already name a target fibre go first.
 */
async function queueEnrichment(env: Env, platformId: string, products: ScrapedProduct[]): Promise<number> {
  // Vinted reads are queued only by maintenance, as one evenly spaced sequence;
  // parallel search jobs would each start their own burst.
  if (env.LOCAL_MODE || platformId === 'vinted') return 0;
  const candidates = products
    // Black suits are in scope (the Gigolo black suit); black coats are not read.
    .filter(product => !detectColor(product.title).isBlack || classifySuit(product.title) === true)
    .sort((a, b) => Number(hasTargetMaterial(extractMaterials(b.title))) - Number(hasTargetMaterial(extractMaterials(a.title))));
  if (candidates.length === 0) return 0;

  const ids = candidates.map(product => generateProductId(platformId, product.externalId));
  const cutoff = new Date(Date.now() - ENRICH_REFRESH_DAYS * 86400_000).toISOString();
  const fresh = new Set<string>();
  // D1 caps bound parameters per statement; chunk the lookup.
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const rows = await env.DB.prepare(
      `SELECT id FROM products WHERE id IN (${chunk.map(() => '?').join(',')}) AND enriched_at IS NOT NULL AND enriched_at > ?`,
    ).bind(...chunk, cutoff).all<{ id: string }>();
    rows.results.forEach(row => fresh.add(row.id));
  }

  const toQueue = ids.filter(id => !fresh.has(id)).slice(0, ENRICH_PER_JOB);
  return (await enqueueEnrich(env, platformId, toQueue)).length;
}

/**
 * Seconds between detail reads per platform. Vinted rate-limits bursts hard
 * (it served "You are rate limited" pages at 3–6 parallel reads), so its reads
 * are spread three minutes apart; the others tolerate a faster pace.
 */
const ENRICH_SPACING_SECONDS: Record<string, number> = { vinted: 180, grailed: 8, vestiaire: 5, ricardo: 6, tutti: 8 };

export async function enqueueEnrich(env: Env, platformId: string | null, productIds: string[]): Promise<string[]> {
  if (env.LOCAL_MODE) return [];
  const position: Record<string, number> = {};
  const distinct = [...new Set(productIds)];
  productIds = [];
  // Atomic leases cover simultaneous card jobs and maintenance; a failed send
  // becomes eligible again on the next six-hour run. Only maintenance
  // (platformId null) schedules saved listings, on their own daily cadence.
  const cutoff = new Date(Date.now() - 5 * 3600_000).toISOString();
  const claimed = new Date().toISOString();
  for (let i = 0; i < distinct.length; i += 80) {
    const ids = distinct.slice(i, i + 80);
    const { results } = await env.DB.prepare(`UPDATE products SET enrich_queued_at = ?
      WHERE id IN (${ids.map(() => '?').join(',')}) AND (enrich_queued_at IS NULL OR enrich_queued_at < ?)
        AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM saved_products s WHERE s.product_id = products.id))
      RETURNING id`).bind(claimed, ...ids, cutoff, platformId).all<{ id: string }>();
    const leased = new Set(results.map(r => r.id));
    productIds.push(...ids.filter(id => leased.has(id)));
  }
  for (let i = 0; i < productIds.length; i += 100) {
    const batch = productIds.slice(i, i + 100).map(productId => {
      const platform = platformId ?? productId.split(':')[0];
      const index = position[platform] = (position[platform] ?? -1) + 1;
      // Queues accept delays up to 12 hours.
      const delaySeconds = Math.min(index * (ENRICH_SPACING_SECONDS[platform] ?? 5), 43_200);
      return {
        delaySeconds,
        body: {
          kind: 'enrich' as const,
          productId,
          jobId: `enrich_${productId}`,
          platformId: platform,
          searchQuery: '',
        },
      };
    });
    if (batch.length) await env.SCRAPE_QUEUE.sendBatch(batch);
  }
  return productIds;
}

/** Browser Run engines: the alternate `kitesurf` backend, or the default one. */
export type BrowserEngine = 'kitesurf' | 'default';

/**
 * Engine order per platform. Vinted blocks the kitesurf backend's traffic but
 * serves the default engine (tested 02.12.2026), so it starts there; the
 * others keep kitesurf first. The second engine is the fallback.
 */
export const ENGINE_ORDER: Record<string, BrowserEngine[]> = {
  vinted: ['default', 'kitesurf'],
};
const DEFAULT_ENGINES: BrowserEngine[] = ['kitesurf', 'default'];

const engineOption = (engine: BrowserEngine) => (engine === 'kitesurf' ? { browser: 'kitesurf' as const } : {});

/** Browser errors worth one more try on the other engine (crashes, 5xx). */
export function isTransientBrowserError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /HTTP 5\d\d|scrape failed|target crashed|timed? ?out|no detail-page text/i.test(message);
}

/**
 * Runs one page visit with the platform's engines in order: a block page or a
 * transient browser error moves on to the next engine. Throws BlockedError
 * only if every engine was blocked.
 */
export async function withEngines<T>(platformId: string, visit: (engine: BrowserEngine) => Promise<T>): Promise<T> {
  const engines = ENGINE_ORDER[platformId] ?? DEFAULT_ENGINES;
  let lastError: unknown;
  let blocked = 0;
  for (const engine of engines) {
    try {
      return await visit(engine);
    } catch (error) {
      lastError = error;
      if (error instanceof BlockedError) blocked += 1;
      else if (!isTransientBrowserError(error)) throw error;
    }
  }
  if (blocked === engines.length) throw lastError;
  throw lastError instanceof BlockedError ? new Error(`Browser errors on ${platformId} (one engine blocked)`) : lastError;
}

async function scrapeCards(env: Env, url: string, selector: string, engine: BrowserEngine = 'kitesurf'): Promise<BrowserElement[]> {
  const response = await env.BROWSER.quickAction('scrape', {
    ...engineOption(engine),
    url,
    elements: [{ selector }, { selector: 'title, h1' }],
    userAgent: USER_AGENT,
    viewport: { width: 1440, height: 1200 },
    // Category/shop pages (Grailed /shop, Vestiaire /men-clothing/coats/) render
    // their cards client-side after the first HTML; wait for the network to settle.
    gotoOptions: { waitUntil: 'networkidle2', timeout: 60000 },
    waitForSelector: { selector, timeout: 30000 },
    waitForTimeout: 1500,
    actionTimeout: 60000,
    bestAttempt: true,
    cacheTTL: 0,
  } as any);

  if (!response.ok) {
    const body = (await response.text()).slice(0, 500);
    throw new Error(`Browser Rendering HTTP ${response.status}: ${body}`);
  }
  const payload = await response.json<BrowserScrapeResponse>();
  const cards = payload.result?.[0]?.results ?? [];
  if (!cards.length) {
    const heading = payload.result?.[1]?.results?.map(el => el.text).join(' ') ?? '';
    if (BLOCK_PATTERN.test(heading)) throw new BlockedError(heading.slice(0, 120));
  }
  return cards;
}

async function extractListingsWithAi(
  env: Env,
  url: string,
  platform: PlatformRow,
  engine: BrowserEngine = 'kitesurf',
): Promise<{ products: ScrapedProduct[]; diagnostic: string }> {
  const response = await env.BROWSER.quickAction('json', {
    ...engineOption(engine),
    url,
    prompt: `Extract the actual second-hand product listings from this search-results page. Return one JSON object with keys page_title, page_excerpt, products. page_excerpt is a short factual description of what the page displays if no products are present. products is an array of objects with exactly these keys: title, brand, url, price_text, original_price_text, size_text, condition, image_url, seller_location. Include only real individual listings, never navigation links, recommendations, or invented products. Keep each listing's real product URL and full title. Use null for unknown values and an empty products array when there are no listings.`,
    userAgent: USER_AGENT,
    viewport: { width: 1440, height: 1200 },
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 60000 },
    waitForTimeout: 2000,
    actionTimeout: 60000,
    bestAttempt: true,
    cacheTTL: 0,
  } as any);
  if (!response.ok) throw new Error(`AI search extraction HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const payload = await response.json<{ success: boolean; result?: AiSearchExtraction }>();
  const result = payload.result || {};
  const products: ScrapedProduct[] = [];
  for (const listing of (result.products || []).slice(0, 60)) {
    if (!listing.title || !listing.url) continue;
    try {
      const productUrl = new URL(listing.url, platform.base_url);
      productUrl.search = '';
      productUrl.hash = '';
      products.push({
        externalId: externalIdFromUrl(productUrl, platform.id),
        url: productUrl.toString(),
        title: listing.title,
        brand: listing.brand || null,
        priceText: listing.price_text || null,
        originalPriceText: listing.original_price_text || null,
        sizeField: listing.size_text || null,
        condition: listing.condition || null,
        images: listing.image_url ? [listing.image_url] : [],
        sellerLocation: listing.seller_location || null,
      });
    } catch {
      // Ignore malformed or non-product URLs returned by the extractor.
    }
  }
  return {
    products,
    diagnostic: `${result.page_title || 'untitled page'} — ${result.page_excerpt || 'no product cards or AI-extracted listings'}`.slice(0, 500),
  };
}

function buildSearchUrl(platform: PlatformRow, query: string, page: number, template?: string): string {
  const url = new URL((template ?? platform.search_url_template).replace('{query}', encodeURIComponent(query)));
  if (page > 1) url.searchParams.set(platform.id === 'ebay' ? '_pgn' : 'page', String(page));
  if (platform.id === 'ebay') url.searchParams.set('_ipg', '60');
  return url.toString();
}

export function parseListingCard(card: BrowserElement, platform: PlatformRow, searchUrl?: string): ScrapedProduct | null {
  const html = card.html.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  let title = '';
  let brand: string | null = null;
  let priceText = '';
  let originalPriceText = '';
  let condition = '';
  let sizeField = '';
  let sellerLocation = '';
  let description: string | null = null;
  let href = attribute(card, 'href') || extractHref(html);
  let baseUrl = platform.base_url;

  if (platform.id === 'vestiaire') {
    brand = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__brand'));
    const name = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__name'));
    title = [brand, name].filter(Boolean).join(' ');
    priceText = cleanText(
      extractByAttribute(html, 'data-cy', 'productCard__text__price__discount') ||
      extractByAttribute(html, 'data-cy', 'productCard__price'),
    );
    sizeField = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__size'));
    sellerLocation = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__location'));
  } else if (platform.id === 'grailed') {
    // Class names are CSS-module hashes that change between Grailed releases
    // ("UserItem_designer__x" until Nov 2026, then "Ok0BZq_designer"): match the
    // field suffix only.
    brand = cleanText(extractClassField(html, 'designer'));
    const name = cleanText(extractClassField(html, 'title'));
    // Sellers often repeat the designer in the title ("Burberry Camel coat").
    const repeatsBrand = brand && name.toLowerCase().startsWith(brand.toLowerCase());
    title = (repeatsBrand ? name : [brand, name].filter(Boolean).join(' ')) || cleanText(extractImageAlt(html));
    sizeField = cleanText(extractClassField(html, 'size'));
    priceText = cleanText(extractByAttribute(html, 'data-testid', 'Current'));
    originalPriceText = cleanText(extractByAttribute(html, 'data-testid', 'Original'));
  } else if (platform.id === 'vinted') {
    // Relative item links belong to the storefront that served the card.
    // Promoted cards can also contain a profile link before the item.
    if (searchUrl) {
      baseUrl = new URL(searchUrl).origin;
      if (!isVintedOrigin(baseUrl)) return null;
    }
    href = html.match(/<a\b[^>]*\shref=["']([^"']*\/items\/\d+[^"']*)["']/i)?.[1] || href;
    // Some translations leave the image alt empty and put the full
    // description on its wrapper. The visible heading is only the brand.
    const metadata = cleanText(html.match(/<div\b[^>]*\stitle=(["'])(.*?)\1/i)?.[2]
      || html.match(/<img\b[^>]*\salt=(["'])(.*?)\1/i)?.[2] || '');
    const heading = cleanText(extractAttributeEnding(html, 'data-testid', '--description-title'));
    title = metadata.split(/,\s*(?:brand|marque|marca|marke|condition|état|estado|condizioni|zustand|size|taille|talla|taglia|größe)\s*:/i)[0] || heading;
    brand = metadata.match(/,\s*(?:brand|marque|marca|marke)\s*:\s*([^,]+)/i)?.[1]?.trim() || heading || null;
    priceText = cleanText(extractAttributeEnding(html, 'data-testid', '--price-text'));
    const [size, ...rest] = cleanText(extractAttributeEnding(html, 'data-testid', '--description-subtitle')).split('·');
    sizeField = metadata.match(/,\s*(?:size|taille|talla|taglia|größe)\s*:\s*([^,]+)/i)?.[1]?.trim() || size.trim();
    condition = rest.join('·').trim();
  } else if (platform.id === 'ricardo') {
    // Card = the listing anchor. Text: "<title> | Grösse M | <brand> 80.00 (1 Gebot) 129.00 Sofort kaufen …"
    const fields = parseRicardoCard(card.text || cleanText(html));
    title = cleanText(extractListingImageAlt(html, 'img.ricardostatic.ch')) || fields.title;
    brand = fields.brand;
    priceText = fields.priceText;
    sizeField = fields.sizeField;
  } else if (platform.id === 'tutti') {
    // Card text: "<photos> <town>, <zip>, <when> <title> <description…> 150.-"
    title = cleanText(extractTag(html, 'h2')) || cleanText(extractImageAlt(html));
    const text = (card.text || cleanText(html)).replace(/\s+/g, ' ').trim();
    // Price = the last number before ".-". Only the Swiss apostrophe groups digits:
    // allowing spaces glued description numbers to it ("… Gr. 52 NP 1600 340.-").
    const tuttiPrice = /(?:^|[^\d'’])(\d{1,3}(?:['’]\d{3})+|\d+)\.[-–]\s*$/;
    const priceDigits = text.match(tuttiPrice)?.[1];
    priceText = priceDigits ? `CHF ${priceDigits}` : '';
    sellerLocation = text.match(/^\d*\s*([^,]+),\s*\d{4}/)?.[1]?.trim() ?? '';
    const afterTitle = title && text.includes(title) ? text.slice(text.indexOf(title) + title.length) : '';
    description = afterTitle.replace(/(\d{1,3}(?:['’]\d{3})+|\d+)\.[-–]\s*$/, '').trim() || null;
    sizeField = parseExplicitEuSize(`${title} ${description ?? ''}`) ?? '';
  } else {
    title = cleanText(
      extractClass(html, 's-item__title') ||
      extractByAttribute(html, 'role', 'heading') ||
      extractTag(html, 'h3') ||
      extractTag(html, 'h2'),
    );
    priceText = cleanText(extractClass(html, 's-item__price') || extractPrice(html));
    originalPriceText = cleanText(extractClass(html, 's-item__original-price'));
    condition = cleanText(extractClass(html, 'SECONDARY_INFO') || extractClass(html, 's-item__subtitle'));
    sellerLocation = cleanText(extractClass(html, 's-item__location'));
  }

  if (!title || !href) return null;
  let url: URL;
  try {
    url = new URL(decodeEntities(href), baseUrl);
  } catch {
    return null;
  }
  url.hash = '';
  // Tracking parameters do not identify a different product.
  url.search = '';
  // Some result pages mix in other sites' listings (tutti shows ricardo ads); skip them.
  const host = (value: string) => value.replace(/^www\./, '');
  if (url.protocol !== 'https:' || host(url.hostname) !== host(new URL(baseUrl).hostname)) return null;
  if (platform.id === 'vinted' && (url.port || url.username || url.password || !/^\/items\/\d+\b/.test(url.pathname))) return null;

  const image = LISTING_IMAGE_HOSTS[platform.id] ? extractListingImageSrc(html, LISTING_IMAGE_HOSTS[platform.id]) : extractImage(html);
  return {
    externalId: externalIdFromUrl(url, platform.id),
    url: url.toString(),
    title,
    brand,
    description,
    priceText,
    originalPriceText,
    condition,
    sizeField: sizeField || null,
    images: image ? [image] : [],
    sellerLocation,
  };
}

/** Image CDN per platform, to skip badge icons when picking a card's photo. */
const LISTING_IMAGE_HOSTS: Record<string, string> = {
  ricardo: 'img.ricardostatic.ch',
  tutti: 'c.tutti.ch',
  ebay: 'i.ebayimg.com',
};

function listingImageTag(html: string, host: string): string | null {
  return [...html.matchAll(/<img[^>]*>/gi)].map(match => match[0]).find(tag => tag.includes(host)) ?? null;
}

function extractListingImageSrc(html: string, host: string): string | null {
  const src = listingImageTag(html, host)?.match(/\bsrc=["']([^"']+)["']/i)?.[1];
  return src ? decodeEntities(src) : null;
}

function extractListingImageAlt(html: string, host: string): string {
  return decodeEntities(listingImageTag(html, host)?.match(/\balt=["']([^"']*)["']/i)?.[1] ?? '');
}

/**
 * ricardo.ch card text: "<title> | Grösse M | <brand> 80.00 (1 Gebot) 129.00 Sofort kaufen …".
 * Auctions show a current bid and often a buy-now price; buy-now is what the
 * coat costs today, so it wins. Prices are CHF ("2'900.00").
 */
export function parseRicardoCard(text: string): { title: string; brand: string | null; priceText: string; sizeField: string } {
  const flat = text.replace(/\s+/g, ' ').replace(/^Boost\s+/i, '').trim();
  const amount = String.raw`\d{1,3}(?:['’]\d{3})*\.\d{2}`;
  const buyNow = flat.match(new RegExp(`(${amount})\\s*Sofort kaufen`))?.[1];
  const bid = flat.match(new RegExp(`(${amount})\\s*\\(\\d+ Gebot`))?.[1];
  const any = flat.match(new RegExp(amount))?.[0];
  const price = buyNow ?? bid ?? any;
  // Title, size and brand come before the first amount (bid or buy-now).
  const head = any ? flat.slice(0, flat.indexOf(any)).trim() : flat;
  const parts = head.split('|').map(part => part.trim()).filter(Boolean);
  // Cards don't always separate fields with "|": find "Grösse 50" / "Grösse M" anywhere.
  const sizePart = head.match(/gr(?:ö|oe?)(?:ss|ß)e\s*[:.]?\s*(?:\d{2}(?:\s*[-–/]\s*\d{2})?|XXXL|3XL|XXL|2XL|XL|XS|S|M|L)(?![\p{L}\d])/iu)?.[0] ?? '';
  const brandPart = parts.length > 1 && !/gr(?:ö|oe?)(?:ss|ß)e/i.test(parts[parts.length - 1]) ? parts[parts.length - 1] : null;
  return {
    title: parts[0]?.replace(/,\s*$/, '') ?? '',
    brand: brandPart && brandPart !== sizePart ? brandPart : null,
    priceText: price ? `CHF ${price}` : '',
    sizeField: sizePart,
  };
}

function extractClass(html: string, className: string): string {
  const escaped = escapeRegExp(className);
  const match = html.match(new RegExp(`<([a-z0-9]+)[^>]*class=["'][^"']*\\b${escaped}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
  return match?.[2] ?? '';
}

function extractByAttribute(html: string, attribute: string, value: string): string {
  const match = html.match(new RegExp(`<([a-z0-9]+)[^>]*${attribute}=["']${escapeRegExp(value)}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
  return match?.[2] ?? '';
}

/** Content of the first element with a class token "<hash>_<field>" or "<Module>_<field>__<hash>". */
function extractClassField(html: string, field: string): string {
  const token = `(?<=["'\\s])[\\w-]+_${escapeRegExp(field)}(?:__[\\w-]+)?(?=\\s|["'])`;
  const match = html.match(new RegExp(`<([a-z0-9]+)[^>]*class=["'](?:[^"']*?)${token}[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`));
  return match?.[2] ?? '';
}

function extractAttributeEnding(html: string, attribute: string, ending: string): string {
  const match = html.match(new RegExp(`<([a-z0-9]+)[^>]*${attribute}=["'][^"']*${escapeRegExp(ending)}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
  return match?.[2] ?? '';
}

function attribute(card: BrowserElement, name: string): string {
  return card.attributes?.find(attr => attr.name === name)?.value ?? '';
}

function extractTag(html: string, tag: string): string {
  return html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1] ?? '';
}

function extractPrice(html: string): string {
  return html.match(/(?:[$€£¥]\s*[\d,.]+|[\d,.]+\s*(?:EUR|USD|GBP|CHF))/i)?.[0] ?? '';
}

function extractHref(html: string): string {
  const linked = html.match(/<a[^>]*class=["'][^"']*s-item__link[^"']*["'][^>]*href=["']([^"']+)["']/i)?.[1]
    || html.match(/<a[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*s-item__link/i)?.[1];
  return linked || html.match(/<a[^>]*href=["']([^"']+)["']/i)?.[1] || '';
}

function extractImage(html: string): string | null {
  const tag = html.match(/<img[^>]*>/i)?.[0];
  if (!tag) return null;
  const src = tag.match(/\b(?:src|data-src)=["']([^"']+)["']/i)?.[1];
  if (!src || src.startsWith('data:')) return null;
  return decodeEntities(src);
}

function extractImageAlt(html: string): string {
  const tag = html.match(/<img[^>]*>/i)?.[0];
  return tag ? decodeEntities(tag.match(/\balt=["']([^"']*)["']/i)?.[1] || '') : '';
}

function cleanText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", '#39': "'", nbsp: ' ', eur: '€', pound: '£' };
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (entity, code: string) => {
    const lower = code.toLowerCase();
    if (named[lower]) return named[lower];
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return entity;
  });
}

function externalIdFromUrl(url: URL, platformId: string): string {
  if (platformId === 'vestiaire') {
    const id = url.pathname.match(/(\d+)\.shtml$/i)?.[1];
    if (id) return id;
  }
  if (platformId === 'grailed' || platformId === 'vinted') {
    const id = url.pathname.match(/\/(?:listings|items)\/(\d+)/i)?.[1];
    if (id) return id;
  }
  if (platformId === 'ricardo') {
    // /de/a/<slug>-1303551994/
    const id = url.pathname.match(/-(\d{6,})\/?$/)?.[1];
    if (id) return id;
  }
  if (platformId === 'tutti') {
    // /de/vi/84510680 (also /fr/vi/…)
    const id = url.pathname.match(/\/vi\/(?:[^/]+\/)*?(\d{5,})/)?.[1];
    if (id) return id;
  }
  const item = url.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,})/)?.[1];
  if (item) return item;
  const last = url.pathname.split('/').filter(Boolean).pop();
  return last || url.pathname.replace(/\W+/g, '-');
}

function isPlaceholderListing(product: ScrapedProduct): boolean {
  const title = product.title.toLowerCase();
  return title === 'shop on ebay' || title === 'shop on ebay!' || title.includes('results matching fewer words');
}

function dedupeProducts(products: ScrapedProduct[]): ScrapedProduct[] {
  const seen = new Set<string>();
  return products.filter(product => {
    if (seen.has(product.externalId)) return false;
    seen.add(product.externalId);
    return true;
  });
}

/** Adds a price_history row when the price differs from the last recorded one. */
async function recordPrice(env: Env, productId: string, cents: number | null, currency: string): Promise<void> {
  if (cents === null) return;
  const last = await env.DB.prepare('SELECT price_cents, currency FROM price_history WHERE product_id = ? ORDER BY recorded_at DESC LIMIT 1')
    .bind(productId)
    .first<{ price_cents: number; currency: string }>();
  if (last && last.price_cents === cents && last.currency === currency) return;
  if (last) track(env, 'price_change', productId.split(':')[0], { productId, value: cents - last.price_cents, note: currency });
  await env.DB.prepare('INSERT INTO price_history (id, product_id, price_cents, currency, recorded_at) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), productId, cents, currency, new Date().toISOString())
    .run();
}

/** Reconcile listing data without ever using a correction as a seller claim. */
export function updateEvidence(previous: Record<string, unknown> | null, changes: Record<string, unknown>, rawSize?: string | null, source?: ScrapedProduct['source']) {
  const updated: Record<string, unknown> = { ...previous, ...changes };
  // A card can reach a legacy suit before maintenance. Rebuild its fit from
  // actual seller evidence on either path, then reapply any photographed size.
  if (previous && !previous.seller_facts && updated.garment === 'suit' && (!source || source === 'card')) {
    const title = String(updated.title);
    const description = String(updated.description ?? '');
    const fit = listingFit(rawSize, title, description);
    if (fit.eu) changes.size_eu = fit.eu;
    changes.size_length = fit.length;
    changes.length_cm = changes.size_measured_length_cm = parseExplicitLength(title + ' ' + description);
  }
  const seller = previous ? sellerFacts(previous) : sellerFacts(changes);
  for (const key of Object.keys(seller)) {
    if (key in changes) seller[key] = changes[key];
  }
  if (rawSize || source === 'inventory') seller.raw_size = rawSize ?? null;
  if (source && (source !== 'card' || !updated.enriched_at)) seller.source = source;
  // Pre-migration enrichment included failed reads. A new successful
  // inspection is required before calling these listings checked.
  else if (!seller.source) seller.source = previous?.enriched_at ? 'legacy' : 'card';
  changes.seller_facts = JSON.stringify(seller);
  const changedGallery = previous && changes.image_urls && changes.image_urls !== previous.image_urls
    && JSON.stringify(parseStoredPhotos(String(changes.image_urls)).map(photoIdentity)) !==
      JSON.stringify(parseStoredPhotos(String(previous.image_urls)).map(photoIdentity));
  const text = [updated.title, updated.description].join(' ');
  if (changedGallery) {
    // Never reuse the previous photo at the same numeric index.
    for (const key of ['stored_photos', 'photos_stored_at', 'visual_facts', 'visual_checked_at',
      'photo_length', 'photo_length_checked_at', 'style_checked_at', 'label_checked_at', 'label_facts',
      'label_corrections', 'hidden_gem_score', 'hidden_gem_reasons', 'label_status', 'label_origin',
      'rl_line', 'rl_fit']) changes[key] = null;
    // Discard derived photo verdicts too. Prefer fresh detail fields, then
    // independent measurements and seller text, never the old visual result.
    const title = String(updated.title);
    const coat = classifyCoat(title);
    changes.is_coat ??= updated.garment === 'suit' || updated.is_fabric ? 0 : coat === null ? null : Number(coat);
    changes.cut ??= cutFromLength(updated.length_cm as number | null) ?? detectCut(title);
    if (!changes.color_primary) {
      const colour = detectColor(text);
      Object.assign(changes, { color_primary: colour.primary, color_hex: colour.hex,
        is_black: Number(colour.isBlack), color_score: colour.isBlack ? 0 : 1 });
    }
    // A refresh must not retain photo-only style verdicts.
    Object.assign(changes, { closure: null, style_source: null, working_cuffs: null, belted: null });
    Object.assign(changes, { gallery_version: Number(previous.gallery_version ?? 0) + 1,
      label_failures: 0, milano_vice: 0, vicuna_hidden: 0, label_origin_of_usa_fabric: 0 });
    for (const [key, value] of Object.entries(seller)) {
      if (['brand','gender','size_eu','size_length'].includes(key) || MATERIAL_KEYS.some(k => key === `material_${k}_pct`)) {
        changes[key] = value;
      }
    }
  }
  const facts = !changedGallery && previous?.label_facts ? JSON.parse(String(previous.label_facts)) : null;
  if (facts?.photos?.length) {
    // Preserve the photo read but recompute the discrepancy against current
    // seller facts, even when a seller corrects their own mistake.
    updated.seller_facts = changes.seller_facts;
    const result = reconcileLabel(updated as LabelRow, facts);
    Object.assign(changes, result.updates, { label_checked_at: previous?.label_checked_at,
      review_reason: previous?.review_reason ?? null });
  } else {
    const brand = listingBrand(seller.brand as string | null, String(updated.title));
    if (brand !== updated.brand || changedGallery) changes.brand = brand;
  }
  // Extract text evidence at ingestion and once for legacy rows, rather
  // than shipping every live description out of D1 on every cron run.
  if (changedGallery || !previous?.seller_facts || updated.title !== previous.title || updated.description !== previous.description) {
    const [style] = styleFromText([{ id: String(updated.id), title: text, description: null, closure: null, belted: null }]);
    if (style?.workingCuffs != null) changes.working_cuffs = style.workingCuffs;
    if (style?.belted != null) changes.belted = style.belted;
    if (style?.closure || previous?.style_source === 'text') {
      changes.closure = style?.closure ?? null;
      changes.style_source = style?.closure ? 'text' : null;
    }
    const fur = detectFur(text);
    if (changedGallery || (updated.fur_collar == null && updated.fur_lining == null && (fur.collar || fur.lining))) {
      Object.assign(changes, { fur_collar: fur.collar ? 1 : null, fur_lining: fur.lining ? 1 : null, fur_kind: fur.kind });
    }
  }
  const set = suitSet(text);
  const isSuit = classifySuit(text) === true && !classifyCoat(String(updated.title)) && !updated.is_fabric;
  changes.suit_set = set === 'complete' && !isSuit ? 'unknown' : set;
  if (set === 'complete' && isSuit) {
    changes.garment = 'suit';
    changes.is_coat = 0;
  }
  changes.armani_date = JSON.stringify(dateArmani([text, seller.brand].join(' '), facts, String(updated.url)));
  if (changedGallery || (!facts?.photos?.length && !previous?.label_status)) {
    changes.review_reason = !changedGallery && previous?.review_reason === 'Legacy label needs a photo check'
      ? previous.review_reason : reviewLead(text, Number(updated.price_chf_cents) || null);
  }
  // A changed group must not inherit another line's median until maintenance.
  if (previous?.comparable_cents && (changedGallery ||
    ['brand', 'gender', 'condition', 'garment', 'suit_set', 'title', 'description', 'is_coat', 'is_fabric', 'is_active', 'is_sold']
      .some(k => k in changes && changes[k] !== previous[k]))) {
    changes.comparable_cents = changes.comparable_count = null;
  }
  if (changedGallery || (previous && (updated.title !== previous.title || updated.description !== previous.description))) {
    changes.embedded_at = null;
  }
}

export async function saveProduct(
  product: ScrapedProduct,
  platformId: string,
  env: Env,
  rates: Record<string, number>,
  scopedGender: Gender | null = null,
): Promise<'new' | 'updated'> {
  return await saveProducts([product], platformId, env, rates, scopedGender) ? 'new' : 'updated';
}

type StoredListing = { id: string; enriched_at: string | null } & Record<string, unknown>;

async function saveProducts(
  products: ScrapedProduct[], platformId: string, env: Env, rates: Record<string, number>, scopedGender: Gender | null,
  deliverNotifications = true,
): Promise<number> {
  const ids = products.map(p => generateProductId(platformId, p.externalId));
  const rows = await env.DB.prepare('SELECT * FROM products WHERE id IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(ids)).all<StoredListing>();
  const previous = new Map(rows.results.map(row => [row.id, row]));
  const writes = [];
  const changed = [];
  for (const [i, product] of products.entries()) {
    const id = ids[i];
    const existing = previous.get(id) ?? null;
    const row = listingFields(product, id, platformId, existing, rates, scopedGender);
    const columns = Object.keys(row).filter(key => key !== 'id');
    const writeIndex = writes.length;
    if (existing) {
      writes.push(env.DB.prepare(`UPDATE products SET ${columns.map(k => k + ' = ?').join(', ')}
        WHERE id = ? AND gallery_version = ?`).bind(...columns.map(k => row[k]), id, existing.gallery_version));
    } else {
      writes.push(env.DB.prepare(`INSERT INTO products (id, ${columns.join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})`)
        .bind(id, ...columns.map(k => row[k])));
    }
    const cents = row.price_current_cents;
    const priceChanged = typeof cents === 'number' &&
      (cents !== existing?.price_current_cents || existing?.price_currency !== row.price_currency);
    if (priceChanged) {
      // Keep this immediately after the product write in the same transaction.
      // SQLite changes() is zero when a newer gallery won the race.
      writes.push(env.DB.prepare(`INSERT INTO price_history (id, product_id, price_cents, currency, recorded_at)
        SELECT ?, ?, ?, ?, ? WHERE changes() = 1`)
        .bind(crypto.randomUUID(), id, cents, row.price_currency, row.scraped_at));
    }
    if (!existing || priceChanged || ['gallery_version', 'is_active', 'is_sold', 'size_eu', 'size_length', 'suit_set', 'closure',
      'brand', 'gender', 'garment', 'length_cm', 'review_reason', 'condition', ...MATERIAL_KEYS.map(k => 'material_' + k + '_pct')]
      .some(k => k in row && row[k] !== existing[k])) {
      const priceChange = priceChanged && existing?.price_current_cents
        ? { productId: id, value: cents - Number(existing.price_current_cents), note: String(row.price_currency) } : null;
      changed.push({ id, writeIndex, priceChange, previousPriceChfCents: (existing?.price_chf_cents as number | null) ?? null,
        wasSold: Boolean(existing?.is_sold) });
    }
  }
  const results = await env.DB.batch(writes);
  const applied = changed.filter(c => results[c.writeIndex].meta.changes);
  for (const { priceChange } of applied) if (priceChange) track(env, 'price_change', platformId, priceChange);
  await evaluateBatchAlerts(env, applied, undefined, deliverNotifications);
  return products.length - previous.size;
}

function listingFit(field: string | null | undefined, title: string, description?: string | null) {
  const raw = field?.trim() ?? '';
  const fit = tailoringSize(raw) ?? tailoringSize(title) ?? tailoringSize(description ?? '');
  const fieldSize = parseSizeField(raw);
  // "Size: 44" beside "44L" repeats the US chest. An explicit "IT 44"
  // instead names a different size; never graft the 44L suffix onto it.
  const repeatedChest = fit?.us && /^\d{2}$/.test(raw) && Number(raw) + 10 === Number(fit.eu);
  const eu = fieldSize && /\d/.test(raw) && !repeatedChest ? fieldSize
    : fit?.eu ?? parseExplicitEuSize(title) ?? fieldSize;
  return { eu, length: fit && fit.eu === eu ? fit.length : null };
}

function listingFields(
  product: ScrapedProduct, id: string, platformId: string, existing: StoredListing | null,
  rates: Record<string, number>, scopedGender: Gender | null,
) {
  const now = new Date().toISOString();
  const text = `${product.title} ${product.description || ''}`;
  const materials = extractMaterials(text);
  const color = detectColor(text);
  const price = parsePrice(product.priceText || '');
  const originalPrice = parsePrice(product.originalPriceText || '');
  const currentCents = price?.current ?? null;
  const currency = price?.currency || 'EUR';
  const originalCents = originalPrice?.current ?? currentCents;
  const images = product.images.filter(Boolean);
  const { eu: sizeEu, length: sizeLength } = listingFit(product.sizeField, product.title, product.description);
  // Card descriptions (ricardo, tutti) often state the length.
  const length = parseExplicitLength(text);
  const brand = normaliseBrand(product.brand);
  // A listing found in a men's-only search section is menswear unless it says otherwise.
  const gender = detectGender(product.title, product.url, brand) ?? scopedGender;
  const cut = cutFromLength(length) ?? detectCut(product.title);
  // Suits are their own garment category (is_coat stays 0 for them); the
  // tailoring length suffix (42L, 52 Long…) is kept beside the EU size.
  const garment = !isFabric(product.title) && classifySuit(product.title) === true && classifyCoat(product.title) !== true ? 'suit' : 'coat';

  const row: Record<string, unknown> = {
    id,
    platform_id: platformId,
    external_id: product.externalId,
    url: product.url,
    title: product.title,
    brand,
    description: product.description || null,
    gender,
    cut,
    color_primary: color.primary,
    color_hex: color.hex,
    is_black: color.isBlack ? 1 : 0,
    is_coat: (() => {
      if (garment === 'suit' || isFabric(product.title)) return 0;
      const coat = classifyCoat(product.title);
      return coat === null ? null : coat ? 1 : 0;
    })(),
    is_fabric: isFabric(product.title) ? 1 : 0,
    garment,
    size_length: sizeLength,
    size_eu: sizeEu,
    size_measured_length_cm: length,
    length_cm: length,
    price_original_cents: originalCents,
    price_current_cents: currentCents,
    price_currency: currency,
    price_chf_cents: toChfCents(currentCents, currency, rates),
    discount_pct: originalCents && currentCents && originalCents > currentCents
      ? Math.round(((originalCents - currentCents) / originalCents) * 100)
      : 0,
    condition: product.condition || null,
    image_urls: JSON.stringify(images),
    thumbnail_url: images[0] || null,
    seller_location: product.sellerLocation || null,
    ships_to: '[]',
    listed_at: product.listedAt || now,
    scraped_at: now,
    last_seen_at: now,
    is_active: product.available === false ? 0 : 1,
    ...(product.available !== undefined ? { is_sold: product.available ? 0 : 1, enriched_at: now } : {}),
    color_score: color.isBlack ? 0 : 1,
  };
  for (const key of MATERIAL_KEYS) row[`material_${key}_pct`] = materials[key] ?? 0;

  if (existing) {
    // Seeing the card again proves the listing is still up; it must not
    // overwrite facts read from the detail page with thinner card guesses.
    delete row.listed_at;
    if (!currentCents) {
      for (const k of ['price_current_cents', 'price_original_cents', 'price_chf_cents', 'price_currency', 'discount_pct']) delete row[k];
    }
    if (existing.enriched_at && product.available === undefined) {
      // Detail-page facts win; the card only fills fields the page left empty.
      const fillable: Record<string, string[]> = {
        brand: ['brand'],
        description: ['description'],
        size_eu: ['size_eu'],
        size_length: ['size_length'],
        length_cm: ['length_cm', 'size_measured_length_cm'],
        condition: ['condition'],
        seller_location: ['seller_location'],
        color_primary: ['color_primary', 'color_hex', 'is_black', 'color_score'],
        image_urls: ['image_urls'],
        thumbnail_url: ['thumbnail_url'],
      };
      for (const [stored, keys] of Object.entries(fillable)) {
        const gap = existing[stored] === null || existing[stored] === undefined || existing[stored] === '[]';
        if (!gap || row[keys[0]] === null || row[keys[0]] === undefined) for (const key of keys) delete row[key];
      }
      // A card is a partial view. A changed cover requires a new detail read.
      if (images[0] && existing.thumbnail_url && images[0] !== existing.thumbnail_url
        && !parseStoredPhotos(String(existing.image_urls)).some(url => photoIdentity(url) === photoIdentity(images[0]))) {
        row.image_urls = JSON.stringify(images);
        row.thumbnail_url = images[0];
        row.enriched_at = null;
        row.enrich_queued_at = null;
      }
      delete row.title;
      delete row.is_coat;
      delete row.garment;
      for (const key of MATERIAL_KEYS) delete row[`material_${key}_pct`];
      // Gender/cut from the card only fill gaps; they never erase detail-page facts.
      if (gender === null || existing.gender) delete row.gender;
      if (cut === null || existing.cut) delete row.cut;
      if (existing.size_eu && existing.size_eu !== sizeEu) delete row.size_length;
      if (existing.is_sold) delete row.is_active;
    } else {
      if (product.available === undefined) {
        for (const key of Object.keys(row)) if (row[key] === null) delete row[key];
        if (sizeEu && sizeEu !== existing.size_eu && !sizeLength) row.size_length = null;
      }
      if (images.length === 0 && product.available === undefined) delete row.image_urls;
    }
  }

  updateEvidence(existing, row, existing?.enriched_at && product.available === undefined ? null : product.sizeField,
    product.source ?? (product.available === undefined ? 'card' : 'inventory'));
  return row;
}

async function scrapeDetailListing(
  env: Env,
  platform: PlatformRow,
  productUrl: string,
  rates: Record<string, number>,
): Promise<'new' | 'updated'> {
  const url = new URL(productUrl);
  const expectedHost = new URL(platform.base_url).hostname.replace(/^www\./, '');
  if (url.protocol !== 'https:' || url.hostname.replace(/^www\./, '') !== expectedHost) {
    throw new Error(`Detail URL does not belong to ${platform.name}`);
  }
  url.search = '';
  url.hash = '';
  // Give the detail reader an inactive row with no inferred size or set.
  // A URL slug can contradict the seller, and must never consume an alert key.
  const externalId = externalIdFromUrl(url, platform.id);
  const productId = generateProductId(platform.id, externalId);
  const result = await env.DB.prepare(`INSERT INTO products (id, platform_id, external_id, url, title, is_active)
    VALUES (?, ?, ?, ?, 'Listing pending detail', 0) ON CONFLICT(id) DO NOTHING`)
    .bind(productId, platform.id, externalId, url.toString()).run();
  await enrichProduct(env, productId, { throwOnFailure: true, rates, manual: true });
  return result.meta.changes ? 'new' : 'updated';
}

interface DetailPage {
  text: string;
  html: string;
  jsonLd: string[];
}

/** Use the listing's own structured offer, never a related item or a search snippet. */
export function structuredDetail(
  row: ProductForEnrichment & Record<string, unknown>, blocks: string[], gallery: string[], size: string,
): ScrapedProduct | null {
  const listing = new URL(row.url);
  const products = blocks.flatMap(block => {
    try {
      const root = JSON.parse(block);
      return [root?.['@graph'] ?? root].flat().filter(p => p?.['@type'] === 'Product');
    } catch { return []; }
  });
  const matching = products.filter(p => {
    const links = [p.url, ...[p.offers].flat().map(o => o?.url)].filter(Boolean);
    if (!links.length) return products.length === 1 && p.name?.trim?.().toLowerCase() === row.title.trim().toLowerCase();
    return links.every(link => {
      try {
        const url = new URL(link, listing);
        return url.origin === listing.origin && (url.pathname === listing.pathname ||
          (row.platform_id === 'vinted' && url.pathname.match(/^\/items\/(\d+)\b/)?.[1] === row.external_id));
      } catch { return false; }
    });
  });
  if (matching.length !== 1) return null;
  const p = matching[0];
  const offers = [p.offers].flat();
  if (offers.length !== 1 || typeof p.name !== 'string' || !p.name.trim()) return null;
  const offer = offers[0];
  const stock = String(offer?.availability ?? '').split('/').pop()!;
  if (!['InStock', 'OutOfStock', 'SoldOut', 'Discontinued'].includes(stock)) return null;
  const images = new Map<string, string>();
  for (const image of [...[p.image].flat(), ...gallery]) {
    const url = typeof image === 'string' ? image : image?.url;
    if (typeof url === 'string' && url.startsWith('https://')) images.set(photoIdentity(url), url);
  }
  const seller = sellerFacts(row);
  const sizeField = size.replace(/^(?:size|taille|talla|taglia|größe)\s*:?\s*/i, '') || p.size || seller.raw_size;
  const brand = p.brand?.name ?? (typeof p.brand === 'string' ? p.brand : seller.brand);
  return {
    source: 'detail', title: p.name, externalId: row.external_id, url: row.url,
    description: String(p.description || row.description || '').slice(0, 10000),
    brand: typeof brand === 'string' ? brand : null,
    priceText: /^(?:CHF|EUR|USD|GBP|JPY|AUD|CAD|SEK|NOK|DKK|PLN|CZK)$/.test(offer.priceCurrency) && Number(offer.price) > 0
      ? offer.priceCurrency + ' ' + offer.price : null,
    condition: row.condition as string | null, sellerLocation: row.seller_location as string | null,
    sizeField: sizeField ? String(sizeField) : null,
    images: images.size ? [...images.values()].slice(0, 16) : storedImages(row),
    available: stock === 'InStock',
  };
}

const BLOCK_PATTERN = /you are rate limited|too many requests|access denied|verify (?:that )?you are (?:a )?human|are you a robot|captcha|just a moment\.\.\.|unusual traffic|request blocked|attention required/i;

/** Short pages that look like a block notice are never treated as listing content. */
export function isBlockedPage(text: string): boolean {
  const compact = text.replace(/\s+/g, ' ').trim();
  return compact.length < 300 || (compact.length < 3000 && BLOCK_PATTERN.test(compact));
}

const REMOVED_PATTERN = /^(?:page not found|404\b|not found|oops|sorry,? (?:this|the) (?:page|item|listing)|this (?:page|item|listing) (?:doesn'?t|does not|no longer) exist|item (?:not found|unavailable|deleted)|listing (?:not found|removed|deleted))/i;

/** A deleted listing: the platform shows a 404 / "page not found" page. */
export function isRemovedPage(h1: string, text: string): boolean {
  if (h1 && REMOVED_PATTERN.test(h1.trim())) return true;
  const head = text.replace(/\s+/g, ' ').trim().slice(0, 400);
  return text.length < 4000 && /\b(?:page not found|404 error|this page (?:doesn'?t|does not) exist)\b/i.test(head);
}

async function fetchDetailPage(env: Env, url: string, engine: BrowserEngine = 'kitesurf'): Promise<DetailPage> {
  const response = await env.BROWSER.quickAction('scrape', {
    ...engineOption(engine),
    url,
    elements: [{ selector: 'body' }, { selector: 'script[type="application/ld+json"]' }],
    userAgent: USER_AGENT,
    viewport: { width: 1440, height: 1200 },
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 60000 },
    waitForTimeout: 2000,
    actionTimeout: 60000,
    bestAttempt: true,
    cacheTTL: 0,
  } as any);
  if (!response.ok) throw new Error(`Detail page HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const payload = await response.json<BrowserScrapeResponse>();
  const body = payload.result?.[0]?.results?.[0];
  if (!body?.text) throw new Error('Browser returned no detail-page text');
  if (isBlockedPage(body.text)) throw new BlockedError(body.text.slice(0, 120).replace(/\s+/g, ' '));
  // Recommendations below the listing are not facts about this product.
  const text = body.text.split(/\n(?:You may also like|Similar items|Shop and sell safely|Grailed Purchase Protection\s*\n|More from this seller|Member's items)/i)[0];
  const html = (body.html || '').split(/(?:>\s*(?:You may also like|Similar items|More from this seller|Member's items|Related products|Recommendations|Articles similaires|Das könnte dir auch gefallen)\b|<product-recommendations\b|data-testid=["'](?:similar-items|recommended))/i)[0];
  const jsonLd = (payload.result?.[1]?.results ?? []).map(block => block.text || block.html);
  return { text, html, jsonLd };
}

interface ProductForEnrichment {
  id: string;
  enriched_at: string | null;
  gallery_version: number;
  platform_id: string;
  url: string;
  title: string;
  external_id: string;
  price_chf_cents: number | null;
  is_sold: number;
  price_current_cents: number | null;
  last_seen_at: string | null;
  is_coat: number | null;
  gender: string | null;
  cut: string | null;
  length_cm: number | null;
  is_black: number;
  color_primary: string | null;
  image_urls: string | null;
  thumbnail_url: string | null;
  stored_photos: string | null;
}

/**
 * Reads one product's detail page and fills in what the search card could not
 * tell: composition, size, length, colour, whether it is a coat, sold status.
 * Regex parsers handle explicit labelled facts; Workers AI reads the rest.
 */
export async function enrichProduct(
  env: Env,
  productId: string,
  options: { throwOnFailure?: boolean; rates?: Record<string, number>; manual?: boolean } = {},
): Promise<void> {
  if (env.LOCAL_MODE) throw new Error('Cloud browser is disabled in local mode');
  const product = await env.DB.prepare(`SELECT p.*, EXISTS (
    SELECT 1 FROM saved_products s WHERE s.product_id=p.id) AS saved
    FROM products p WHERE p.id = ?`)
    .bind(productId)
    .first<ProductForEnrichment & Record<string, unknown>>();
  if (!product) return;
  const now = new Date().toISOString();

  if (product.saved && !options.manual && product.enriched_at && product.enriched_at > savedCutoff()) return;

  // A card can replace the gallery during the browser visit or inference.
  // Commit every kind of detail response against the original version before
  // recording a price, clearing the retry budget or notifying the owner.
  const saveDetail = async (updates: Record<string, unknown>) => {
    const keys = Object.keys(updates).filter(key => key !== 'id');
    const result = await env.DB.prepare(`UPDATE products SET ${keys.map(key => `${key} = ?`).join(', ')}
      WHERE id = ? AND gallery_version = ?`)
      .bind(...keys.map(key => updates[key]), productId, product.gallery_version).run();
    if (!result.meta.changes) return;
    if (product.saved) await env.DB.prepare(`DELETE FROM discovery_attempts
      WHERE product_id = ? AND kind = 'saved' AND gallery_version = ?`).bind(productId, product.gallery_version).run();
    if (typeof updates.price_current_cents === 'number') {
      await recordPrice(env, productId, updates.price_current_cents, String(updates.price_currency));
    }
    await evaluateProductAlerts(env, productId, product.price_chf_cents, Boolean(product.is_sold));
  };

  // Every visit goes through the platform's governor (spacing + pause after a
  // block). A paused or blocked platform leaves the listing un-enriched; the
  // next maintenance run queues it again.
  let page: DetailPage;
  try {
    const detail = await withPlatformSlot(env, product.platform_id, async () => {
      // A paused platform never enters this callback and costs no attempt.
      if (product.saved && !options.manual && !await reserveAttempt(env, productId, product.gallery_version, 'saved')) return null;
      return withEngines(product.platform_id, engine => fetchDetailPage(env, product.url, engine));
    });
    if (!detail) return;
    page = detail;
    track(env, 'page_read', product.platform_id, { productId });
  } catch (error) {
    if (error instanceof PlatformPausedError) {
      track(env, 'page_skipped', product.platform_id, { productId, note: error.reason });
    } else if (error instanceof BlockedError) {
      track(env, 'blocked', product.platform_id, { productId, note: error.message });
      console.warn(`Blocked by ${product.platform_id} on ${productId}: ${error.message}`);
    } else {
      track(env, 'page_error', product.platform_id, { productId, note: errorMessage(error) });
      // An attempted read is not evidence of inventory. The lease paces retries.
      await env.DB.prepare('UPDATE products SET enrich_queued_at = ? WHERE id = ? AND gallery_version = ?')
        .bind(now, productId, product.gallery_version).run();
      console.warn(`Enrich ${productId} failed: ${errorMessage(error)}`);
    }
    if (options.throwOnFailure) throw error;
    return;
  }

  const rates = options.rates ?? await getRatesToChf(env);
  const { text, html } = page;
  const platformId = product.platform_id;
  const h1 = cleanText(extractTag(html, 'h1'));

  // A deleted listing shows a 404 page: mark it gone, keep its facts and title.
  if (isRemovedPage(h1, text)) {
    track(env, 'removed', product.platform_id, { productId });
    return saveDetail({ is_active: 0, is_sold: 1, enriched_at: now, scraped_at: now });
  }

  // Some pages put a category ("Coats for Men") in the h1; keep the card title then.
  const heading = h1 && !/^(?:(?:men'?s|women'?s)\s+)?(?:coats?|jackets?|outerwear|clothing)(?:\s+for\s+(?:men|women))?$/i.test(h1) ? h1 : '';
  const title = heading || product.title;
  // Use the same public stock and garment evidence as the free scanner.
  // One browser visit; no text-model request for a structured Vinted offer.
  if (platformId === 'vinted' && page.jsonLd.length) {
    const size = cleanText(extractByAttribute(html, 'data-testid', 'item-attributes-size'));
    const detail = structuredDetail(product, page.jsonLd, extractDetailImages(html, product.external_id, platformId, heading), size);
    if (detail) {
      return saveDetail(listingFields(detail, productId, platformId, product, rates, product.gender as Gender | null));
    }
  }
  const images = extractDetailImages(html, product.external_id, platformId, heading);
  const hasFields = /(?:^|\n)\s*(?:description|brand|designer|condition|taglia|taille|size|grösse|material)\s*[:\n]/i.test(text);
  if ((!heading && !images.length) || (!hasFields && !images.length)) throw new Error('No listing details found');
  const facts = await extractListingFacts(env, title, text, productId);

  const updates: Record<string, unknown> = { scraped_at: now, enriched_at: now };

  // Brand
  const breadcrumbBrand = platformId === 'sanpetuna' ? text.match(/HOME\s*\/\s*([^\n/]+)\s*\/\s*COAT/i)?.[1]?.trim() : null;
  const brand = normaliseBrand(breadcrumbBrand || labeledValue(text, 'Designer|Brand'));
  if (brand) updates.brand = brand;
  if (heading) updates.title = brand && !heading.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${heading}` : heading;

  // Garment type: AI decides; the title heuristic is the fallback.
  const titleCoat = classifyCoat(String(updates.title ?? product.title));
  const isCoat = facts?.is_coat ?? titleCoat;
  if (isCoat !== null) updates.is_coat = isCoat ? 1 : 0;
  if (classifySuit(title) === true && titleCoat !== true) {
    updates.garment = 'suit';
    updates.is_coat = 0;
  }

  // Composition: labelled "Composition: …" first, then the AI, then the description.
  const description = text.match(/\bDESCRIPTION\b\s*([\s\S]*?)(?:\bRead more\b|\bDETAILS\b|$)/i)?.[1]?.trim() || null;
  const labelledComposition = labeledValue(text, 'Material|Materials|Composition|Fabric');
  const aiComposition = facts?.composition.length ? compositionToText(facts.composition) : '';
  const compositionSource = labelledComposition || aiComposition || description || '';
  const trimOnly = !labelledComposition && !aiComposition && /cashmere[-\s]*lined|cashmere[^.\n]*(?:collar|trim|lining)/i.test(text);
  if (compositionSource) {
    const materials = extractMaterials(`${compositionSource} ${updates.title ?? product.title}`);
    if (Object.keys(materials).length > 0) {
      for (const key of MATERIAL_KEYS) updates[`material_${key}_pct`] = materials[key] ?? 0;
    }
  }
  if (trimOnly) updates.material_cashmere_pct = 0;
  setIfText(updates, 'description', description);

  // Colour
  const colourText = labeledValue(text, 'Color|Colour') || facts?.color || null;
  if (colourText) {
    const colour = detectColor(colourText);
    updates.color_primary = colour.primary ?? colourText.slice(0, 40);
    updates.color_hex = colour.hex;
    updates.is_black = colour.isBlack ? 1 : 0;
    updates.color_score = colour.isBlack ? 0 : 1;
  }

  // Size: explicit labelled size on the page, else the AI's EU size.
  const labelledSize = labeledValue(text, 'Size(?![ \\t]+(?:Type|Guide|Chart)\\b)|Taille|Taglia|Größe');
  const suitListing = (updates.garment ?? product.garment) === 'suit' || classifySuit(title + ' ' + description) === true;
  const fit = listingFit(labelledSize, title, description);
  const size = fit.eu ?? parseExplicitEuSize(suitListing ? title + ' ' + (description ?? '') : text.slice(0, 3000))
    ?? (suitListing ? null : validEuSize(facts?.size_eu));
  if (size) updates.size_eu = size;
  if (fit.length) updates.size_length = fit.length;
  else if (size && (labelledSize || size !== product.size_eu)) updates.size_length = null;

  // Length: explicit measurement only.
  const length = parseExplicitLength(text) ?? (suitListing ? null : validLength(facts?.length_cm));
  if (length !== null) {
    updates.length_cm = length;
    updates.size_measured_length_cm = length;
  }

  // Who it is for and how long it is cut. A measured length beats words.
  const finalTitle = String(updates.title ?? product.title);
  const gender = detectGender(finalTitle, product.url, (updates.brand as string | undefined) ?? null) ?? facts?.gender ?? null;
  if (gender) updates.gender = gender;
  const cut = cutFromLength(length) ?? detectCut(finalTitle) ?? facts?.cut ?? null;
  if (cut) updates.cut = cut;

  setIfText(updates, 'condition', labeledValue(text, 'Condition') || facts?.condition);
  setIfText(updates, 'seller_location', labeledValue(text, 'Location')?.split(', from the seller')[0]);

  // Availability
  // The AI's "sold" only counts when the page actually talks about availability.
  const unavailable = /(?:^|\n)\s*Removed!|\bSold at\b|\bno longer available\b|\bVariant sold out or unavailable\b|\bSold out\b|\bThis item (?:is|has been) sold\b/i.test(text)
    || (facts?.sold === true && /\b(?:sold|reserved|unavailable|removed|verkauft|vendu|venduto)\b/i.test(text));
  // A readable description alone does not establish availability. Never
  // reopen a retired item or promote it to checked inventory on that basis.
  const inStock = /(?:^|\n)\s*(?:in stock|buy now|add to (?:cart|bag|basket)|place bid|sofort kaufen|jetzt kaufen|acheter maintenant|ajouter au panier|compra ora)\s*(?:\n|$)/i.test(text)
    && !(platformId === 'vinted' && page.jsonLd.some(block => /"Product"/.test(block)));
  if (unavailable || inStock) {
    updates.is_sold = unavailable ? 1 : 0;
    updates.is_active = unavailable ? 0 : 1;
  }

  // Price. Search cards carry a clearly labelled price and refresh it on every
  // scrape, so a recent card price always wins: generic "last number on the
  // page" parsing picked up shipping costs and other listings' prices
  // (Grailed $1,020 coats stored as $23, 01.12.2026). The page price is only
  // used when no recent card price exists (URL-added listings, saved coats that
  // dropped out of searches), and then the AI's reading of it comes first.
  const cardPriceFresh = product.price_current_cents !== null
    && product.last_seen_at !== null
    && Date.now() - new Date(product.last_seen_at).getTime() < CARD_PRICE_FRESH_DAYS * 86400_000;
  if (!cardPriceFresh) {
    const aiPrice = facts?.price_text ? parsePrice(facts.price_text) : null;
    const original = facts?.original_price_text ? parsePrice(facts.original_price_text) : null;
    // Sanpetuna (no search cards) keeps its page parser: the first price near the top.
    const sanpetunaPrice = platformId === 'sanpetuna'
      ? parsePrice(text.slice(0, 2200).match(/(?:(?:CHF|EUR|USD|GBP)\s*\d[\d\s,.']*|\d[\d\s,.']*\s*(?:CHF|EUR|USD|GBP)|[$€£]\s*\d[\d,.]*)/i)?.[0] || '')
      : null;
    const current = sanpetunaPrice ?? aiPrice;
    if (current) {
      updates.price_current_cents = current.current;
      updates.price_currency = current.currency;
      updates.price_chf_cents = toChfCents(current.current, current.currency, rates);
      updates.price_original_cents = original && original.currency === current.currency && original.current > current.current
        ? original.current
        : current.current;
      updates.discount_pct = updates.price_original_cents !== current.current
        ? Math.round(((Number(updates.price_original_cents) - current.current) / Number(updates.price_original_cents)) * 100)
        : 0;
    }
  }

  if (images.length > 0) {
    updates.image_urls = JSON.stringify(images);
    updates.thumbnail_url = images[0];
  }

  // Invalidate superseded evidence before deciding whether the new gallery
  // merits inspection, so its own fresh verdict survives the write.
  updateEvidence(product, updates, labelledSize, inStock || unavailable ? 'detail' : 'unverified');

  // Photo check: only for listings that still look like a match, and only to
  // catch short garments / fill a missing colour (see cutFromVisual).
  const merged = <T>(key: string, stored: T): T => (key in updates ? updates[key] as T : stored);
  const stillCandidate = !unavailable && !suitListing && merged<number | null>('is_coat', product.is_coat) !== 0
    && merged<string | null>('gender', product.gender) !== 'women'
    && merged<string | null>('cut', product.cut) !== 'short'
    && merged<number | null>('length_cm', product.length_cm) === null
    && !merged<number>('is_black', product.is_black);
  if (stillCandidate) {
    const photoUrls = images.length > 0 ? images : storedImages(product);
    // A candidate's photos are kept in R2 (thumbnails survive expiry/hotlink blocks).
    let stored = updates.image_urls && product.image_urls !== updates.image_urls ? [] : parseStoredPhotos(product.stored_photos);
    if (!updates.image_urls && stored.length === 0 && photoUrls.length > 0) stored = await storePhotos(env, productId, photoUrls, product.gallery_version);
    const preloaded = stored.length > 0 ? await storedPhotoDataUris(env, stored).catch(() => []) : [];
    const visual = photoUrls.length > 0 || preloaded.length > 0
      ? await visualCheck(env, photoUrls, String(updates.title ?? product.title), productId, preloaded)
      : null;
    if (visual) {
      updates.visual_facts = JSON.stringify(visual);
      updates.visual_checked_at = now;
      track(env, 'visual_check', platformId, { productId, note: visual.length_class ?? '' });
      if (cutFromVisual(visual) === 'short') {
        updates.cut = 'short';
        track(env, 'visual_short', platformId, { productId, note: visual.garment_type ?? '' });
      }
      if (isBookPhoto(visual)) {
        // The photos show a book about coats, not a coat.
        updates.is_coat = 0;
        updates.cut = 'short';
        track(env, 'visual_book', platformId, { productId, note: visual.garment_type ?? '' });
      }
      if (!merged<string | null>('color_primary', product.color_primary) && visual.color) {
        const colour = detectColor(visual.color);
        updates.color_primary = colour.primary ?? visual.color;
        updates.color_hex = colour.hex;
        updates.is_black = colour.isBlack ? 1 : 0;
        updates.color_score = colour.isBlack ? 0 : 1;
      }
    }
  }

  await saveDetail(updates);
}

function storedImages(product: Pick<ProductForEnrichment, 'image_urls' | 'thumbnail_url'>): string[] {
  try {
    const parsed = JSON.parse(product.image_urls || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) return parsed.map(String);
  } catch {
    // fall through
  }
  return product.thumbnail_url ? [product.thumbnail_url] : [];
}

function labeledValue(text: string, labels: string): string | null {
  const match = text.match(new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*:?[ \\t]*([^\\n]+)`, 'i'));
  const value = match?.[1]?.replace(/^\s*[|:]\s*/, '').replace(/(?:Sizing guide|More info|How we grade)$/i, '').trim();
  return value || null;
}

function extractDetailImages(html: string, externalId: string, platformId: string, heading: string): string[] {
  const urls = new Set<string>();
  const sanpetunaFallback: string[] = [];
  for (const match of html.matchAll(/<img[^>]*>/gi)) {
    const tag = match[0];
    const rawUrl = decodeEntities(tag.match(/\b(?:src|data-src)=["']([^"']+)["']/i)?.[1] || '');
    const url = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    if (!/^https?:\/\//.test(url)) continue;
    if (platformId === 'vestiaire') {
      if (url.includes('images.vestiairecollective.com') && url.includes(externalId)) urls.add(url);
    } else if (platformId === 'vinted' && /^https:\/\/images\d*\.vinted\.net\//.test(url)) {
      // Avatars and recommended items use the same CDN as listing photos.
      if (/data-testid=["']item-photo-\d+/i.test(tag)) urls.add(url);
    } else if (platformId === 'grailed' && url.includes('media-assets.grailed.com')) {
      urls.add(url);
    } else if (platformId === 'ricardo' && url.includes('img.ricardostatic.ch/images/')) {
      urls.add(url.replace(/\/t_\d+\//, '/t_1000/'));
    } else if (platformId === 'tutti' && /c\.tutti\.ch\/(?:images|big|thumbnail)\//.test(url)) {
      urls.add(url.replace('/thumbnail/', '/big/'));
    } else if (platformId === 'ebay' && url.includes('i.ebayimg.com')) {
      urls.add(url);
    } else if (platformId === 'sanpetuna' && url.includes('/cdn/shop/')) {
      const alt = decodeEntities(tag.match(/\balt=["']([^"']*)["']/i)?.[1] || '');
      if (heading && alt.toLowerCase().includes(heading.toLowerCase())) urls.add(url);
      if (!/(?:menu-|logo|image-generations|winter-edit|journal)/i.test(url)) {
        sanpetunaFallback.push(url);
      }
    }
    if (urls.size >= 12) break;
  }
  if (platformId === 'sanpetuna' && urls.size === 0) {
    return [...new Set(sanpetunaFallback)].slice(0, 12);
  }
  if (platformId === 'ebay' && urls.size === 0) {
    const og = html.match(/property=["']og:image["']\s+content=["']([^"']+)["']/i)?.[1];
    if (og) urls.add(decodeEntities(og));
  }
  return [...urls];
}

function setIfText(target: Record<string, unknown>, key: string, value: unknown): void {
  if (typeof value === 'string' && value.trim()) target[key] = value.trim().slice(0, 10000);
}

async function finishJob(
  env: Env,
  jobId: string,
  status: 'completed' | 'failed',
  found: number,
  added: number,
  updated: number,
  errors: string[],
  startedAt: number,
): Promise<void> {
  await env.DB.prepare(`UPDATE scrape_jobs SET status = ?, products_found = ?, products_new = ?, products_updated = ?, error_message = ?, completed_at = ?, duration_ms = ? WHERE id = ?`)
    .bind(status, found, added, updated, errors.length ? errors.join('; ').slice(0, 12000) : null, new Date().toISOString(), Date.now() - startedAt, jobId)
    .run();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
