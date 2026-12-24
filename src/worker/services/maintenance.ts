import type { Env } from '../types';
import { classifySuit, classifyCoat, isFabric, isBookTitle, cutFromLength, detectCut, detectGender, isWomenOnlyBrand, TARGET_MATERIALS, normaliseBrand } from '../utils/parse';
import { getRatesToChf } from '../utils/fx';
import { reconcileLabel, type LabelFacts, type LabelRow } from './labels';
import { enqueueEnrich, updateEvidence } from './scraper';
import { OWNER_ID } from './preferences';
import { MAX_ATTEMPTS, savedCutoff } from './attempts';
import { refreshMarket } from './market';
import { evaluateBatchAlerts } from './alerts';
import { isDuplicatePair, markDuplicate, releaseInvalidDuplicates, pickDuplicateKeeper, similarToScored, titleSimilarity, type DuplicateKeeperRow } from './semantic';

/** Listings not seen in a search for this long are treated as gone. */
const EXPIRE_AFTER_DAYS = 21;
/** Jobs stuck in pending/running longer than this were lost. */
const STALE_JOB_HOURS = 2;

export interface MaintenanceSummary {
  staleJobs: number;
  /** Listings recognised as cloth lengths (kept apart from coats). */
  fabrics: number;
  /** Books/media about coats, by title, or photos showing a book. */
  books: number;
  /** Listings whose text names a fur collar or fur lining. */
  furFromText: number;
  repriced: number;
  reclassified: number;
  genderCutFilled: number;
  expired: number;
  queuedRechecks: number;
  queuedBackfill: number;
  queuedVisual: number;
  queuedPhotos: number;
  queuedEmbeds: number;
  /** Year-old rows still unclassified, classified with the current parsers. */
  classifiedNulls: number;
  /** Same coat listed twice, merged onto one visible listing. */
  duplicatesMerged: number;
  queuedLength: number;
  queuedLabels: number;
  hiddenGemScored: number;
  womenBrandFixed: number;
  styleFromText: number;
  queuedStyle: number;
}

const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();
/** Any target fibre (cashmere, mohair, …) — used to prioritise queues. */
const TARGET_FIBRE_ANY = `(${TARGET_MATERIALS.map(key => `material_${key}_pct <> 0`).join(' OR ')})`;
// Rank by seller evidence only; this is a queue priority, never a brand correction.
const ARMANI_FRONT = `(garment='suit' AND closure IS NULL
  AND coalesce(suit_set,'unknown') NOT IN ('jacket','trousers')
  AND (lower(' ' || coalesce(brand,'') || ' ' || title || ' ' || coalesce(description,'') || ' ') GLOB '*[^a-z]mani[^a-z]*'
       OR brand LIKE '%armani%' OR title LIKE '%armani%' OR description LIKE '%armani%'))`;
const NO_TARGET_FIBRE = `(${TARGET_MATERIALS.map(key => `material_${key}_pct = 0`).join(' AND ')})`;

/**
 * Housekeeping, run by the cron and on demand (POST /api/scrape/maintenance):
 * fail lost jobs, refresh CHF prices, re-parse card-only listings with the
 * current parsers, expire listings that disappeared, and queue detail reads
 * (saved coats daily, never-read candidates as a backfill).
 */
export async function runMaintenance(
  env: Env,
  options: { reclassifyLimit?: number; backfillLimit?: number; recheckLimit?: number; visualLimit?: number; photoLimit?: number; embedLimit?: number; lengthLimit?: number; labelLimit?: number; styleLimit?: number } = {},
): Promise<MaintenanceSummary> {
  const { reclassifyLimit = 450, backfillLimit = 20, recheckLimit = 12, visualLimit = 5, photoLimit = 15, embedLimit = 40, lengthLimit = 0, labelLimit = 15, styleLimit = 10 } =
    env.LOCAL_MODE ? { ...options, recheckLimit: 0, backfillLimit: 0, visualLimit: 0, photoLimit: 0,
      embedLimit: 0, lengthLimit: 0, labelLimit: 0, styleLimit: 0 } : options;
  const summary: MaintenanceSummary = { staleJobs: 0, repriced: 0, reclassified: 0, genderCutFilled: 0, expired: 0, queuedRechecks: 0, queuedBackfill: 0, queuedVisual: 0, queuedPhotos: 0, queuedEmbeds: 0, queuedLength: 0, queuedLabels: 0, hiddenGemScored: 0, womenBrandFixed: 0, styleFromText: 0, queuedStyle: 0, fabrics: 0, books: 0, classifiedNulls: 0, duplicatesMerged: 0, furFromText: 0 };
  const now = new Date().toISOString();

  // 1. Lost jobs
  const stale = await env.DB.prepare(`
    UPDATE scrape_jobs SET status = 'failed', error_message = COALESCE(error_message, 'Stale: never completed'), completed_at = ?
    WHERE status IN ('pending', 'running') AND started_at < ?
  `).bind(now, isoAgo(STALE_JOB_HOURS * 3600_000)).run();
  summary.staleJobs = stale.meta.changes ?? 0;

  // 2. CHF prices with today's rates
  const rates = await getRatesToChf(env);
  const currencies = await env.DB.prepare('SELECT DISTINCT price_currency AS currency FROM products WHERE price_current_cents IS NOT NULL')
    .all<{ currency: string | null }>();
  const repriceStatements = currencies.results
    .filter(row => row.currency && rates[row.currency.toUpperCase()])
    .map(row => env.DB.prepare('UPDATE products SET price_chf_cents = CAST(ROUND(price_current_cents * ?) AS INTEGER) WHERE price_currency = ? AND is_active = 1 AND price_current_cents IS NOT NULL AND price_chf_cents IS NOT CAST(ROUND(price_current_cents * ?) AS INTEGER)')
      .bind(rates[row.currency!.toUpperCase()], row.currency, rates[row.currency!.toUpperCase()]));
  if (repriceStatements.length) {
    const results = await env.DB.batch(repriceStatements);
    summary.repriced = results.reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
  }

  // Backfill once per listing. Seller claims and successful photo readings are
  // independent inputs, including for rows created before the evidence migration.
  const legacy = await env.DB.prepare(`SELECT * FROM products WHERE is_active = 1 AND is_sold = 0
    AND (seller_facts IS NULL OR json_extract(seller_facts, '$.source') IS NULL OR suit_set IS NULL OR (hidden_gem_score IS NULL AND label_facts IS NOT NULL AND label_status IS NULL))
    ORDER BY garment = 'suit' DESC, (title LIKE '%armani%' OR brand LIKE '%armani%') DESC, last_seen_at DESC LIMIT ?`).bind(reclassifyLimit).all<LabelRow>();
  const statements = legacy.results.map(row => {
    const text = [row.title, row.description].join(' ');
    const suit = classifySuit(row.title) === true && classifyCoat(row.title) !== true && !isFabric(row.title);
    const values: Record<string, unknown> = {};
    if (row.garment === 'suit' && !suit && classifySuit(text) !== true) {
      values.garment = 'coat';
      values.is_coat = 0;
    } else if (suit || row.garment === 'suit') {
      values.garment = 'suit';
      values.is_coat = 0;
    }
    updateEvidence(row, values);
    if (values.fur_collar || values.fur_lining) summary.furFromText++;
    if (values.closure || values.belted != null || values.working_cuffs != null) summary.styleFromText++;
    if (row.label_facts) {
      const facts = JSON.parse(String(row.label_facts)) as LabelFacts;
      if (facts.photos?.length) {
        const result = reconcileLabel({ ...row, ...values } as LabelRow, facts);
        Object.assign(values, result.updates, { label_checked_at: row.label_checked_at ?? now });
        summary.hiddenGemScored++;
      } else {
        // The old pipeline could stamp an outage as a finished read.
        Object.assign(values, { label_facts: null, label_checked_at: null, label_status: null });
      }
    }
    return env.DB.prepare(`UPDATE products SET ${Object.keys(values).map(k => k + ' = ?').join(', ')}
      WHERE id = ? AND gallery_version = ?`).bind(...Object.values(values), row.id, row.gallery_version);
  });
  for (let i = 0; i < statements.length; i += 75) await env.DB.batch(statements.slice(i, i + 75));
  summary.reclassified = statements.length;
  const missing = await env.DB.prepare('SELECT id, title, url, brand, length_cm, gender, cut FROM products WHERE gender IS NULL OR cut IS NULL LIMIT ?')
    .bind(reclassifyLimit)
    .all<{ id: string; title: string; url: string; brand: string | null; length_cm: number | null; gender: string | null; cut: string | null }>();
  const fillStatements = missing.results.flatMap(row => {
    const gender = row.gender ?? detectGender(row.title, row.url, row.brand);
    const cut = row.cut ?? cutFromLength(row.length_cm) ?? detectCut(row.title);
    if (gender === row.gender && cut === row.cut) return [];
    return [env.DB.prepare('UPDATE products SET gender = ?, cut = ? WHERE id = ?').bind(gender, cut, row.id)];
  });
  for (let i = 0; i < fillStatements.length; i += 100) {
    await env.DB.batch(fillStatements.slice(i, i + 100));
  }
  summary.genderCutFilled = fillStatements.length;

  // 4. Saved items remain in the library and eligible for rechecks. Stale
  // pages must not be advertised as live inventory or price comparables.
  const cutoff = isoAgo(EXPIRE_AFTER_DAYS * 86400_000);
  const expired = await env.DB.prepare(`
    UPDATE products SET is_active = 0
    WHERE is_active = 1 AND last_seen_at < ? AND (enriched_at IS NULL OR enriched_at < ?)
  `).bind(cutoff, cutoff).run();
  summary.expired = expired.meta.changes ?? 0;
  await releaseInvalidDuplicates(env);
  await evaluateBatchAlerts(env, legacy.results
    .filter(row => row.garment === 'suit' || classifySuit(row.title))
    .map(row => ({ id: row.id, previousPriceChfCents: null, wasSold: false })));

  // 5a. Saved items: re-read daily for price drops and sold status.
  const due = savedCutoff();
  const saved = await env.DB.prepare(`
    SELECT p.id FROM saved_products s JOIN products p ON p.id = s.product_id
    WHERE s.user_id = ? AND p.is_sold = 0 AND (p.enriched_at IS NULL OR p.enriched_at <= ?)
      AND (p.enrich_queued_at IS NULL OR p.enrich_queued_at <= ?)
      AND NOT EXISTS (SELECT 1 FROM discovery_attempts a WHERE a.product_id=p.id AND a.kind='saved'
        AND a.gallery_version=p.gallery_version AND (a.attempts >= ? OR a.attempted_at > ?))
    ORDER BY p.enrich_queued_at, p.enriched_at
    LIMIT ?
  `).bind(OWNER_ID, due, due, MAX_ATTEMPTS, due, recheckLimit).all<{ id: string }>();

  // 5b. Backfill: candidates never read, target fibres first
  const backfill = await env.DB.prepare(`
    SELECT id FROM products
    WHERE (enriched_at IS NULL OR (platform_id = 'vinted' AND enriched_at < ?)
      OR (garment = 'suit' AND json_extract(seller_facts, '$.source') = 'legacy'))
      AND is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND (gender IS NULL OR gender <> 'women')
      AND (enrich_queued_at IS NULL OR enrich_queued_at < ?)
      AND (garment = 'suit' OR (is_black = 0 AND (is_coat IS NULL OR is_coat = 1) AND (cut IS NULL OR cut <> 'short')))
      AND NOT EXISTS (SELECT 1 FROM saved_products s WHERE s.product_id = products.id)
    ORDER BY (garment = 'suit' AND size_eu = '52' AND size_length = 'L') DESC,
             enrich_queued_at IS NULL DESC, ${ARMANI_FRONT} DESC, garment = 'suit' DESC, size_eu = '52' DESC,
             size_length = 'L' DESC, ${TARGET_FIBRE_ANY} DESC, enrich_queued_at, last_seen_at DESC
    LIMIT ?
  `).bind(isoAgo(7 * 86400_000), isoAgo(20 * 3600_000), backfillLimit).all<{ id: string }>();
  const queued = new Set(await enqueueEnrich(env, null, [...saved.results, ...backfill.results].map(row => row.id)));
  summary.queuedRechecks = saved.results.filter(row => queued.has(row.id)).length;
  summary.queuedBackfill = backfill.results.filter(row => queued.has(row.id)).length;

  // 5c. Photo checks for candidates read before photo checks existed (no page read needed)
  const visual = await env.DB.prepare(`
    SELECT id FROM products
    WHERE visual_checked_at IS NULL AND enriched_at IS NOT NULL AND is_active = 1 AND is_sold = 0
      AND (is_coat IS NULL OR is_coat = 1) AND (gender IS NULL OR gender <> 'women') AND (cut IS NULL OR cut <> 'short')
      AND length_cm IS NULL AND is_black = 0 AND (image_urls IS NOT NULL OR thumbnail_url IS NOT NULL)
    LIMIT ?
  `).bind(visualLimit).all<{ id: string }>();
  for (let i = 0; i < visual.results.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(visual.results.slice(i, i + 100).map((row, index) => ({
      delaySeconds: Math.min(index * 2, 43_200),
      body: { kind: 'visual' as const, productId: row.id, jobId: `visual_${row.id}`, platformId: row.id.split(':')[0], searchQuery: '' },
    })));
  }
  summary.queuedVisual = visual.results.length;

  // 5c'. Length from the main photo (fashion model) for candidates with no measured
  // length. Photos already in R2 first (no source fetch). One container on half a
  // vCPU at ~2 s per photo: space the messages out.
  const lengthChecks = await env.DB.prepare(`
    SELECT id FROM products
    WHERE photo_length_checked_at IS NULL AND length_cm IS NULL AND is_active = 1 AND is_sold = 0
      AND (is_coat IS NULL OR is_coat = 1) AND (gender IS NULL OR gender <> 'women') AND (cut IS NULL OR cut <> 'short')
      AND is_black = 0 AND (stored_photos IS NOT NULL OR image_urls IS NOT NULL OR thumbnail_url IS NOT NULL)
    ORDER BY stored_photos IS NOT NULL DESC, last_seen_at DESC
    LIMIT ?
  `).bind(lengthLimit).all<{ id: string }>();
  for (let i = 0; i < lengthChecks.results.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(lengthChecks.results.slice(i, i + 100).map((row, index) => ({
      delaySeconds: Math.min((i + index) * 5, 43_200),
      body: { kind: 'length' as const, productId: row.id, jobId: `length_${row.id}`, platformId: row.id.split(':')[0], searchQuery: '' },
    })));
  }
  summary.queuedLength = lengthChecks.results.length;

  // 5c''. Women-only brands (Max Mara…) are womenswear whatever the seller wrote.
  const brands = await env.DB.prepare(`
    SELECT DISTINCT brand FROM products
    WHERE is_active = 1 AND is_sold = 0 AND brand IS NOT NULL AND (gender IS NULL OR gender <> 'women')
  `).all<{ brand: string }>();
  const womenBrands = brands.results.map(row => row.brand).filter(isWomenOnlyBrand);
  if (womenBrands.length) {
    const results = await env.DB.batch(womenBrands.map(brand =>
      env.DB.prepare(`UPDATE products SET gender = 'women' WHERE brand = ? AND (gender IS NULL OR gender <> 'women')`).bind(brand)));
    summary.womenBrandFixed = results.reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
  }

  // 4c. Cloth lengths (vicuña fabric for a tailor) are kept apart from coats.
  const fabricCandidates = await env.DB.prepare(`
    SELECT id, title FROM products WHERE is_fabric = 0 AND (
      title LIKE '%stof%' OR title LIKE '%tissu%' OR title LIKE '%coupon%' OR title LIKE '%fabric%' OR title LIKE '%cloth%'
      OR title LIKE '%tessut%' OR title LIKE '%stoffa%' OR title LIKE '%scampol%' OR title LIKE '%yard%' OR title LIKE '%m_tre%' OR title LIKE '%meter%')
  `).all<{ id: string; title: string }>();
  const fabrics = fabricCandidates.results.filter(row => isFabric(row.title));
  if (fabrics.length) {
    await env.DB.batch(fabrics.map(row => env.DB.prepare('UPDATE products SET is_fabric = 1, is_coat = 0 WHERE id = ?').bind(row.id)));
  }
  summary.fabrics = fabrics.length;

  // 4e. Books *about* coats are not coats: "Männer in Kamelhaar-Mänteln"
  // (a novel whose cover shows a camel-hair coat) matched the camel-hair
  // search. By title (token-filtered, so "Bucherer"/"Romania" survive) and
  // by photo verdicts recorded before the book-photo rule existed.
  const bookCandidates = await env.DB.prepare(`
    SELECT id, title FROM products
    WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1) AND is_fabric = 0 AND (
      LOWER(title) LIKE '%buch%' OR LOWER(title) LIKE '%book%' OR LOWER(title) LIKE '%roman%'
      OR LOWER(title) LIKE '%hardcover%' OR LOWER(title) LIKE '%bestseller%' OR LOWER(title) LIKE '%isbn%')
  `).all<{ id: string; title: string }>();
  const bookTitles = bookCandidates.results.filter(row => isBookTitle(row.title));
  if (bookTitles.length) {
    await env.DB.batch(bookTitles.map(row => env.DB.prepare('UPDATE products SET is_coat = 0 WHERE id = ?').bind(row.id)));
  }
  const bookPhotos = await env.DB.prepare(`
    SELECT id FROM products
    WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1) AND json_valid(visual_facts) AND (
      LOWER(COALESCE(json_extract(visual_facts, '$.garment_type'), '')) LIKE '%book%'
      OR LOWER(COALESCE(json_extract(visual_facts, '$.garment_type'), '')) LIKE '%buch%'
      OR LOWER(COALESCE(json_extract(visual_facts, '$.garment_type'), '')) LIKE '%magazine%'
      OR LOWER(COALESCE(json_extract(visual_facts, '$.garment_type'), '')) LIKE '%poster%'
      OR LOWER(COALESCE(json_extract(visual_facts, '$.garment_type'), '')) LIKE '%dvd%')
  `).all<{ id: string }>();
  if (bookPhotos.results.length) {
    await env.DB.batch(bookPhotos.results.map(row =>
      env.DB.prepare(`UPDATE products SET is_coat = 0, cut = 'short' WHERE id = ?`).bind(row.id)));
  }
  summary.books = bookTitles.length + bookPhotos.results.length;

  // 4f. Rows saved before the current parsers existed may still have
  // is_coat = NULL and are shown/ranked blind. Classify them with today's
  // classifyCoat (books included) — only where nothing has classified them.
  const unclassified = await env.DB.prepare(`
    SELECT id, title FROM products
    WHERE is_coat IS NULL AND is_active = 1 AND is_sold = 0 AND is_fabric = 0 AND title IS NOT NULL
    LIMIT ?
  `).bind(reclassifyLimit).all<{ id: string; title: string }>();
  const classified = unclassified.results
    .map(row => ({ id: row.id, coat: classifyCoat(row.title) }))
    .filter((row): row is { id: string; coat: boolean } => row.coat !== null);
  for (let i = 0; i < classified.length; i += 100) {
    await env.DB.batch(classified.slice(i, i + 100).map(row =>
      env.DB.prepare('UPDATE products SET is_coat = ? WHERE id = ? AND is_coat IS NULL').bind(row.coat ? 1 : 0, row.id)));
  }
  summary.classifiedNulls = classified.length;

  // Photo style checks fill gaps left by updateEvidence's text pass.
  const styleChecks = await env.DB.prepare(`
    SELECT id FROM products
    WHERE style_checked_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM discovery_attempts a WHERE a.product_id=products.id AND a.kind='style'
        AND a.gallery_version=products.gallery_version AND a.attempts >= ${MAX_ATTEMPTS})
      AND (closure IS NULL OR belted IS NULL OR working_cuffs IS NULL) AND enriched_at IS NOT NULL AND is_active = 1 AND is_sold = 0
      AND (gender IS NULL OR gender <> 'women')
      AND (garment = 'suit' OR ((is_coat IS NULL OR is_coat = 1) AND (cut IS NULL OR cut <> 'short') AND is_black = 0))
      AND json_valid(image_urls) AND json_array_length(image_urls) >= 1
      AND duplicate_of IS NULL
    ORDER BY ${ARMANI_FRONT} DESC, (garment = 'suit' AND closure IS NULL) DESC,
      CASE WHEN size_eu='52' AND size_length='L' THEN 0 WHEN size_eu='52' THEN 1
        WHEN size_eu IS NULL OR size_eu IN ('50','54') THEN 2 ELSE 3 END,
      stored_photos IS NOT NULL DESC, suit_set = 'complete' DESC,
      garment = 'suit' DESC, ${TARGET_FIBRE_ANY} DESC,
      last_seen_at DESC
    LIMIT ?
  `).bind(styleLimit).all<{ id: string }>();
  for (let i = 0; i < styleChecks.results.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(styleChecks.results.slice(i, i + 100).map((row, index) => ({
      delaySeconds: Math.min((i + index) * 2, 43_200),
      body: { kind: 'style' as const, productId: row.id, jobId: `style_${row.id}`, platformId: row.id.split(':')[0], searchQuery: '' },
    })));
  }
  summary.queuedStyle = styleChecks.results.length;

  // 5c'''. Read the text in the photos of EVERY live listing (labels first,
  // then any other legible text) and correct the seller's text. Up to 3
  // vision calls each. No candidate filters: enrichment state, coat verdict,
  // gender, cut and colour no longer gate the check — a listing the parsers
  // filed as women's, short, black or not-a-coat can still carry a hidden
  // vicuña or a Milano Vice boutique label, and the label photo is the only
  // place it shows. Failed reads have a three-attempt limit per gallery.
  const awaitingLabel = `label_checked_at IS NULL AND label_failures < ${MAX_ATTEMPTS}
      AND is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL
      AND ((json_valid(image_urls) AND json_array_length(image_urls) >= 1) OR stored_photos IS NOT NULL OR thumbnail_url IS NOT NULL)`;
  // A continuous influx of named brands would otherwise starve unbranded
  // tailoring. Reserve up to two slots inside the existing model budget.
  const labelChecks = await env.DB.prepare(`
    SELECT id FROM products WHERE ${awaitingLabel}
    ORDER BY id IN (
      SELECT id FROM products WHERE ${awaitingLabel}
        AND (garment = 'suit' OR is_coat = 1 OR review_reason IS NOT NULL)
        AND (brand IS NULL OR LOWER(brand) IN ('vintage','other','custom','bespoke','unbranded','handmade','unknown'))
        AND title NOT LIKE '%armani%' AND title NOT LIKE '%ralph lauren%'
      ORDER BY label_failures, json_array_length(image_urls) > 1 DESC,
        garment = 'suit' DESC, size_eu = '52' DESC, last_seen_at DESC, id
      LIMIT ?
    ) DESC,
    -- Archive hints only choose what to reread. Never send them to the
    -- model or apply them to a different gallery.
    id IN (
      SELECT id FROM product_legacy_details JOIN products ON product_id = id
      WHERE ${awaitingLabel} AND review_reason = 'Legacy label needs a photo check'
        AND json_extract(label_snapshot, '$.gallery_version') = gallery_version
      ORDER BY label_failures, json_extract(label_snapshot, '$.vicuna_hidden') DESC,
        size_eu = '52' DESC, price_chf_cents ASC NULLS LAST, id
      LIMIT ?
    ) DESC,
    -- First Armani listings (Milano Vice label hunt) and Ralph Lauren
    -- listings (line/origin label hunt), then the likeliest hidden vicuña:
    -- no fine fibre stated, in vicuña's natural browns or with no real brand
    -- (vintage, tailor-made). Then the listings already in a fine fibre, to
    -- correct their composition.
    label_failures, CASE
        WHEN garment = 'suit' AND size_eu = '52' AND size_length = 'L' THEN -2
        WHEN ${ARMANI_FRONT} AND enriched_at IS NOT NULL THEN -1
        WHEN garment = 'suit' AND review_reason IS NOT NULL AND enriched_at IS NOT NULL THEN -1
        WHEN LOWER(COALESCE(title, '')) LIKE '%armani%' OR LOWER(COALESCE(brand, '')) LIKE '%armani%'
          OR LOWER(COALESCE(title, '')) LIKE '%ralph lauren%' OR LOWER(COALESCE(brand, '')) LIKE '%ralph lauren%'
          OR LOWER(COALESCE(title, '')) LIKE '%purple label%' OR LOWER(COALESCE(brand, '')) LIKE '%purple label%' THEN 0
        WHEN ${NO_TARGET_FIBRE}
          AND (LOWER(COALESCE(color_primary, '')) LIKE '%camel%' OR LOWER(COALESCE(color_primary, '')) LIKE '%brown%'
            OR LOWER(COALESCE(color_primary, '')) LIKE '%tan%' OR LOWER(COALESCE(color_primary, '')) LIKE '%beige%'
            OR brand IS NULL OR LOWER(brand) IN ('vintage', 'other', 'custom', 'bespoke', 'unbranded', 'handmade'))
          THEN 1
        WHEN ${TARGET_FIBRE_ANY} THEN 2
        ELSE 3
      END,
      -- Stored copies first within a bucket: they are readable even where
      -- the platform CDN refuses a direct fetch (Vestiaire 403).
      stored_photos IS NOT NULL DESC,
      last_seen_at DESC
    LIMIT ?
  `).bind(Math.min(2, Math.floor(labelLimit / 3)), Math.min(2, Math.floor(labelLimit / 5)), labelLimit).all<{ id: string }>();
  for (let i = 0; i < labelChecks.results.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(labelChecks.results.slice(i, i + 100).map((row, index) => ({
      delaySeconds: Math.min((i + index) * 4, 43_200),
      body: { kind: 'label' as const, productId: row.id, jobId: `label_${row.id}`, platformId: row.id.split(':')[0], searchQuery: '' },
    })));
  }
  summary.queuedLabels = labelChecks.results.length;

  // 5d. Store photos in R2 for every live listing that doesn't have them yet.
  // Photo storage is no longer candidate-gated either: the label check above
  // reads stored copies where the platform CDN refuses a direct fetch
  // (Vestiaire 403), so a listing outside the candidate filters still needs
  // its photos stored to be readable.
  const photos = await env.DB.prepare(`
    SELECT id FROM products
    WHERE stored_photos IS NULL AND is_active = 1 AND is_sold = 0
      AND ((json_valid(image_urls) AND json_array_length(image_urls)>0) OR thumbnail_url IS NOT NULL)
    LIMIT ?
  `).bind(photoLimit).all<{ id: string }>();
  for (let i = 0; i < photos.results.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(photos.results.slice(i, i + 100).map((row, index) => ({
      delaySeconds: Math.min(index, 43_200),
      body: { kind: 'photos' as const, productId: row.id, jobId: `photos_${row.id}`, platformId: row.id.split(':')[0], searchQuery: '' },
    })));
  }
  summary.queuedPhotos = photos.results.length;

  // 5e. (Re)index candidates in Vectorize when new or changed since last indexed
  const toEmbed = await env.DB.prepare(`
    SELECT id FROM products
    WHERE is_active = 1 AND is_sold = 0 AND (garment = 'suit' OR is_coat IS NULL OR is_coat = 1)
      AND duplicate_of IS NULL AND embedded_at IS NULL
    LIMIT ?
  `).bind(embedLimit).all<{ id: string }>();
  const ids = toEmbed.results.map(row => row.id);
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += 20) batches.push(ids.slice(i, i + 20));
  for (let i = 0; i < batches.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(batches.slice(i, i + 100).map((productIds, index) => ({
      delaySeconds: Math.min(index * 3, 43_200),
      body: { kind: 'embed' as const, productIds, jobId: `embed_${Date.now()}_${index}`, platformId: '', searchQuery: '' },
    })));
  }
  summary.queuedEmbeds = ids.length;

  // 5f. Merge the same garment listed twice onto one visible listing. Embed-time
  // detection only compares listings as they are (re)embedded, so pairs where
  // both sides were embedded long ago are never compared — sweep the recent
  // embedded listings against their vector neighbours, then a deterministic
  // title pass for listings without usable vectors.
  interface DupRow extends DuplicateKeeperRow {
    title: string;
    brand: string | null;
    size_eu: string | null;
    size_length: string | null;
    garment: string;
    suit_set: string | null;
    gender: string | null;
    closure: string | null;
    price_chf_cents: number | null;
    platform_id?: string;
  }
  const dropped = new Set<string>();
  const dupCandidates = await env.DB.prepare(`
    SELECT id, title, brand, size_eu, size_length, garment, suit_set, gender, closure, price_chf_cents, enriched_at, stored_photos FROM products
    WHERE is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND embedded_at IS NOT NULL
      AND (garment = 'suit' OR is_coat IS NULL OR is_coat = 1) AND is_fabric = 0
    ORDER BY embedded_at DESC LIMIT 20
  `).all<DupRow>();
  for (const row of env.LOCAL_MODE ? [] : dupCandidates.results) {
    if (dropped.has(row.id)) continue;
    const matches = await similarToScored(env, row.id, 5).catch(() => []);
    for (const match of matches) {
      if (dropped.has(row.id)) break;
      if (dropped.has(match.id)) continue;
      // Cross-platform only, as in indexListings: a same-platform neighbour
      // may be a different coat, not a re-listing of this one.
      const matchPlatform = match.platform || match.id.split(':')[0];
      if (matchPlatform === row.id.split(':')[0]) continue;
      const other = await env.DB.prepare(`
        SELECT id, title, brand, size_eu, size_length, garment, suit_set, gender, closure, price_chf_cents, enriched_at, stored_photos, is_active, duplicate_of, is_fabric
        FROM products WHERE id = ? AND is_sold = 0
      `).bind(match.id).first<DupRow & { is_active: number; duplicate_of: string | null; is_fabric: number }>();
      if (!other?.is_active || other.duplicate_of || other.is_fabric) continue;
      if (!isDuplicatePair(row, other, match.score)) continue;
      const keeper = pickDuplicateKeeper(row, other);
      const drop = keeper === row.id ? other.id : row.id;
      if (await markDuplicate(env, keeper, drop)) {
        dropped.add(drop);
        summary.duplicatesMerged++;
      }
    }
  }
  // Title-only merges hide a listing from search, so require real evidence:
  // both sizes and both prices known (unknowns are not compatibility), on
  // top of the 0.9 title threshold below.
  const titled = await env.DB.prepare(`
    SELECT id, platform_id, title, brand, size_eu, size_length, garment, suit_set, gender, closure, price_chf_cents, enriched_at, stored_photos FROM products
    WHERE is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND brand IS NOT NULL AND title IS NOT NULL
      AND size_eu IS NOT NULL AND price_chf_cents IS NOT NULL
      AND (garment = 'suit' OR is_coat IS NULL OR is_coat = 1) AND is_fabric = 0
    ORDER BY last_seen_at DESC LIMIT 800
  `).all<DupRow>();
  const buckets = new Map<string, DupRow[]>();
  for (const row of titled.results) {
    if (dropped.has(row.id)) continue;
    const key = `${(normaliseBrand(row.brand) ?? '').toLowerCase()}|${row.size_eu ?? ''}`;
    buckets.set(key, [...(buckets.get(key) ?? []), row]);
  }
  for (const bucket of buckets.values()) {
    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const [a, b] = [bucket[i], bucket[j]];
        if (dropped.size >= 50 || dropped.has(a.id) || dropped.has(b.id)) continue;
        // Cross-platform only, as in both vector passes: identical generic
        // titles on the same platform can still be two different coats.
        if (a.platform_id && a.platform_id === b.platform_id) continue;
        if (titleSimilarity(a.title, b.title) < 0.9) continue;
        if (!isDuplicatePair(a, b)) continue;
        const keeper = pickDuplicateKeeper(a, b);
        const drop = keeper === a.id ? b.id : a.id;
        if (await markDuplicate(env, keeper, drop)) {
          dropped.add(drop);
          summary.duplicatesMerged++;
        }
      }
    }
  }

  await refreshMarket(env);
  console.log('Maintenance:', JSON.stringify(summary));
  return summary;
}
