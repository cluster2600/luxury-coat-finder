import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, SearchFilters, ProductData } from '../types';
import { brandFilterValues, buildSearchQuery, calculateScores, searchOrder } from '../utils/search';
import { formatProductResponse } from '../utils/format';
import { semanticMatches, similarTo } from '../services/semantic';

export const productsRoute = new Hono<{ Bindings: Env }>();

// Accept comma-separated strings ("a,b,c"), repeated params, or arrays.
const csvArray = () =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return undefined;
      if (Array.isArray(val)) return val.filter(Boolean);
      if (typeof val === 'string') return val.split(',').map(s => s.trim()).filter(Boolean);
      return val;
    },
    z.array(z.string()).optional(),
  );

const numParam = () =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return undefined;
      const n = Number(val);
      return Number.isNaN(n) ? undefined : n;
    },
    z.number().optional(),
  );

const intWithDefault = (fallback: number, max?: number) =>
  z.preprocess(
    (val) => {
      const n = Number(val);
      return val === undefined || val === null || val === '' || Number.isNaN(n) ? fallback : n;
    },
    max ? z.number().int().min(1).max(max) : z.number().int().min(1),
  );

const searchSchema = z.object({
  q: z.string().optional(),
  maker: z.string().max(50).optional(),
  materials: csvArray(),
  excludedColors: csvArray(),
  targetSizeEu: z.string().optional(),
  targetSizeUs: z.string().optional(),
  targetSizeUk: z.string().optional(),
  minLengthCm: numParam(),
  maxPriceCents: numParam(),
  preferredBrands: csvArray(),
  preferredConditions: csvArray(),
  shipsToCountry: z.string().optional(),
  platforms: csvArray(),
  strict: z.preprocess(val => val === true || val === 'true' || val === '1', z.boolean()).optional(),
  gender: z.enum(['men', 'any']).optional(),
  garment: z.enum(['coat', 'suit', 'any']).optional(),
  sizeLength: z.enum(['L', 'R', 'S']).optional(),
  includeShort: z.preprocess(val => val === true || val === 'true' || val === '1', z.boolean()).optional(),
  styles: csvArray(),
  sortBy: z.enum(['relevance', 'price_asc', 'price_desc', 'newest', 'oldest', 'discount', 'bargain', 'length_desc', 'material_score']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: intWithDefault(1),
  limit: intWithDefault(24, 100),
});

/**
 * Shared search (HTTP API and MCP tools): SQL filters, meaning matches,
 * scoring, sorting and pagination over the whole filtered set.
 */
export async function searchProducts(env: Env, filters: SearchFilters) {
  const page = filters.page || 1;
  const limit = filters.limit || 24;
  const startedAt = Date.now();
  if (env.LOCAL_MODE) filters.localFts = true;
  if (!env.LOCAL_MODE && env.AI && env.VECTORIZE && filters.q && filters.q.trim().length >= 3) {
    // Meaning-based matches; a Vectorize/AI hiccup falls back to word search.
    filters.semanticIds = await semanticMatches(env, filters.q.trim()).catch(error => {
      console.warn('Semantic search unavailable, using word search only:', error);
      return new Map();
    });
  }
  const { query, params } = buildSearchQuery(filters);
  const order = searchOrder(filters);
  const [count, { results }] = await Promise.all([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM (${query})`).bind(...params).first<{ n: number }>(),
    env.DB.prepare(`${query} ORDER BY ${order.sql} LIMIT ? OFFSET ?`)
      .bind(...params, ...order.params, limit, (page - 1) * limit).all<ProductData>(),
  ]);
  const total = count?.n ?? 0;
  const products = results.map(row => {
    const product = formatProductResponse(row);
    const scores = calculateScores(product, filters);
    return { ...product, ...scores, matchesCriteria: scores.totalScore > 0.5 };
  });

  return {
    products,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    queryTimeMs: Date.now() - startedAt,
  };
}

// Filtering, ordering and pagination cover the full result set in SQL.
productsRoute.get('/search', zValidator('query', searchSchema), async (c) => {
  const filters: SearchFilters = { ...(c.req.valid('query') as SearchFilters) };

  // Friendly aliases: minLength (cm), maxPrice (CHF) → cents
  const minLength = c.req.query('minLength');
  if (minLength && !Number.isNaN(Number(minLength))) filters.minLengthCm = Number(minLength);
  const maxPrice = c.req.query('maxPrice');
  if (maxPrice && !Number.isNaN(Number(maxPrice))) filters.maxPriceCents = Math.round(Number(maxPrice) * 100);

  try {
    return c.json({
      data: await searchProducts(c.env, filters),
      error: null,
      meta: { timestamp: new Date().toISOString(), requestId: crypto.randomUUID() },
    });
  } catch (error) {
    console.error('Search error:', error);
    return c.json({ data: null, error: 'Search failed' }, 500);
  }
});

// Facets for the filter UI. Declared before '/:id' so it is not caught by it.
productsRoute.get('/facets', async (c) => {
  const live = "is_active = 1 AND is_sold = 0 AND (garment = 'suit' OR is_coat IS NULL OR is_coat = 1) AND (gender IS NULL OR gender <> 'women') AND (garment = 'suit' OR cut IS NULL OR cut <> 'short')";
  try {
    const [platforms, brands, materials, conditions, sizes] = await Promise.all([
      c.env.DB.prepare(`SELECT platform_id, COUNT(*) as count FROM products WHERE ${live} GROUP BY platform_id`)
        .all<{ platform_id: string; count: number }>(),
      // Keep MANI selectable even when it falls outside the 50 most common brands.
      c.env.DB.prepare(`
        WITH counts AS (
          SELECT brand, COUNT(*) AS count, LOWER(brand) IN (SELECT value FROM json_each(?)) AS is_mani
          FROM products WHERE ${live} AND brand IS NOT NULL GROUP BY brand
        ), popular AS (
          SELECT brand, count FROM counts WHERE NOT is_mani ORDER BY count DESC LIMIT 50
        )
        SELECT 'MANI' AS brand, COALESCE(SUM(count), 0) AS count FROM counts WHERE is_mani
        UNION ALL SELECT brand, count FROM popular
      `).bind(JSON.stringify(brandFilterValues(['MANI'])))
        .all<{ brand: string; count: number }>(),
      c.env.DB.prepare(`
        SELECT
          SUM(CASE WHEN material_cashmere_pct <> 0 THEN 1 ELSE 0 END) as cashmere,
          SUM(CASE WHEN material_alpaca_pct <> 0 THEN 1 ELSE 0 END) as alpaca,
          SUM(CASE WHEN material_camel_hair_pct <> 0 THEN 1 ELSE 0 END) as camel_hair,
          SUM(CASE WHEN material_vicuna_pct <> 0 THEN 1 ELSE 0 END) as vicuna,
          SUM(CASE WHEN material_mohair_pct <> 0 THEN 1 ELSE 0 END) as mohair,
          SUM(CASE WHEN material_wool_pct <> 0 THEN 1 ELSE 0 END) as wool,
          SUM(CASE WHEN material_silk_pct <> 0 THEN 1 ELSE 0 END) as silk
        FROM products WHERE ${live}
      `).first<Record<string, number>>(),
      c.env.DB.prepare(`SELECT condition, COUNT(*) as count FROM products WHERE ${live} AND condition IS NOT NULL GROUP BY condition ORDER BY count DESC`)
        .all<{ condition: string; count: number }>(),
      c.env.DB.prepare(`
        SELECT size_eu, COUNT(*) as count FROM products WHERE ${live} AND size_eu IS NOT NULL
        GROUP BY size_eu ORDER BY CASE WHEN size_eu GLOB '[0-9]*' THEN CAST(size_eu AS INTEGER) ELSE 999 END
      `).all<{ size_eu: string; count: number }>(),
    ]);

    return c.json({
      data: {
        platforms: Object.fromEntries(platforms.results.map(p => [p.platform_id, p.count])),
        brands: Object.fromEntries(brands.results.map(b => [b.brand, b.count])),
        materials: materials || {},
        conditions: Object.fromEntries(conditions.results.map(row => [row.condition, row.count])),
        sizes: Object.fromEntries(sizes.results.map(s => [s.size_eu, s.count])),
      },
      error: null,
    });
  } catch (error) {
    console.error('Facets error:', error);
    return c.json({ data: null, error: 'Failed to fetch facets' }, 500);
  }
});

// Get single product
productsRoute.get('/:id', async (c) => {
  try {
    const product = await c.env.DB.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1 AND is_sold = 0')
      .bind(c.req.param('id'))
      .first<ProductData>();
    if (!product) return c.json({ data: null, error: 'Product not found' }, 404);
    return c.json({ data: formatProductResponse(product), error: null });
  } catch (error) {
    console.error('Get product error:', error);
    return c.json({ data: null, error: 'Failed to fetch product' }, 500);
  }
});

// Similar products: same size (when known) and a shared target fibre or brand.
productsRoute.get('/:id/similar', async (c) => {
  const id = c.req.param('id');
  const limit = Math.min(Math.max(parseInt(c.req.query('limit') || '12', 10) || 12, 1), 50);

  try {
    const row = await c.env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first<ProductData>();
    if (!row) return c.json({ data: null, error: 'Product not found' }, 404);
    const product = formatProductResponse(row);

    // Nearest listings by meaning (Vectorize), filtered like search results.
    const nearest = c.env.LOCAL_MODE ? [] : await similarTo(c.env, id, 40).catch(() => []);
    if (nearest.length > 0) {
      const rows = await c.env.DB.prepare(`
        SELECT * FROM products
        WHERE garment = ? AND id IN (${nearest.map(() => '?').join(',')})
          AND is_active = 1 AND is_sold = 0 AND duplicate_of IS NULL AND (garment = 'suit' OR is_coat IS NULL OR is_coat = 1)
          AND (gender IS NULL OR gender <> 'women') AND (garment = 'suit' OR cut IS NULL OR cut <> 'short')
      `).bind(product.garment, ...nearest).all<ProductData>();
      const byId = new Map(rows.results.map(r => [(r as any).id as string, r]));
      const ordered = nearest.map(other => byId.get(other)).filter((r): r is ProductData => Boolean(r)).slice(0, limit);
      if (ordered.length > 0) return c.json({ data: ordered.map(formatProductResponse), error: null });
    }

    const similar = await c.env.DB.prepare(`
      SELECT * FROM products
      WHERE id != ? AND garment = ? AND duplicate_of IS NULL AND is_active = 1 AND is_sold = 0 AND (garment = 'suit' OR is_coat IS NULL OR is_coat = 1)
        AND (gender IS NULL OR gender <> 'women') AND (garment = 'suit' OR cut IS NULL OR cut <> 'short')
        AND (
          (? <> '' AND brand = ?)
          OR (material_cashmere_pct <> 0 AND ? <> 0)
          OR (material_alpaca_pct <> 0 AND ? <> 0)
          OR (material_vicuna_pct <> 0 AND ? <> 0)
          OR (material_camel_hair_pct <> 0 AND ? <> 0)
          OR (material_mohair_pct <> 0 AND ? <> 0)
        )
        AND (? = '' OR size_eu = ?)
      ORDER BY (brand = ?) DESC, last_seen_at DESC
      LIMIT ?
    `).bind(
      id, product.garment,
      product.brand || '', product.brand || '',
      product.materialCashmerePct, product.materialAlpacaPct, product.materialVicunaPct, product.materialCamelHairPct, product.materialMohairPct ?? 0,
      product.sizeEu || '', product.sizeEu || '',
      product.brand || '',
      limit,
    ).all<ProductData>();

    return c.json({ data: similar.results.map(formatProductResponse), error: null });
  } catch (error) {
    console.error('Similar products error:', error);
    return c.json({ data: null, error: 'Failed to fetch similar products' }, 500);
  }
});

// Price history (listing currency)
productsRoute.get('/:id/price-history', async (c) => {
  try {
    const history = await c.env.DB.prepare(`
      SELECT price_cents, currency, recorded_at FROM price_history WHERE product_id = ? ORDER BY recorded_at DESC
    `).bind(c.req.param('id')).all<{ price_cents: number; currency: string; recorded_at: string }>();
    return c.json({ data: history.results, error: null });
  } catch (error) {
    console.error('Price history error:', error);
    return c.json({ data: null, error: 'Failed to fetch price history' }, 500);
  }
});
