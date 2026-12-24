import { load } from 'cheerio/slim';
import { createHash } from 'node:crypto';
import { classifyCoat, classifySuit } from '../../src/worker/utils/parse';
import { generateProductId } from '../../src/worker/utils/format';
import { saveProduct, parseListingCard, isBlockedPage, structuredDetail } from '../../src/worker/services/scraper';
import { scheduledSearches, suitTemplate, isVintedOrigin } from '../../src/worker/services/schedule';

export const DEALERS = {
  sylk: ['https://sylk-store.com', 'armani'],
  ndwc0: ['https://ndwc0shop.com', 'all-products'],
  hamlets: ['https://hamletsvintage.com', 'giorgio-armani'],
  nishikino: ['https://shop-nishikino7.com', 'armani'],
  sanpetuna: ['https://sanpetuna.com', 'giorgio-armani', 'suits', 'overcoats'],
};

export function dealerListing(item, origin, currency) {
  const variants = item.variants?.filter(v => typeof v.available === 'boolean');
  if (!variants?.length || !item.id || !item.title || !/^[^/?#]+$/.test(item.handle)) return null;
  const variant = variants.find(v => v.available) ?? variants[0];
  const $ = load(item.body_html || '');
  $('style, script, noscript').remove();
  $('br, p, div, tr, li').append(' ');
  const description = $.root().text().replace(/\s+/g, ' ').trim().slice(0, 10000);
  const title = item.title.trim().replace(/\s+/g, ' ');
  const brand = title.match(/(?:Giorgio Armani(?: Le Collezioni)?|Armani Collezioni|Emporio Armani|Mani by Giorgio Armani)\b/i)?.[0]
    ?? (/エンポリオ・アルマーニ/.test(title) ? 'Emporio Armani' : /アルマーニ/.test(title) ? 'Armani' : item.vendor);
  const size = description.match(/表記サイズ\s*(\d{2}[RLS]?)/i)?.[1];
  const sizeField = size ?? (variant.title === 'Default Title' ? null : variant.title);
  const available = variant.available;
  if (!/^(?:CHF|EUR|USD|GBP|JPY|AUD|CAD|SEK|NOK|DKK|PLN|CZK)$/.test(currency)) currency = null;
  const priceText = currency && Number(variant.price) > 0 ? currency + ' ' + variant.price : null;
  const originalPriceText = currency && Number(variant.compare_at_price) > Number(variant.price)
    ? currency + ' ' + variant.compare_at_price : null;
  return {
    title, brand, sizeField, description, available, priceText, originalPriceText,
    externalId: String(item.id), url: origin + '/products/' + encodeURIComponent(item.handle),
    images: (item.images ?? []).map(img => img.src).filter(Boolean).slice(0, 12),
    listedAt: item.published_at,
  };
}

function relevant(card) {
  return classifySuit(card.title) === true || classifyCoat(card.title) === true ||
    /\b(?:armany|armanni|armnai|armni|giorgo armani|unbranded|bespoke|tailored|italian wool)\b/i.test(card.title) ||
    /(?:blazer|sakko|giacca|sport jacket|ジャケット|コート|old italian|vintage tailoring)/i.test(card.title);
}

async function ingest(env, source, card, rates, report) {
  const { db } = env;
  const id = generateProductId(source, card.externalId);
  const digest = createHash('sha256').update(JSON.stringify(card)).digest('hex');
  const existing = db.prepare('SELECT digest FROM fingerprints WHERE id=?').get(id);
  if (existing?.digest === digest && card.source !== 'detail') {
    // One heartbeat/day, rather than rewriting every column on every poll.
    const now = new Date().toISOString();
    db.prepare("UPDATE products SET last_seen_at=?, is_active=1, enriched_at=COALESCE(?, enriched_at) WHERE id=? AND is_sold=0 AND (is_active=0 OR date(last_seen_at)<date('now'))")
      .run(now, card.available ? now : null, id);
    return;
  }
  const gender = /対象\s*メンズ/.test(card.description) ? 'men' : /対象\s*レディース/.test(card.description) ? 'women' : null;
  const before = db.prepare('SELECT suit_set FROM products WHERE id=?').get(id);
  const result = await saveProduct(card, source, env, rates, gender);
  if (card.source !== 'detail') db.prepare('INSERT OR REPLACE INTO fingerprints VALUES (?,?)').run(id, digest);
  if (result === 'new' && card.available !== false) {
    report.added++;
  }
  if (card.available !== false && before?.suit_set !== 'complete' &&
      db.prepare("SELECT 1 FROM products WHERE id=? AND garment='suit' AND suit_set='complete' AND COALESCE(gender,'')<>'women'").get(id)) report.sets++;
}

export async function readPage(db, address, report) {
  const previous = db.prepare('SELECT * FROM pages WHERE url=?').get(address);
  const headers = { 'User-Agent': 'LuxuryCoatFinder/1.0 (personal inventory search)' };
  if (previous?.etag) headers['If-None-Match'] = previous.etag;
  if (previous?.modified) headers['If-Modified-Since'] = previous.modified;
  report.requests++;
  const response = await fetch(address, { headers, signal: AbortSignal.timeout(15000) });
  if (response.status === 304 && previous) return JSON.parse(previous.body);
  if (!response.ok) throw Error('HTTP ' + response.status);
  const url = new URL(response.url || address);
  if (url.origin !== new URL(address).origin) throw Error('Unexpected storefront redirect');
  const body = await response.text();
  const page = { url: url.href, body };
  if (body.length > 12000000) throw Error('Oversized catalogue');
  if (address.includes('/collections/') && (response.headers.has('etag') || response.headers.has('last-modified'))) {
    db.prepare('INSERT OR REPLACE INTO pages VALUES (?,?,?,?)').run(address, response.headers.get('etag'),
      response.headers.get('last-modified'), JSON.stringify(page));
  }
  return page;
}

async function dealer(env, source, rates, report) {
  const [origin, ...collections] = DEALERS[source];
  const seen = new Set();
  const now = new Date().toISOString();
  for (const collection of collections) {
    const page = await readPage(env.db, origin + '/collections/' + collection, report);
    // Reuse the locale Shopify selected. Unknown currency is not EUR.
    const currency = page.body.match(/Shopify\.currency\s*=\s*\{\s*"active"\s*:\s*"([A-Z]{3})"/)?.[1];
    for (let n = 1; n <= 4; n++) {
      const feed = await readPage(env.db, page.url.split('?')[0].replace(/\/$/, '') + '/products.json?limit=250&page=' + n, report);
      const items = JSON.parse(feed.body).products;
      if (!Array.isArray(items)) throw Error('No public catalogue');
      for (const item of items) {
        const card = dealerListing(item, origin, currency);
        if (!card || !relevant(card) || seen.has(card.externalId)) continue;
        seen.add(card.externalId);
        if (!card.available && !env.db.prepare('SELECT 1 FROM fingerprints WHERE id=?').get(generateProductId(source,card.externalId))) continue;
        await ingest(env, source, card, rates, report);
      }
      if (items.length < 250) break;
    }
  }
  // Absence is not proof of a sale. Retire stale leads, including saved ones.
  env.db.prepare("UPDATE products SET is_active=0 WHERE platform_id=? AND is_active=1 AND julianday(?) - julianday(last_seen_at) > 3")
    .run(source, now);
}

// Plain public HTML only. A challenge, empty client-rendered page or unsupported
// selector is reported, never mistaken for an empty shop or a sold garment.
async function marketplace(env, source, rates, report) {
  const { db } = env;
  const platform = db.prepare('SELECT * FROM platforms WHERE id=? AND is_active=1').get(source);
  if (!platform) return;
  const selector = JSON.parse(platform.selector_config).productCard;
  const tick = Math.floor(Date.now() / 21600000);
  const { query, suit } = scheduledSearches(source, Math.floor(tick / 2) * 21600000, 1)[tick % 2];
  const template = (suit && suitTemplate(source, query)) || platform.search_url_template;
  const { body, url } = await readPage(db, template.replace('{query}', encodeURIComponent(query)), report);
  const $ = load(body);
  $('script, style, noscript').remove();
  const cards = $(selector).toArray();
  if (!cards.length || isBlockedPage($('body').text())) throw Error('No readable public listing cards');
  for (const node of cards) {
    const card = parseListingCard({ html: $.html(node), text: $(node).text(),
      attributes: Object.entries(node.attribs).map(([name,value]) => ({ name, value })) }, platform, url);
    if (card && relevant(card)) await ingest(env, source, card, rates, report);
  }
}

// Only accept the product on its own page. Related Product blocks, search
// snippets and missing stock signals cannot be used to assert availability.
export function marketplaceDetail(row, html) {
  const $ = load(html);
  const blocks = $('script[type="application/ld+json"]').toArray().map(node => $(node).text());
  const gallery = $('img[data-testid^="item-photo-"]').toArray().map(node => node.attribs.src);
  const size = $('[data-testid="item-attributes-size"]').first().text().trim();
  return structuredDetail(row, blocks, gallery, size);
}

async function readDetail(env, source, rates, report) {
  const { db } = env;
  const row = db.prepare("SELECT p.* FROM products p LEFT JOIN saved_products s ON s.product_id=p.id " +
    "WHERE p.platform_id=? AND p.is_sold=0 AND (p.is_active=1 OR s.product_id IS NOT NULL) " +
    "AND (p.enrich_queued_at IS NULL OR julianday('now')-julianday(p.enrich_queued_at) >= 1) " +
    "AND (p.enriched_at IS NULL OR julianday('now') - julianday(p.enriched_at) >= CASE WHEN s.product_id IS NOT NULL THEN 1 ELSE 7 END) " +
    "ORDER BY s.product_id IS NOT NULL DESC, p.size_eu='52' DESC, p.size_length='L' DESC, p.closure='double' DESC, " +
    "p.garment='suit' DESC, p.enrich_queued_at ASC, p.last_seen_at DESC LIMIT 1").get(source);
  if (!row) return;
  const platform = db.prepare('SELECT base_url FROM platforms WHERE id=? AND is_active=1').get(source);
  const origin = new URL(row.url).origin;
  if (!platform || (origin !== platform.base_url && !(source === 'vinted' && isVintedOrigin(origin)))) {
    throw Error('Unexpected detail origin');
  }
  db.prepare('UPDATE products SET enrich_queued_at=? WHERE id=?').run(new Date().toISOString(), row.id);
  const { body } = await readPage(db, row.url, report);
  const card = marketplaceDetail(row, body);
  if (!card) throw Error('Missing product inventory');
  await ingest(env, source, card, rates, report);
}

export async function scanSource(env, source, rates, details = false) {
  const { db } = env;
  const report = { source, requests: 0, added: 0, sets: 0, error: null };
  const now = Date.now();
  const lease = db.prepare('INSERT INTO visits VALUES (?,?) ON CONFLICT(platform) DO UPDATE SET next_at=excluded.next_at WHERE next_at<=?')
    .run(source, now + (source === 'vinted' ? 180000 : 60000), now);
  if (!lease.changes) return { ...report, error: 'deferred' };
  try {
    const run = details ? readDetail : DEALERS[source] ? dealer : marketplace;
    await run(env, source, rates, report);
  } catch (err) {
    report.error = err.message.slice(0, 140);
    if (/HTTP (403|429)|No readable/.test(report.error)) {
      db.prepare('UPDATE visits SET next_at=? WHERE platform=?').run(now + 24 * 3600000,source);
    }
  }
  db.prepare('INSERT INTO source_runs VALUES (?,?,?,?,?,?)').run(source, new Date(now).toISOString(),
    report.requests, report.added, report.sets, report.error);
  return report;
}
