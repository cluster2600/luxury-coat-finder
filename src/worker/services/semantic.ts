import type { Env } from '../types';
import { runAi } from '../utils/ai';
import { normaliseBrand, sizeIncludes } from '../utils/parse';

/**
 * Meaning-based search, "similar coats" and cross-platform duplicate
 * detection with Vectorize + Workers AI embeddings. bge-m3 is multilingual,
 * so "cappotto lungo cammello" and "long camel coat" land close together.
 */
export const EMBEDDING_MODEL = '@cf/baai/bge-m3';
/** Below this cosine similarity a vector match is not shown for a text query. */
const QUERY_MIN_SCORE = 0.5;
/** Duplicates must be near-identical descriptions… */
const DUPLICATE_MIN_SCORE = 0.96;
/** …and priced within this ratio (CHF). */
const DUPLICATE_PRICE_RATIO = 1.35;

interface ListingForEmbedding extends DuplicatePairRow {
  id: string;
  platform_id: string;
  title: string;
  brand: string | null;
  description: string | null;
  color_primary: string | null;
  size_eu: string | null;
  price_chf_cents: number | null;
  material_cashmere_pct: number;
  material_alpaca_pct: number;
  material_camel_hair_pct: number;
  material_vicuna_pct: number;
  material_mohair_pct: number;
  material_wool_pct: number;
  material_silk_pct: number;
  enriched_at?: string | null;
  stored_photos?: string | null;
}

/** Vectorize ids are limited to 64 bytes. */
export async function vectorId(productId: string): Promise<string> {
  if (new TextEncoder().encode(productId).length <= 64) return productId;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(productId)));
  return `h:${[...digest].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 60)}`;
}

export function embeddingText(row: ListingForEmbedding): string {
  const fibres = [
    ['cashmere', row.material_cashmere_pct], ['alpaca', row.material_alpaca_pct], ['camel hair', row.material_camel_hair_pct],
    ['vicuña', row.material_vicuna_pct], ['mohair', row.material_mohair_pct], ['wool', row.material_wool_pct], ['silk', row.material_silk_pct],
  ].filter(([, pct]) => Number(pct) !== 0).map(([name, pct]) => (Number(pct) > 0 ? `${pct}% ${name}` : name));
  return [
    row.brand && !row.title.toLowerCase().includes(row.brand.toLowerCase()) ? row.brand : null,
    row.title,
    fibres.length ? `Fabric: ${fibres.join(', ')}` : null,
    row.color_primary ? `Colour: ${row.color_primary}` : null,
    row.description ? row.description.slice(0, 400) : null,
  ].filter(Boolean).join('. ');
}

async function embed(env: Pick<Env, 'AI'>, texts: string[], kind: string): Promise<number[][]> {
  const result = await runAi(env, EMBEDDING_MODEL, { text: texts }, { kind });
  // bge-m3 answers { data: number[][] } for text input ({ response } for context mode).
  const vectors = (result?.data ?? result?.response ?? []) as number[][];
  if (!Array.isArray(vectors) || vectors.length !== texts.length || !Array.isArray(vectors[0])) {
    console.warn('Unexpected embedding output', JSON.stringify(result).slice(0, 300));
    return [];
  }
  return vectors;
}

/**
 * Embeds and upserts a batch of listings, then marks near-identical listings
 * on other platforms as duplicates (the later one points at the earlier one).
 */
export async function indexListings(env: Pick<Env, 'AI' | 'DB' | 'VECTORIZE'>, productIds: string[]): Promise<{ indexed: number; duplicates: number }> {
  if (productIds.length === 0) return { indexed: 0, duplicates: 0 };
  const rows = await env.DB.prepare(`
    SELECT id, platform_id, title, brand, description, color_primary, size_eu, size_length, garment, suit_set, gender, closure, price_chf_cents,
      material_cashmere_pct, material_alpaca_pct, material_camel_hair_pct, material_vicuna_pct, material_mohair_pct, material_wool_pct, material_silk_pct,
      enriched_at, stored_photos
    FROM products WHERE is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND id IN (${productIds.map(() => '?').join(',')})
  `).bind(...productIds).all<ListingForEmbedding>();
  if (rows.results.length === 0) return { indexed: 0, duplicates: 0 };

  const vectors = await embed(env, rows.results.map(embeddingText), 'embed');
  const now = new Date().toISOString();
  const items = await Promise.all(rows.results.map(async (row, index) => ({
    id: await vectorId(row.id),
    values: vectors[index],
    metadata: { platform: row.platform_id, productId: row.id },
  })));
  const valid = items.filter(item => Array.isArray(item.values) && item.values.length > 0);
  if (valid.length === 0) return { indexed: 0, duplicates: 0 };
  const mutation = await env.VECTORIZE.upsert(valid as any);
  console.log(`Vectorize upsert: ${valid.length} vectors (dim ${valid[0].values.length})`, JSON.stringify(mutation));
  // Only listings whose vector was actually sent count as indexed.
  const indexedIds = new Set(rows.results.filter((_, index) => vectors[index]?.length).map(row => row.id));
  await env.DB.batch([...indexedIds].map(productId => env.DB.prepare('UPDATE products SET embedded_at = ? WHERE id = ?').bind(now, productId)));

  // Duplicate detection: nearest neighbours on *other* platforms.
  let duplicates = 0;
  for (const [index, row] of rows.results.entries()) {
    if (!vectors[index]?.length) continue;
    const matches = await env.VECTORIZE.query(vectors[index], { topK: 5, returnMetadata: 'all' });
    for (const match of matches.matches) {
      const otherId = String(match.metadata?.productId ?? '');
      const otherPlatform = String(match.metadata?.platform ?? '');
      if (!otherId || otherId === row.id || otherPlatform === row.platform_id || match.score < DUPLICATE_MIN_SCORE) continue;
      const other = await env.DB.prepare('SELECT id, title, brand, size_eu, size_length, garment, suit_set, gender, closure, price_chf_cents, is_active, enriched_at, stored_photos FROM products WHERE id = ? AND is_sold = 0 AND duplicate_of IS NULL')
        .bind(otherId)
        .first<DuplicatePairRow & DuplicateKeeperRow & { is_active: number }>();
      if (!other?.is_active) continue;
      if (!isDuplicatePair(row, other, match.score)) continue;
      const keep = pickDuplicateKeeper({ id: row.id, enriched_at: row.enriched_at ?? null, stored_photos: row.stored_photos ?? null }, other);
      const drop = keep === row.id ? other.id : row.id;
      if (await markDuplicate(env, keep, drop)) duplicates++;
      if (drop === row.id) break;
    }
  }
  return { indexed: valid.length, duplicates };
}

/** Product ids whose meaning matches a free-text query, best first, with similarity. */
/** Vectorize allows at most 50 results per query when metadata is returned. */
export async function semanticMatches(env: Pick<Env, 'AI' | 'VECTORIZE'>, query: string, topK = 50): Promise<Map<string, number>> {
  const [vector] = await embed(env, [query], 'query');
  if (!vector?.length) return new Map();
  const result = await env.VECTORIZE.query(vector, { topK, returnMetadata: 'all' });
  console.log(`Semantic "${query}": ${result.matches.length} matches, top scores ${result.matches.slice(0, 5).map(m => m.score.toFixed(3)).join(', ')}`);
  const scores = new Map<string, number>();
  for (const match of result.matches) {
    const productId = String(match.metadata?.productId ?? '');
    if (productId && match.score >= QUERY_MIN_SCORE) scores.set(productId, match.score);
  }
  return scores;
}

/** Nearest listings to one listing (for "similar coats"). */
export async function similarTo(env: Pick<Env, 'VECTORIZE'>, productId: string, topK = 30): Promise<string[]> {
  return (await similarToScored(env, productId, topK)).map(match => match.id);
}

/** Nearest listings to one listing, with similarity scores and platforms. */
export async function similarToScored(
  env: Pick<Env, 'VECTORIZE'>,
  productId: string,
  topK = 30,
): Promise<Array<{ id: string; score: number; platform: string }>> {
  topK = Math.min(topK, 49);
  const id = await vectorId(productId);
  if ('LOCAL_MODE' in env && env.LOCAL_MODE) return [];
  const [stored] = await env.VECTORIZE.getByIds([id]);
  if (!stored?.values) return [];
  const result = await env.VECTORIZE.query(Array.from(stored.values as ArrayLike<number>), { topK: topK + 1, returnMetadata: 'all' });
  return result.matches
    .map(match => ({
      id: String(match.metadata?.productId ?? ''),
      score: Number(match.score ?? 0),
      platform: String(match.metadata?.platform ?? ''),
    }))
    .filter(match => match.id && match.id !== productId);
}

export interface DuplicatePairRow {
  garment?: string | null;
  suit_set?: string | null;
  gender?: string | null;
  closure?: string | null;
  size_length?: string | null;
  brand: string | null;
  title?: string | null;
  size_eu: string | null;
  price_chf_cents: number | null;
}

/** Word tokens of a title, accents stripped, for title-similarity checks. */
export function titleTokens(text: string): Set<string> {
  const plain = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  return new Set(plain.split(/[^\p{L}\p{N}]+/iu).filter(token => token.length >= 3));
}

/** Jaccard similarity of two titles' word sets (0 when either has no words). */
export function titleSimilarity(a: string, b: string): number {
  const tokensA = titleTokens(a);
  const tokensB = titleTokens(b);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let shared = 0;
  for (const token of tokensA) if (tokensB.has(token)) shared++;
  return shared / (tokensA.size + tokensB.size - shared);
}

/**
 * Are two listings the same garment listed twice? Near-identical embedding
 * scores, compatible brand/size, and prices within DUPLICATE_PRICE_RATIO.
 * Brands must match after normalisation, unless the titles are near-identical.
 */
export function isDuplicatePair(a: DuplicatePairRow, b: DuplicatePairRow, score?: number): boolean {
  if (score !== undefined && score < DUPLICATE_MIN_SCORE) return false;
  if (a.garment !== b.garment) return false;
  if (a.garment === 'suit' && SUIT_FIELDS.some(key => (a[key] ?? null) !== (b[key] ?? null))) return false;
  if (a.size_length && b.size_length && a.size_length !== b.size_length) return false;
  if (!a.size_eu || !b.size_eu || !a.price_chf_cents || !b.price_chf_cents) return false;
  const brandA = (normaliseBrand(a.brand) ?? '').toLowerCase();
  const brandB = (normaliseBrand(b.brand) ?? '').toLowerCase();
  if (brandA !== brandB) {
    if (!a.title || !b.title || titleSimilarity(a.title, b.title) < 0.9) return false;
  }
  if (a.size_eu && b.size_eu && a.size_eu !== b.size_eu
    && !sizeIncludes(b.size_eu, Number(a.size_eu)) && !sizeIncludes(a.size_eu, Number(b.size_eu))) {
    return false;
  }
  if (a.price_chf_cents && b.price_chf_cents) {
    const ratio = Math.max(a.price_chf_cents, b.price_chf_cents) / Math.min(a.price_chf_cents, b.price_chf_cents);
    if (ratio > DUPLICATE_PRICE_RATIO) return false;
  }
  return true;
}

// Never hide explicit tailoring evidence behind an unknown value. Recheck these
// fields in the write as a detail or label read may have finished meanwhile.
const SUIT_FIELDS = ['suit_set', 'size_eu', 'size_length', 'gender', 'closure'] as const;
const compatibleKeeper = `p.is_active = 1 AND p.is_sold = 0 AND p.duplicate_of IS NULL
  AND p.platform_id <> products.platform_id AND p.garment IS products.garment
  AND (p.garment <> 'suit' OR (p.is_fabric = 0 AND products.is_fabric = 0 AND p.size_eu IS NOT NULL
    AND ${SUIT_FIELDS.map(k => 'p.' + k + ' IS products.' + k).join(' AND ')}))`;

export async function markDuplicate(env: Pick<Env, 'DB'>, keeper: string, drop: string) {
  const result = await env.DB.prepare(`UPDATE products SET duplicate_of = ?
    WHERE id = ? AND duplicate_of IS NULL AND is_active = 1 AND is_sold = 0
      AND EXISTS (SELECT 1 FROM products p WHERE p.id = ? AND ${compatibleKeeper})`)
    .bind(keeper, drop, keeper).run();
  return Boolean(result.meta.changes);
}

export async function releaseInvalidDuplicates(env: Pick<Env, 'DB'>) {
  await env.DB.prepare(`UPDATE products SET duplicate_of = NULL WHERE duplicate_of IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM products p WHERE p.id = products.duplicate_of AND ${compatibleKeeper})`).run();
}

export interface DuplicateKeeperRow {
  id: string;
  enriched_at?: string | null;
  stored_photos?: string | null;
}

/**
 * Which of two duplicate listings stays visible: the one we know more about
 * (detail page read, photos stored), then the alphabetically first id —
 * deterministic, matching the earlier alphabetical rule on ties.
 */
export function pickDuplicateKeeper(a: DuplicateKeeperRow, b: DuplicateKeeperRow): string {
  const quality = (row: DuplicateKeeperRow) => (row.enriched_at ? 2 : 0) + (row.stored_photos ? 1 : 0);
  const diff = quality(a) - quality(b);
  if (diff !== 0) return diff > 0 ? a.id : b.id;
  return [a.id, b.id].sort()[0];
}
