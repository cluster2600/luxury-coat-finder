import type { Env } from '../types';
import { classifyCoat, detectFur, isFabric, isBookTitle, cutFromLength, detectCut, detectGender, detectColor, extractMaterials, isWomenOnlyBrand, MATERIAL_KEYS, TARGET_MATERIALS, normaliseBrand, parseExplicitEuSize, parseExplicitLength } from '../utils/parse';
import { getRatesToChf } from '../utils/fx';
import { scoreHiddenGem } from '../utils/gem';
import { enqueueEnrich } from './scraper';
import { OWNER_ID } from './preferences';
import { styleFromText } from './style';
import { isDuplicatePair, pickDuplicateKeeper, similarToScored, titleSimilarity, type DuplicateKeeperRow } from './semantic';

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
  const { reclassifyLimit = 1000, backfillLimit = 60, recheckLimit = 40, visualLimit = 60, photoLimit = 150, embedLimit = 600, lengthLimit = 150, labelLimit = 200, styleLimit = 300 } = options;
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
    .map(row => env.DB.prepare('UPDATE products SET price_chf_cents = CAST(ROUND(price_current_cents * ?) AS INTEGER) WHERE price_currency = ? AND price_current_cents IS NOT NULL')
      .bind(rates[row.currency!.toUpperCase()], row.currency));
  if (repriceStatements.length) {
    const results = await env.DB.batch(repriceStatements);
    summary.repriced = results.reduce((sum, result) => sum + (result.meta.changes ?? 0), 0);
  }

  // 3. Re-parse listings that were never enriched (fixes rows saved by older parsers)
  const unenriched = await env.DB.prepare('SELECT id, title, brand, description, size_eu, length_cm FROM products WHERE enriched_at IS NULL LIMIT ?')
    .bind(reclassifyLimit)
    .all<{ id: string; title: string; brand: string | null; description: string | null; size_eu: string | null; length_cm: number | null }>();
  const statements = unenriched.results.map(row => {
    const text = `${row.title} ${row.description || ''}`;
    const materials = extractMaterials(text);
    const colour = detectColor(text);
    const coat = classifyCoat(row.title);
    const values: Record<string, unknown> = {
      brand: normaliseBrand(row.brand),
      color_primary: colour.primary,
      color_hex: colour.hex,
      is_black: colour.isBlack ? 1 : 0,
      color_score: colour.isBlack ? 0 : 1,
      is_coat: coat === null ? null : coat ? 1 : 0,
      // Older parsers read sizes from bare numbers; keep only explicit ones.
      size_eu: parseExplicitEuSize(row.title) ?? (row.size_eu && /^\d{2}(-\d{2})?$/.test(row.size_eu) ? row.size_eu : null),
      // Card descriptions (ricardo, tutti) often state the length.
      length_cm: parseExplicitLength(text) ?? row.length_cm,
    };
    for (const key of MATERIAL_KEYS) values[`material_${key}_pct`] = materials[key] ?? 0;
    const keys = Object.keys(values);
    return env.DB.prepare(`UPDATE products SET ${keys.map(key => `${key} = ?`).join(', ')} WHERE id = ?`)
      .bind(...Object.values(values), row.id);
  });
  for (let i = 0; i < statements.length; i += 100) {
    await env.DB.batch(statements.slice(i, i + 100));
  }
  summary.reclassified = statements.length;

  // 3b. Gender and cut for any listing still missing them (fills gaps only;
  //     never overrides what a detail page established).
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

  // 4. Expire listings no longer showing up (saved coats are re-checked instead)
  const cutoff = isoAgo(EXPIRE_AFTER_DAYS * 86400_000);
  const expired = await env.DB.prepare(`
    UPDATE products SET is_active = 0
    WHERE is_active = 1 AND last_seen_at < ? AND (enriched_at IS NULL OR enriched_at < ?)
      AND id NOT IN (SELECT product_id FROM saved_products WHERE user_id = ?)
  `).bind(cutoff, cutoff, OWNER_ID).run();
  summary.expired = expired.meta.changes ?? 0;

  // 5a. Saved coats: re-read daily for price drops and sold status
  const saved = await env.DB.prepare(`
    SELECT p.id FROM saved_products s JOIN products p ON p.id = s.product_id
    WHERE s.user_id = ? AND p.is_sold = 0 AND (p.enriched_at IS NULL OR p.enriched_at < ?)
    LIMIT ?
  `).bind(OWNER_ID, isoAgo(20 * 3600_000), recheckLimit).all<{ id: string }>();
  await enqueueEnrich(env, null, saved.results.map(row => row.id));
  summary.queuedRechecks = saved.results.length;

  // 5b. Backfill: candidates never read, target fibres first
  const backfill = await env.DB.prepare(`
    SELECT id FROM products
    WHERE enriched_at IS NULL AND is_active = 1 AND is_sold = 0 AND (is_black = 0 OR garment = 'suit') AND (is_coat IS NULL OR is_coat = 1)
      AND (gender IS NULL OR gender <> 'women') AND (cut IS NULL OR cut <> 'short')
    ORDER BY ${TARGET_FIBRE_ANY} DESC,
             last_seen_at DESC
    LIMIT ?
  `).bind(backfillLimit).all<{ id: string }>();
  await enqueueEnrich(env, null, backfill.results.map(row => row.id));
  summary.queuedBackfill = backfill.results.length;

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

  // 4d. Fur on the collar or inside, from the listing text (photos fill the rest).
  const furRows = await env.DB.prepare(`
    SELECT id, title, description FROM products
    WHERE is_active = 1 AND is_sold = 0 AND fur_collar IS NULL AND fur_lining IS NULL
  `).all<{ id: string; title: string; description: string | null }>();
  const furUpdates = furRows.results
    .map(row => ({ id: row.id, fur: detectFur(`${row.title} ${row.description || ''}`) }))
    .filter(row => row.fur.collar || row.fur.lining);
  for (let i = 0; i < furUpdates.length; i += 50) {
    await env.DB.batch(furUpdates.slice(i, i + 50).map(({ id, fur }) =>
      env.DB.prepare('UPDATE products SET fur_collar = ?, fur_lining = ?, fur_kind = ? WHERE id = ?')
        .bind(fur.collar ? 1 : null, fur.lining ? 1 : null, fur.kind, id)));
  }
  summary.furFromText = furUpdates.length;

  // 5c''''. Coat style from the text (cheap, all live rows), then from the photos
  // for candidates whose text doesn't give the closure.
  const styleRows = await env.DB.prepare(`
    SELECT id, title, description, closure, belted FROM products
    WHERE is_active = 1 AND is_sold = 0 AND (closure IS NULL OR belted IS NULL)
  `).all<{ id: string; title: string; description: string | null; closure: string | null; belted: number | null }>();
  const styleUpdates = styleFromText(styleRows.results);
  for (let i = 0; i < styleUpdates.length; i += 50) {
    await env.DB.batch(styleUpdates.slice(i, i + 50).map(u =>
      env.DB.prepare(`UPDATE products SET closure = ?, belted = ?, style_source = COALESCE(style_source, 'text') WHERE id = ?`).bind(u.closure, u.belted, u.id)));
  }
  summary.styleFromText = styleUpdates.length;

  const styleChecks = await env.DB.prepare(`
    SELECT id FROM products
    WHERE style_checked_at IS NULL AND (closure IS NULL OR belted IS NULL) AND enriched_at IS NOT NULL AND is_active = 1 AND is_sold = 0
      AND (is_coat IS NULL OR is_coat = 1) AND (gender IS NULL OR gender <> 'women') AND (cut IS NULL OR cut <> 'short')
      AND is_black = 0 AND json_valid(image_urls) AND json_array_length(image_urls) >= 1
    ORDER BY ${TARGET_FIBRE_ANY} DESC,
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
  // place it shows. Listings checked before their photos were stored are
  // queued once more: the check now reads our stored copies, which the
  // platform CDN fetch it used before may have refused (Vestiaire 403).
  const labelChecks = await env.DB.prepare(`
    SELECT id FROM products
    WHERE (label_checked_at IS NULL
        OR (photos_stored_at IS NOT NULL AND label_checked_at IS NOT NULL AND label_checked_at < photos_stored_at))
      AND is_active = 1 AND is_sold = 0
      AND ((json_valid(image_urls) AND json_array_length(image_urls) >= 1) OR stored_photos IS NOT NULL OR thumbnail_url IS NOT NULL)
    -- First Armani listings (Milano Vice label hunt) and Ralph Lauren
    -- listings (line/origin label hunt), then the likeliest hidden vicuña:
    -- no fine fibre stated, in vicuña's natural browns or with no real brand
    -- (vintage, tailor-made). Then the listings already in a fine fibre, to
    -- correct their composition.
    ORDER BY CASE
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
  `).bind(labelLimit).all<{ id: string }>();
  for (let i = 0; i < labelChecks.results.length; i += 100) {
    await env.SCRAPE_QUEUE.sendBatch(labelChecks.results.slice(i, i + 100).map((row, index) => ({
      delaySeconds: Math.min((i + index) * 4, 43_200),
      body: { kind: 'label' as const, productId: row.id, jobId: `label_${row.id}`, platformId: row.id.split(':')[0], searchQuery: '' },
    })));
  }
  summary.queuedLabels = labelChecks.results.length;

  // 5c'''''. Hidden-gem backfill: score listings whose labels were read
  // before scoring existed (the label reader scores new reads itself).
  const gemRows = await env.DB.prepare(`
    SELECT id, brand, size_eu, label_facts,
      ${MATERIAL_KEYS.map(key => `material_${key}_pct`).join(', ')}
    FROM products
    WHERE hidden_gem_score IS NULL AND label_checked_at IS NOT NULL AND is_active = 1
    ORDER BY label_checked_at DESC LIMIT 300
  `).all<Record<string, unknown>>();
  const gemStatements = gemRows.results.map(row => {
    let labelBrand: string | null = null;
    try {
      const facts = JSON.parse(String(row.label_facts || '{}')) as { brand_text?: string | null };
      labelBrand = normaliseBrand(facts.brand_text);
    } catch { /* keep seller brand */ }
    const gem = scoreHiddenGem({
      sellerBrand: (row.brand as string | null) ?? null,
      trueBrand: labelBrand ?? (row.brand as string | null) ?? null,
      materials: Object.fromEntries(MATERIAL_KEYS.map(key => [key, Number(row[`material_${key}_pct`] ?? 0)])),
      sizeEu: (row.size_eu as string | null) ?? null,
    });
    return env.DB.prepare('UPDATE products SET hidden_gem_score = ?, hidden_gem_reasons = ? WHERE id = ?')
      .bind(gem.score, JSON.stringify(gem.reasons), row.id as string);
  });
  for (let i = 0; i < gemStatements.length; i += 100) {
    await env.DB.batch(gemStatements.slice(i, i + 100));
  }
  summary.hiddenGemScored = gemStatements.length;

  // 5d. Store photos in R2 for every live listing that doesn't have them yet.
  // Photo storage is no longer candidate-gated either: the label check above
  // reads stored copies where the platform CDN refuses a direct fetch
  // (Vestiaire 403), so a listing outside the candidate filters still needs
  // its photos stored to be readable.
  const photos = await env.DB.prepare(`
    SELECT id FROM products
    WHERE stored_photos IS NULL AND is_active = 1 AND is_sold = 0
      AND (image_urls IS NOT NULL OR thumbnail_url IS NOT NULL)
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
    WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1)
      AND (embedded_at IS NULL OR (enriched_at IS NOT NULL AND enriched_at > embedded_at))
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

  // 5f. Merge the same coat listed twice onto one visible listing. Embed-time
  // detection only compares listings as they are (re)embedded, so pairs where
  // both sides were embedded long ago are never compared — sweep the recent
  // embedded listings against their vector neighbours, then a deterministic
  // title pass for listings without usable vectors.
  interface DupRow extends DuplicateKeeperRow {
    title: string;
    brand: string | null;
    size_eu: string | null;
    price_chf_cents: number | null;
    platform_id?: string;
  }
  const dropped = new Set<string>();
  const markDuplicate = async (keeperId: string, dropId: string): Promise<boolean> => {
    const res = await env.DB.prepare('UPDATE products SET duplicate_of = ? WHERE id = ? AND duplicate_of IS NULL AND is_active = 1')
      .bind(keeperId, dropId).run();
    return (res.meta.changes ?? 0) > 0;
  };
  const dupCandidates = await env.DB.prepare(`
    SELECT id, title, brand, size_eu, price_chf_cents, enriched_at, stored_photos FROM products
    WHERE is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND embedded_at IS NOT NULL
      AND (is_coat IS NULL OR is_coat = 1) AND is_fabric = 0
    ORDER BY last_seen_at DESC LIMIT 150
  `).all<DupRow>();
  for (const row of dupCandidates.results) {
    if (dropped.has(row.id)) continue;
    const matches = await similarToScored(env, row.id, 5).catch(() => []);
    for (const match of matches) {
      if (dropped.has(row.id) || dropped.has(match.id)) break;
      // Cross-platform only, as in indexListings: a same-platform neighbour
      // may be a different coat, not a re-listing of this one.
      const matchPlatform = match.platform || match.id.split(':')[0];
      if (matchPlatform === row.id.split(':')[0]) continue;
      const other = await env.DB.prepare(`
        SELECT id, title, brand, size_eu, price_chf_cents, enriched_at, stored_photos, is_active, duplicate_of, is_fabric
        FROM products WHERE id = ?
      `).bind(match.id).first<DupRow & { is_active: number; duplicate_of: string | null; is_fabric: number }>();
      if (!other?.is_active || other.duplicate_of || other.is_fabric) continue;
      if (!isDuplicatePair(row, other, match.score)) continue;
      const keeper = pickDuplicateKeeper(row, other);
      const drop = keeper === row.id ? other.id : row.id;
      if (await markDuplicate(keeper, drop)) {
        dropped.add(drop);
        summary.duplicatesMerged++;
      }
    }
  }
  // Title-only merges hide a listing from search, so require real evidence:
  // both sizes and both prices known (unknowns are not compatibility), on
  // top of the 0.9 title threshold below.
  const titled = await env.DB.prepare(`
    SELECT id, platform_id, title, brand, size_eu, price_chf_cents, enriched_at, stored_photos FROM products
    WHERE is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND brand IS NOT NULL AND title IS NOT NULL
      AND size_eu IS NOT NULL AND price_chf_cents IS NOT NULL
      AND (is_coat IS NULL OR is_coat = 1) AND is_fabric = 0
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
        if (dropped.has(a.id) || dropped.has(b.id)) continue;
        // Cross-platform only, as in both vector passes: identical generic
        // titles on the same platform can still be two different coats.
        if (a.platform_id && a.platform_id === b.platform_id) continue;
        if (titleSimilarity(a.title, b.title) < 0.9) continue;
        if (!isDuplicatePair(a, b)) continue;
        const keeper = pickDuplicateKeeper(a, b);
        const drop = keeper === a.id ? b.id : a.id;
        if (await markDuplicate(keeper, drop)) {
          dropped.add(drop);
          summary.duplicatesMerged++;
        }
      }
    }
  }

  console.log('Maintenance:', JSON.stringify(summary));
  return summary;
}
