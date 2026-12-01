import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, SearchFilters, ProductData, ApiResponse, PaginatedResponse } from '../types';
import { buildSearchQuery, calculateScores } from '../utils/search';
import { formatProductResponse } from '../utils/format';

export const productsRoute = new Hono<{ Bindings: Env }>();

// Search products
// Helper: accept comma-separated strings ("a,b,c") or repeated params (a=1&b=2) or arrays
const csvArray = () =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return undefined;
      if (Array.isArray(val)) return val.filter(Boolean);
      if (typeof val === 'string') return val.split(',').map(s => s.trim()).filter(Boolean);
      return val;
    },
    z.array(z.string()).optional()
  );

// Helper: coerce numeric strings ("120") to numbers
const numParam = () =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return undefined;
      if (typeof val === 'number') return val;
      if (typeof val === 'string') {
        const n = Number(val);
        return isNaN(n) ? undefined : n;
      }
      return val;
    },
    z.number().optional()
  );

const searchSchema = z.object({
  q: z.string().optional(),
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
  sortBy: z.enum(['relevance', 'price_asc', 'price_desc', 'newest', 'oldest', 'discount', 'length_desc', 'material_score']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return 1;
      const n = Number(val);
      return isNaN(n) ? 1 : n;
    },
    z.number().min(1).default(1)
  ),
  limit: z.preprocess(
    (val) => {
      if (val === undefined || val === null || val === '') return 24;
      const n = Number(val);
      return isNaN(n) ? 24 : n;
    },
    z.number().min(1).max(100).default(24)
  ),
});

productsRoute.get('/search', zValidator('query', searchSchema), async (c) => {
  const rawFilters = c.req.valid('query') as SearchFilters;

  // Friendly aliases: minLength (cm), maxLength (cm), maxPrice (euros) -> cents
  const filters: SearchFilters = { ...rawFilters };
  const minLength = c.req.query('minLength');
  if (minLength && !isNaN(Number(minLength))) filters.minLengthCm = Number(minLength);
  const maxLength = c.req.query('maxLength');
  if (maxLength && !isNaN(Number(maxLength)) && !filters.minLengthCm) {
    // maxLength given without minLength: keep minLength unset unless separately provided
  }
  const maxPrice = c.req.query('maxPrice');
  if (maxPrice && !isNaN(Number(maxPrice))) filters.maxPriceCents = Math.round(Number(maxPrice) * 100);

  const page = filters.page || 1;
  const limit = filters.limit || 24;
  const offset = (page - 1) * limit;

  const startedAt = Date.now();

  try {
    // Build the search query
    const { query, params } = buildSearchQuery(filters);
    
    // Get total count
    const countQuery = query.replace('SELECT *', 'SELECT COUNT(*) as total');
    const countResult = await c.env.DB.prepare(countQuery).bind(...params).first<{ total: number }>();
    const total = countResult?.total || 0;
    
    // Get paginated results
    const dataQuery = `${query} LIMIT ? OFFSET ?`;
    const dataParams = [...params, limit, offset];
    const { results: products } = await c.env.DB.prepare(dataQuery).bind(...dataParams).all<ProductData>();
    
    // Format and score products
    const formattedProducts = products.map(p => formatProductResponse(p));
    
    // Calculate scores for relevance sorting
    const scoredProducts = formattedProducts.map(p => ({
      ...p,
      ...calculateScores(p, filters),
    })) as Array<Record<string, any>>;
    
    // Sort results. Default (relevance) is highest total score first.
    scoredProducts.sort((a, b) => {
      const order = filters.sortOrder === 'asc' ? 1 : -1;
      let comparison = 0;

      switch (filters.sortBy) {
        case 'price_asc':
        case 'price_desc':
          comparison = (Number(a.priceCurrentCents) || 0) - (Number(b.priceCurrentCents) || 0);
          break;
        case 'newest':
          comparison = new Date(String(b.listedAt || 0)).getTime() - new Date(String(a.listedAt || 0)).getTime();
          break;
        case 'oldest':
          comparison = new Date(String(a.listedAt || 0)).getTime() - new Date(String(b.listedAt || 0)).getTime();
          break;
        case 'discount':
          comparison = (Number(b.discountPct) || 0) - (Number(a.discountPct) || 0);
          break;
        case 'length_desc':
          comparison = (Number(b.lengthCm) || 0) - (Number(a.lengthCm) || 0);
          break;
        case 'material_score':
          comparison = (Number(b.materialScore) || 0) - (Number(a.materialScore) || 0);
          break;
        case 'relevance':
        default:
          comparison = (Number(b.totalScore) || 0) - (Number(a.totalScore) || 0);
          break;
      }

      return comparison * order;
    });

    // Flat SearchResult shape expected by the frontend:
    // { products, total, page, limit, totalPages, queryTimeMs }
    return c.json({
      data: {
        products: scoredProducts,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        queryTimeMs: Date.now() - startedAt,
      },
      error: null,
      meta: {
        timestamp: new Date().toISOString(),
        requestId: crypto.randomUUID(),
      },
    });
  } catch (error) {
    console.error('Search error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Search failed',
    }, 500);
  }
});

// Get single product
productsRoute.get('/:id', async (c) => {
  const id = c.req.param('id');
  
  try {
    const product = await c.env.DB.prepare(
      'SELECT * FROM products WHERE id = ? AND is_active = 1 AND is_sold = 0'
    ).bind(id).first<ProductData>();
    
    if (!product) {
      return c.json({
        data: null,
        error: 'Product not found',
      }, 404);
    }

    return c.json({
      data: formatProductResponse(product),
      error: null,
    });
  } catch (error) {
    console.error('Get product error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch product',
    }, 500);
  }
});

// Get similar products
productsRoute.get('/:id/similar', async (c) => {
  const id = c.req.param('id');
  const limit = parseInt(c.req.query('limit') || '12');
  
  try {
    const product = await c.env.DB.prepare(
      'SELECT * FROM products WHERE id = ?'
    ).bind(id).first<ProductData>();
    
    if (!product) {
      return c.json({
        data: null,
        error: 'Product not found',
      }, 404);
    }

    // Find similar products based on brand, materials, size
    const similar = await c.env.DB.prepare(`
      SELECT * FROM products 
      WHERE id != ? 
        AND is_active = 1 
        AND is_sold = 0
        AND (
          brand = ? 
          OR (material_cashmere_pct > 0 AND ? > 0)
          OR (material_alpaca_pct > 0 AND ? > 0)
          OR (material_vicuna_pct > 0 AND ? > 0)
          OR (material_camel_hair_pct > 0 AND ? > 0)
        )
        AND size_eu = ?
      ORDER BY total_score DESC
      LIMIT ?
    `).bind(
      id,
      product.brand || '',
      product.materialCashmerePct,
      product.materialAlpacaPct,
      product.materialVicunaPct,
      product.materialCamelHairPct,
      product.sizeEu || '',
      limit
    ).all<ProductData>();

    return c.json({
      data: similar.results.map(formatProductResponse),
      error: null,
    });
  } catch (error) {
    console.error('Similar products error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch similar products',
    }, 500);
  }
});

// Get price history
productsRoute.get('/:id/price-history', async (c) => {
  const id = c.req.param('id');
  
  try {
    const history = await c.env.DB.prepare(`
      SELECT price_cents, currency, recorded_at 
      FROM price_history 
      WHERE product_id = ? 
      ORDER BY recorded_at DESC
    `).bind(id).all<{ price_cents: number; currency: string; recorded_at: string }>();

    return c.json({
      data: history.results,
      error: null,
    });
  } catch (error) {
    console.error('Price history error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch price history',
    }, 500);
  }
});

// Get facets for filter UI
productsRoute.get('/facets', async (c) => {
  try {
    const [platforms, brands, materials, conditions, sizes] = await Promise.all([
      c.env.DB.prepare(`
        SELECT platform_id, COUNT(*) as count 
        FROM products 
        WHERE is_active = 1 AND is_sold = 0 
        GROUP BY platform_id
      `).all<{ platform_id: string; count: number }>(),
      
      c.env.DB.prepare(`
        SELECT brand, COUNT(*) as count 
        FROM products 
        WHERE is_active = 1 AND is_sold = 0 AND brand IS NOT NULL
        GROUP BY brand 
        ORDER BY count DESC 
        LIMIT 50
      `).all<{ brand: string; count: number }>(),
      
      c.env.DB.prepare(`
        SELECT 
          SUM(CASE WHEN material_cashmere_pct > 0 THEN 1 ELSE 0 END) as cashmere,
          SUM(CASE WHEN material_alpaca_pct > 0 THEN 1 ELSE 0 END) as alpaca,
          SUM(CASE WHEN material_camel_hair_pct > 0 THEN 1 ELSE 0 END) as camel_hair,
          SUM(CASE WHEN material_vicuna_pct > 0 THEN 1 ELSE 0 END) as vicuna,
          SUM(CASE WHEN material_wool_pct > 0 THEN 1 ELSE 0 END) as wool,
          SUM(CASE WHEN material_silk_pct > 0 THEN 1 ELSE 0 END) as silk
        FROM products 
        WHERE is_active = 1 AND is_sold = 0
      `).first<Record<string, number>>(),
      
      c.env.DB.prepare(`
        SELECT condition, COUNT(*) as count 
        FROM products 
        WHERE is_active = 1 AND is_sold = 0 AND condition IS NOT NULL
        GROUP BY condition 
        ORDER BY count DESC
      `).all<{ condition: string; count: number }>(),
      
      c.env.DB.prepare(`
        SELECT size_eu, COUNT(*) as count 
        FROM products 
        WHERE is_active = 1 AND is_sold = 0 AND size_eu IS NOT NULL
        GROUP BY size_eu 
        ORDER BY 
          CASE 
            WHEN size_eu GLOB '[0-9]*' THEN CAST(size_eu AS INTEGER)
            ELSE 999
          END
      `).all<{ size_eu: string; count: number }>(),
    ]);

    return c.json({
      data: {
        platforms: Object.fromEntries(platforms.results.map(p => [p.platform_id, p.count])),
        brands: Object.fromEntries(brands.results.map(b => [b.brand, b.count])),
        materials: materials || {},
        conditions: Object.fromEntries(conditions.results.map(c => [c.condition, c.count])),
        sizes: Object.fromEntries(sizes.results.map(s => [s.size_eu, s.count])),
      },
      error: null,
    });
  } catch (error) {
    console.error('Facets error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch facets',
    }, 500);
  }
});