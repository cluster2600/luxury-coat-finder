import type { Env, ScrapeQueueMessage } from '../types';
import { detectColor, extractMaterials, parsePrice } from '../utils/search';
import { generateProductId } from '../utils/format';

interface ScrapedProduct {
  externalId: string;
  url: string;
  title: string;
  brand?: string | null;
  description?: string | null;
  priceText?: string | null;
  originalPriceText?: string | null;
  condition?: string | null;
  sizeText?: string | null;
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

export function productIdFromUrl(platformId: string, productUrl: string): string {
  return generateProductId(platformId, externalIdFromUrl(new URL(productUrl), platformId));
}

export async function processScrapeQueue(message: ScrapeQueueMessage, env: Env): Promise<void> {
  const { jobId, platformId, searchQuery, maxPages = 1 } = message;
  const startedAt = Date.now();
  const errors: string[] = [];
  let products: ScrapedProduct[] = [];
  let productsFound = 0;
  let productsNew = 0;
  let productsUpdated = 0;

  try {
    await env.DB.prepare(`UPDATE scrape_jobs SET status = 'running', started_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), jobId)
      .run();

    const platform = await env.DB.prepare('SELECT * FROM platforms WHERE id = ? AND is_active = 1')
      .bind(platformId)
      .first<PlatformRow>();
    if (!platform) throw new Error(`Platform ${platformId} not found or inactive`);

    const detailUrl = typeof message.searchParams?.productUrl === 'string' ? message.searchParams.productUrl : null;
    if (detailUrl) {
      const result = await scrapeDetailListing(env, platform, detailUrl);
      productsFound = 1;
      if (result === 'new') productsNew = 1;
      else productsUpdated = 1;
      await finishJob(env, jobId, 'completed', productsFound, productsNew, productsUpdated, errors, startedAt);
      return;
    }

    const selector = platform.selector_config ? JSON.parse(platform.selector_config) : {};
    if (!selector.productCard) throw new Error(`Platform ${platformId} has no product-card selector`);

    // Browser Rendering renders JavaScript and returns the actual matched cards.
    // Cap work per job so a scheduled batch cannot hold a queue consumer open indefinitely.
    const pageCount = Math.max(1, Math.min(maxPages, 2));
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const url = buildSearchUrl(platform, searchQuery, pageNumber);
      try {
        const cards = await scrapeCards(env, url, selector.productCard);
        if (cards.length === 0) {
          const fallback = await extractListingsWithAi(env, url, platform);
          products.push(...fallback.products);
          if (fallback.products.length === 0) {
            errors.push(`Page ${pageNumber}: no listings found (${fallback.diagnostic})`);
            break;
          }
        } else {
          for (const card of cards) {
            const product = parseListingCard(card, platform);
            if (product) products.push(product);
          }
        }
      } catch (error) {
        errors.push(`Page ${pageNumber}: ${errorMessage(error)}`);
        break;
      }
    }

    products = dedupeProducts(products).filter(product => !isPlaceholderListing(product));

    for (const product of products) {
      try {
        const result = await saveProduct(product, platformId, env);
        if (result === 'new') productsNew++;
        if (result === 'updated') productsUpdated++;
      } catch (error) {
        errors.push(`Save ${product.externalId}: ${errorMessage(error)}`);
      }
    }

    // Search cards normally omit measurements. Enrich a bounded number of relevant
    // candidates from their real detail pages; unknown values stay NULL and are
    // therefore excluded by strict size/length searches.
    const candidates = products
      .filter(product => hasTargetMaterial(product.title) && !detectColor(product.title).isBlack)
      .sort((a, b) => {
        const aSize = parseExplicitEuSize(a.sizeText || a.title) === '52' ? 1 : 0;
        const bSize = parseExplicitEuSize(b.sizeText || b.title) === '52' ? 1 : 0;
        const aLength = parseExplicitLength(a.title) !== null ? 1 : 0;
        const bLength = parseExplicitLength(b.title) !== null ? 1 : 0;
        return (bSize + bLength) - (aSize + aLength);
      })
      .slice(0, 6);
    for (const product of candidates) {
      try {
        await enrichFromDetailPage(product, platformId, env);
      } catch (error) {
        errors.push(`Detail ${product.externalId}: ${errorMessage(error)}`);
      }
    }

    await finishJob(env, jobId, 'completed', products.length, productsNew, productsUpdated, errors, startedAt);
  } catch (error) {
    errors.push(errorMessage(error));
    await finishJob(env, jobId, 'failed', products.length, productsNew, productsUpdated, errors, startedAt);
  }
}

async function scrapeCards(env: Env, url: string, selector: string): Promise<BrowserElement[]> {
  const response = await env.BROWSER.quickAction('scrape', {
    browser: 'kitesurf',
    url,
    elements: [{ selector }],
    userAgent: USER_AGENT,
    viewport: { width: 1440, height: 1200 },
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 60000 },
    waitForSelector: { selector, timeout: 30000 },
    waitForTimeout: 1500,
    actionTimeout: 60000,
    bestAttempt: true,
    cacheTTL: 0,
  });

  if (!response.ok) {
    const body = (await response.text()).slice(0, 500);
    throw new Error(`Browser Rendering HTTP ${response.status}: ${body}`);
  }
  const payload = await response.json<BrowserScrapeResponse>();
  return payload.result?.[0]?.results ?? [];
}

async function extractListingsWithAi(
  env: Env,
  url: string,
  platform: PlatformRow,
): Promise<{ products: ScrapedProduct[]; diagnostic: string }> {
  const response = await env.BROWSER.quickAction('json', {
    browser: 'kitesurf',
    url,
    prompt: `Extract the actual second-hand product listings from this search-results page. Return one JSON object with keys page_title, page_excerpt, products. page_excerpt is a short factual description of what the page displays if no products are present. products is an array of objects with exactly these keys: title, brand, url, price_text, original_price_text, size_text, condition, image_url, seller_location. Include only real individual listings, never navigation links, recommendations, or invented products. Keep each listing's real product URL and full title. Use null for unknown values and an empty products array when there are no listings.`,
    userAgent: USER_AGENT,
    viewport: { width: 1440, height: 1200 },
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 60000 },
    waitForTimeout: 2000,
    actionTimeout: 60000,
    bestAttempt: true,
    cacheTTL: 0,
  });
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
        sizeText: listing.size_text || listing.title,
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

function buildSearchUrl(platform: PlatformRow, query: string, page: number): string {
  const url = new URL(platform.search_url_template.replace('{query}', encodeURIComponent(query)));
  if (page > 1) url.searchParams.set(platform.id === 'ebay' ? '_pgn' : 'page', String(page));
  if (platform.id === 'ebay') url.searchParams.set('_ipg', '60');
  return url.toString();
}

function parseListingCard(card: BrowserElement, platform: PlatformRow): ScrapedProduct | null {
  const html = card.html;
  let title = '';
  let brand: string | null = null;
  let priceText = '';
  let originalPriceText = '';
  let condition = '';
  let sizeText = '';
  let sellerLocation = '';
  let href = attribute(card, 'href') || extractHref(html);

  if (platform.id === 'vestiaire') {
    brand = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__brand'));
    const name = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__name'));
    title = [brand, name].filter(Boolean).join(' ');
    priceText = cleanText(
      extractByAttribute(html, 'data-cy', 'productCard__text__price__discount') ||
      extractByAttribute(html, 'data-cy', 'productCard__price'),
    );
    sizeText = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__size'));
    sellerLocation = cleanText(extractByAttribute(html, 'data-cy', 'productCard__text__location'));
  } else if (platform.id === 'grailed') {
    brand = cleanText(extractClassPrefix(html, 'UserItem_designer__'));
    const name = cleanText(extractClassPrefix(html, 'UserItem_title__'));
    title = [brand, name].filter(Boolean).join(' ');
    sizeText = cleanText(extractClassPrefix(html, 'UserItem_size__'));
    priceText = cleanText(extractByAttribute(html, 'data-testid', 'Current'));
    originalPriceText = cleanText(extractByAttribute(html, 'data-testid', 'Original'));
  } else if (platform.id === 'vinted') {
    // The visible title is frequently just the brand. Vinted's image alt text
    // contains the complete listing title followed by structured metadata.
    const alt = extractImageAlt(html);
    title = cleanText(alt.split(/,\s*(?:Brand|Condition|Size):/i)[0])
      || cleanText(extractAttributeEnding(html, 'data-testid', '--description-title'));
    brand = cleanText(alt.match(/,\s*Brand:\s*([^,]+)/i)?.[1] || '') || null;
    priceText = cleanText(extractAttributeEnding(html, 'data-testid', '--price-text'));
    sizeText = cleanText(extractAttributeEnding(html, 'data-testid', '--description-subtitle'));
    condition = sizeText.split('·').slice(1).join('·').trim();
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
    url = new URL(decodeEntities(href), platform.base_url);
  } catch {
    return null;
  }
  url.hash = '';
  // Tracking parameters do not identify a different product.
  url.search = '';

  const externalId = externalIdFromUrl(url, platform.id);
  const image = extractImage(html);
  return {
    externalId,
    url: url.toString(),
    title,
    brand,
    priceText,
    originalPriceText,
    condition,
    sizeText: sizeText || title,
    images: image ? [image] : [],
    sellerLocation,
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

function extractClassPrefix(html: string, prefix: string): string {
  const match = html.match(new RegExp(`<([a-z0-9]+)[^>]*class=["'][^"']*${escapeRegExp(prefix)}[^"']*["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
  return match?.[2] ?? '';
}

function extractAttributeEnding(html: string, attribute: string, ending: string): string {
  const match = html.match(new RegExp(`<([a-z0-9]+)[^>]*${attribute}=["'][^"']*${escapeRegExp(ending)}["'][^>]*>([\\s\\S]*?)<\\/\\1>`, 'i'));
  return match?.[2] ?? '';
}

function attribute(card: BrowserElement, name: string): string {
  return card.attributes?.find(attribute => attribute.name === name)?.value ?? '';
}

function extractTag(html: string, tag: string): string {
  return html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1] ?? '';
}

function extractPrice(html: string): string {
  return html.match(/(?:[$€£¥]\s*[\d,.]+|[\d,.]+\s*(?:EUR|USD|GBP))/i)?.[0] ?? '';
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
    if (seen.has(product.url)) return false;
    seen.add(product.url);
    return true;
  });
}

function hasTargetMaterial(text: string): boolean {
  const materials = extractMaterials(text);
  return Boolean(materials.cashmere || materials.alpaca || materials.camel_hair || materials.vicuna);
}

async function saveProduct(product: ScrapedProduct, platformId: string, env: Env): Promise<'new' | 'updated'> {
  const id = generateProductId(platformId, product.externalId);
  const now = new Date().toISOString();
  const existing = await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(id).first();
  const text = `${product.title} ${product.description || ''}`;
  const materials = extractMaterials(text);
  const color = detectColor(text);
  const price = parsePrice(product.priceText || '');
  const originalPrice = parsePrice(product.originalPriceText || '');
  const currentCents = price?.current ?? null;
  const originalCents = originalPrice?.current ?? currentCents;
  const images = product.images.filter(Boolean);

  const row: Record<string, unknown> = {
    id,
    platform_id: platformId,
    external_id: product.externalId,
    url: product.url,
    title: product.title,
    brand: product.brand || null,
    model: null,
    description: product.description || null,
    material_cashmere_pct: materials.cashmere || 0,
    material_alpaca_pct: materials.alpaca || 0,
    material_camel_hair_pct: materials.camel_hair || 0,
    material_vicuna_pct: materials.vicuna || 0,
    material_wool_pct: materials.wool || 0,
    material_silk_pct: materials.silk || 0,
    material_other: '[]',
    color_primary: color.primary,
    color_secondary: color.secondary,
    color_hex: color.hex,
    is_black: color.isBlack ? 1 : 0,
    size_eu: parseExplicitEuSize(product.sizeText || product.title),
    size_us: null,
    size_uk: null,
    size_it: null,
    size_fr: null,
    size_jp: null,
    size_measured_chest_cm: null,
    size_measured_waist_cm: null,
    size_measured_length_cm: parseExplicitLength(product.sizeText || product.title),
    size_measured_sleeve_cm: null,
    size_fit: null,
    length_cm: parseExplicitLength(product.sizeText || product.title),
    chest_cm: null,
    shoulder_cm: null,
    sleeve_cm: null,
    price_original_cents: originalCents,
    price_current_cents: currentCents,
    price_currency: price?.currency || 'EUR',
    discount_pct: originalCents && currentCents && originalCents > currentCents
      ? Math.round(((originalCents - currentCents) / originalCents) * 100)
      : 0,
    condition: product.condition || null,
    condition_notes: null,
    image_urls: JSON.stringify(images),
    thumbnail_url: images[0] || null,
    seller_location: product.sellerLocation || null,
    ships_to: '[]',
    shipping_cost_cents: null,
    ships_from: null,
    listed_at: product.listedAt || now,
    scraped_at: now,
    last_seen_at: now,
    is_active: 1,
    is_sold: 0,
    material_score: 0,
    size_score: 0,
    length_score: 0,
    color_score: color.isBlack ? 0 : 1,
    total_score: 0,
  };

  if (existing) {
    // A fresh card must not erase richer detail-page facts with NULL/zero values.
    for (const key of [
      'brand', 'description', 'color_primary', 'color_secondary', 'color_hex',
      'size_eu', 'length_cm', 'size_measured_length_cm', 'price_original_cents',
      'price_current_cents', 'condition', 'thumbnail_url', 'seller_location',
    ]) {
      if (row[key] === null) delete row[key];
    }
    for (const key of Object.keys(row)) {
      if (key.startsWith('material_') && key !== 'material_other' && row[key] === 0) delete row[key];
    }
    if (images.length === 0) delete row.image_urls;
  }

  const columns = Object.keys(row);
  const assignments = columns.filter(key => key !== 'id').map(key => `${key} = excluded.${key}`).join(', ');
  await env.DB.prepare(
    `INSERT INTO products (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})
     ON CONFLICT(id) DO UPDATE SET ${assignments}`,
  ).bind(...Object.values(row)).run();

  if (!existing && currentCents !== null) {
    await env.DB.prepare('INSERT INTO price_history (id, product_id, price_cents, currency, recorded_at) VALUES (?, ?, ?, ?, ?)')
      .bind(`price_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`, id, currentCents, price?.currency || 'EUR', now)
      .run();
  }
  return existing ? 'updated' : 'new';
}

async function scrapeDetailListing(env: Env, platform: PlatformRow, productUrl: string): Promise<'new' | 'updated'> {
  const url = new URL(productUrl);
  const expectedHosts: Record<string, string> = {
    vestiaire: 'vestiairecollective.com',
    vinted: 'vinted.com',
    grailed: 'grailed.com',
    sanpetuna: 'sanpetuna.com',
  };
  if (expectedHosts[platform.id] && !url.hostname.endsWith(expectedHosts[platform.id])) {
    throw new Error(`Detail URL does not belong to ${platform.name}`);
  }
  url.search = '';
  url.hash = '';
  const slug = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() || 'coat')
    .replace(/\.shtml$/i, '')
    .replace(/-\d+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  const product: ScrapedProduct = {
    externalId: externalIdFromUrl(url, platform.id),
    url: url.toString(),
    title: slug || 'Coat',
    sizeText: slug,
    images: [],
  };
  const result = await saveProduct(product, platform.id, env);
  try {
    await enrichFromDetailPage(product, platform.id, env);
  } catch (error) {
    await env.DB.prepare('UPDATE products SET is_active = 0 WHERE id = ?')
      .bind(generateProductId(platform.id, product.externalId))
      .run();
    throw error;
  }
  return result;
}

async function enrichFromDetailPage(product: ScrapedProduct, platformId: string, env: Env): Promise<void> {
  const response = await env.BROWSER.quickAction('scrape', {
    browser: 'kitesurf',
    url: product.url,
    elements: [{ selector: 'body' }],
    userAgent: USER_AGENT,
    viewport: { width: 1440, height: 1200 },
    gotoOptions: { waitUntil: 'domcontentloaded', timeout: 60000 },
    waitForTimeout: 2000,
    actionTimeout: 60000,
    bestAttempt: true,
    cacheTTL: 0,
  });
  if (!response.ok) throw new Error(`Kitesurf detail HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const payload = await response.json<BrowserScrapeResponse>();
  const body = payload.result?.[0]?.results?.[0];
  if (!body?.text) throw new Error('Kitesurf returned no detail-page text');

  // Recommendations below the listing are not facts about this product.
  const text = body.text.split(/\n(?:You may also like|Similar items|Shop and sell safely)/i)[0];
  const html = body.html || '';
  const materialText = labeledValue(text, 'Material|Composition');
  const breadcrumbBrand = platformId === 'sanpetuna' ? text.match(/HOME\s*\/\s*([^\n/]+)\s*\/\s*COAT/i)?.[1]?.trim() : null;
  const labelBrand = labeledValue(text, 'Designer|Brand');
  const headingForBrand = cleanText(extractTag(html, 'h1'));
  const headingIndex = headingForBrand ? text.indexOf(headingForBrand) : -1;
  const previousLine = headingIndex > 0
    ? text.slice(0, headingIndex).trim().split('\n').map(line => line.trim()).filter(Boolean).pop() || null
    : null;
  const previousLineBrand = previousLine
    && previousLine.length > 1
    && previousLine.length <= 60
    && !/^(?:S|SANPETUNA|Cart|Home|ZOOM|VIEW ALL)/i.test(previousLine)
    && !/\d|CHF|EUR|USD|\//.test(previousLine)
    ? previousLine
    : null;
  const brand = platformId === 'sanpetuna'
    ? breadcrumbBrand || previousLineBrand || (labelBrand && labelBrand.length > 1 ? labelBrand : null)
    : labelBrand;
  const heading = cleanText(extractTag(html, 'h1'));
  const titleColor = platformId === 'sanpetuna'
    ? heading.match(/^(Gray|Grey|Navy|Blue|Brown|Beige|Camel|Green|Red|Burgundy|Taupe|Off-White)\b/i)?.[1] || null
    : null;
  const color = labeledValue(text, 'Color|Colour') || titleColor;
  const condition = labeledValue(text, 'Condition');
  const location = labeledValue(text, 'Location');
  const description = text.match(/\bDESCRIPTION\b\s*([\s\S]*?)(?:\bRead more\b|\bDETAILS\b)/i)?.[1]?.trim() || null;
  const sizeMatch = text.match(/\b(\d{2}(?:\s*[-–]\s*\d{2})?)\s*(?:IT|FR|EU|DE)/i)
    || text.match(/(?:EU|IT|FR|DE)\s*(\d{2}(?:\s*[-–]\s*\d{2})?)/i);
  const size = validEuSize(sizeMatch?.[1]);
  const length = parseExplicitLength(text);
  const materials = extractMaterials(`${materialText}\n${description || ''}`);
  const onlyTrim = !materialText && /cashmere[-\s]*lined|cashmere[^.\n]*(?:collar|trim|lining)/i.test(text);
  const unavailable = /(?:^|\n)\s*Removed!|\bSold at\b|\bno longer available\b|\bVariant sold out or unavailable\b|\bSold out\b/i.test(text);
  const updates: Record<string, unknown> = {
    scraped_at: new Date().toISOString(),
    is_active: unavailable ? 0 : 1,
    is_sold: unavailable ? 1 : 0,
  };

  if (heading) updates.title = brand && !heading.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${heading}` : heading;
  if (platformId === 'sanpetuna') updates.brand = brand;
  else setIfText(updates, 'brand', brand);
  setIfText(updates, 'description', description);
  setIfText(updates, 'condition', condition);
  setIfText(updates, 'seller_location', location?.split(', from the seller')[0]);
  if (color) {
    updates.color_primary = color;
    updates.is_black = /\bblack\b/i.test(color) ? 1 : 0;
    updates.color_score = updates.is_black ? 0 : 1;
  }
  if (size) updates.size_eu = size;
  if (length !== null) {
    updates.length_cm = length;
    updates.size_measured_length_cm = length;
  }

  if (materialText) {
    for (const material of ['cashmere', 'alpaca', 'camel_hair', 'vicuna', 'wool', 'silk']) {
      updates[`material_${material}_pct`] = materials[material] || 0;
    }
  }
  if (onlyTrim) {
    updates.material_cashmere_pct = 0;
  }

  const priceSegment = text.match(/Listed by[\s\S]{0,600}?(?:Sizing guide|Add to Bag|DETAILS|Details)/i)?.[0]
    || (platformId === 'sanpetuna' ? text.slice(0, 2200) : '');
  const priceMatches = [...priceSegment.matchAll(/(?:(?:CHF|EUR|USD|GBP)\s*\d[\d\s,.]*|\d[\d\s,.]*\s*(?:CHF|EUR|USD|GBP)|[$€£]\s*\d[\d,.]*)/gi)];
  if (priceMatches.length > 0) {
    const current = parsePrice(platformId === 'sanpetuna' ? priceMatches[0][0] : priceMatches[priceMatches.length - 1][0]);
    const original = priceMatches.length > 1 ? parsePrice(priceMatches[0][0]) : null;
    if (current) {
      updates.price_current_cents = current.current;
      updates.price_currency = current.currency;
      updates.price_original_cents = original?.current || current.current;
      updates.discount_pct = original && original.current > current.current
        ? Math.round(((original.current - current.current) / original.current) * 100)
        : 0;
    }
  }

  const images = extractDetailImages(html, product, platformId, heading);
  if (images.length > 0) {
    updates.image_urls = JSON.stringify(images);
    updates.thumbnail_url = images[0];
  }

  const meaningfulFields = ['size_eu', 'length_cm', 'price_current_cents', 'brand', 'material_cashmere_pct'];
  if (!meaningfulFields.some(key => updates[key] !== undefined && updates[key] !== null)) {
    throw new Error(`No verifiable listing fields found: ${text.slice(0, 240)}`);
  }

  const keys = Object.keys(updates);
  await env.DB.prepare(`UPDATE products SET ${keys.map(key => `${key} = ?`).join(', ')} WHERE id = ?`)
    .bind(...Object.values(updates), generateProductId(platformId, product.externalId))
    .run();
}

function labeledValue(text: string, labels: string): string | null {
  const match = text.match(new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*:?\\s*([^\\n]+)`, 'i'));
  const value = match?.[1]?.replace(/^\s*[|:]\s*/, '').replace(/(?:Sizing guide|More info|How we grade)$/i, '').trim();
  return value || null;
}

function extractDetailImages(html: string, product: ScrapedProduct, platformId: string, heading: string): string[] {
  const urls = new Set<string>();
  const sanpetunaFallback: string[] = [];
  for (const match of html.matchAll(/<img[^>]*>/gi)) {
    const tag = match[0];
    const rawUrl = decodeEntities(tag.match(/\b(?:src|data-src)=["']([^"']+)["']/i)?.[1] || '');
    const url = rawUrl.startsWith('//') ? `https:${rawUrl}` : rawUrl;
    if (!/^https?:\/\//.test(url)) continue;
    if (platformId === 'vestiaire') {
      if (url.includes('images.vestiairecollective.com') && url.includes(product.externalId)) urls.add(url);
    } else if (platformId === 'vinted' && /images\d*\.vinted\.net/.test(url)) {
      urls.add(url);
    } else if (platformId === 'grailed' && url.includes('media-assets.grailed.com')) {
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
  return [...urls];
}

function parseExplicitEuSize(text: string): string | null {
  const match = text.match(/\b(?:size|taille|taglia|gr(?:ö|o)(?:sse|ße)|eu|it|fr|de)\s*[:.#-]?\s*(?:eu\s*)?(\d{2})\b/i)
    || text.match(/\b(\d{2})\s*(?:eu|it|fr|de)\b/i);
  return validEuSize(match?.[1]);
}

function parseExplicitLength(text: string): number | null {
  const match = text.match(/(?:back\s*length|body\s*length|length|länge|longueur|lunghezza)\s*[:.-]?\s*(\d{2,3}(?:[.,]\d+)?)\s*(cm|centimetres?|centimeters?|inches?|in\.?|")/i)
    || text.match(/\b(\d{2,3}(?:[.,]\d+)?)\s*(cm|centimetres?|centimeters?)\s*(?:back\s*)?(?:length|long)\b/i);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  const unit = match[2].toLowerCase();
  return validLength(/^(?:in|inches|")/.test(unit) ? value * 2.54 : value);
}

function validEuSize(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  const range = text.match(/\b(\d{2})\s*[-–]\s*(\d{2})\b/);
  if (range) {
    const lower = Number(range[1]);
    const upper = Number(range[2]);
    return lower >= 44 && upper <= 64 && lower <= upper ? `${lower}-${upper}` : null;
  }
  const single = text.match(/\b(\d{2})\b/);
  if (!single) return null;
  const size = Number(single[1]);
  return Number.isInteger(size) && size >= 44 && size <= 64 ? String(size) : null;
}

function validLength(value: unknown): number | null {
  const length = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(length) && length >= 60 && length <= 200 ? Math.round(length * 10) / 10 : null;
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

export async function scrapeQueueConsumer(messages: ScrapeQueueMessage[], env: Env): Promise<void> {
  for (const message of messages) await processScrapeQueue(message, env);
}
