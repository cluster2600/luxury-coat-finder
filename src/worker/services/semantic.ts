import type { Env } from '../types';
import { runAi } from '../utils/ai';
import { sizeIncludes } from '../utils/parse';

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

interface ListingForEmbedding {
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
    SELECT id, platform_id, title, brand, description, color_primary, size_eu, price_chf_cents,
      material_cashmere_pct, material_alpaca_pct, material_camel_hair_pct, material_vicuna_pct, material_mohair_pct, material_wool_pct, material_silk_pct
    FROM products WHERE id IN (${productIds.map(() => '?').join(',')})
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
      const other = await env.DB.prepare('SELECT id, brand, size_eu, price_chf_cents, is_active FROM products WHERE id = ?')
        .bind(otherId)
        .first<{ id: string; brand: string | null; size_eu: string | null; price_chf_cents: number | null; is_active: number }>();
      if (!other?.is_active) continue;
      if ((row.brand || '').toLowerCase() !== (other.brand || '').toLowerCase()) continue;
      if (row.size_eu && other.size_eu && row.size_eu !== other.size_eu
        && !sizeIncludes(other.size_eu, Number(row.size_eu)) && !sizeIncludes(row.size_eu, Number(other.size_eu))) continue;
      if (row.price_chf_cents && other.price_chf_cents) {
        const ratio = Math.max(row.price_chf_cents, other.price_chf_cents) / Math.min(row.price_chf_cents, other.price_chf_cents);
        if (ratio > DUPLICATE_PRICE_RATIO) continue;
      }
      // Deterministic: the alphabetically first id stays visible, the other is hidden.
      const [keep, drop] = [row.id, other.id].sort();
      await env.DB.prepare('UPDATE products SET duplicate_of = ? WHERE id = ? AND duplicate_of IS NULL').bind(keep, drop).run();
      duplicates += 1;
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
  topK = Math.min(topK, 49);
  const id = await vectorId(productId);
  const [stored] = await env.VECTORIZE.getByIds([id]);
  if (!stored?.values) return [];
  const result = await env.VECTORIZE.query(Array.from(stored.values as ArrayLike<number>), { topK: topK + 1, returnMetadata: 'all' });
  return result.matches
    .map(match => String(match.metadata?.productId ?? ''))
    .filter(other => other && other !== productId);
}
