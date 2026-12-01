import { Hono } from 'hono';
import type { Env, PlatformConfig } from '../types';

export const platformsRoute = new Hono<{ Bindings: Env }>();

// Get all platforms
platformsRoute.get('/', async (c) => {
  try {
    const platforms = await c.env.DB.prepare(`
      SELECT * FROM platforms WHERE is_active = 1 ORDER BY scrape_priority, name
    `).all<PlatformConfig>();

    return c.json({
      data: platforms.results,
      error: null,
    });
  } catch (error) {
    console.error('Get platforms error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch platforms',
    }, 500);
  }
});

// Get single platform
platformsRoute.get('/:id', async (c) => {
  const id = c.req.param('id');
  
  try {
    const platform = await c.env.DB.prepare(`
      SELECT * FROM platforms WHERE id = ?
    `).bind(id).first<PlatformConfig>();
    
    if (!platform) {
      return c.json({
        data: null,
        error: 'Platform not found',
      }, 404);
    }

    // Get stats for this platform
    const stats = await c.env.DB.prepare(`
      SELECT 
        COUNT(*) as total_products,
        COUNT(CASE WHEN is_sold = 0 THEN 1 END) as active_products,
        MIN(price_current_cents) as min_price,
        MAX(price_current_cents) as max_price,
        AVG(price_current_cents) as avg_price,
        MAX(scraped_at) as last_scraped
      FROM products 
      WHERE platform_id = ?
    `).bind(id).first();

    return c.json({
      data: { ...platform, stats },
      error: null,
    });
  } catch (error) {
    console.error('Get platform error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch platform',
    }, 500);
  }
});

// Get platform stats
platformsRoute.get('/:id/stats', async (c) => {
  const id = c.req.param('id');
  
  try {
    const stats = await c.env.DB.prepare(`
      SELECT 
        COUNT(*) as total_products,
        COUNT(CASE WHEN is_sold = 0 THEN 1 END) as active_products,
        COUNT(CASE WHEN material_cashmere_pct > 0 THEN 1 END) as cashmere_count,
        COUNT(CASE WHEN material_alpaca_pct > 0 THEN 1 END) as alpaca_count,
        COUNT(CASE WHEN material_camel_hair_pct > 0 THEN 1 END) as camel_count,
        COUNT(CASE WHEN material_vicuna_pct > 0 THEN 1 END) as vicuna_count,
        COUNT(CASE WHEN is_black = 0 THEN 1 END) as non_black_count,
        MIN(price_current_cents) as min_price,
        MAX(price_current_cents) as max_price,
        AVG(price_current_cents) as avg_price,
        MAX(scraped_at) as last_scraped,
        MAX(listed_at) as latest_listing
      FROM products 
      WHERE platform_id = ?
    `).bind(id).first();

    // Get brand distribution
    const brands = await c.env.DB.prepare(`
      SELECT brand, COUNT(*) as count 
      FROM products 
      WHERE platform_id = ? AND is_active = 1 AND is_sold = 0 AND brand IS NOT NULL
      GROUP BY brand 
      ORDER BY count DESC 
      LIMIT 20
    `).bind(id).all<{ brand: string; count: number }>();

    // Get condition distribution
    const conditions = await c.env.DB.prepare(`
      SELECT condition, COUNT(*) as count 
      FROM products 
      WHERE platform_id = ? AND is_active = 1 AND is_sold = 0 AND condition IS NOT NULL
      GROUP BY condition 
      ORDER BY count DESC
    `).bind(id).all<{ condition: string; count: number }>();

    // Get size distribution
    const sizes = await c.env.DB.prepare(`
      SELECT size_eu, COUNT(*) as count 
      FROM products 
      WHERE platform_id = ? AND is_active = 1 AND is_sold = 0 AND size_eu IS NOT NULL
      GROUP BY size_eu 
      ORDER BY 
        CASE 
          WHEN size_eu GLOB '[0-9]*' THEN CAST(size_eu AS INTEGER)
          ELSE 999
        END
    `).bind(id).all<{ size_eu: string; count: number }>();

    return c.json({
      data: {
        overview: stats,
        brands: brands.results,
        conditions: conditions.results,
        sizes: sizes.results,
      },
      error: null,
    });
  } catch (error) {
    console.error('Platform stats error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch platform stats',
    }, 500);
  }
});

// Get recent scrape jobs for platform
platformsRoute.get('/:id/scrape-jobs', async (c) => {
  const id = c.req.param('id');
  const limit = parseInt(c.req.query('limit') || '20');
  
  try {
    const jobs = await c.env.DB.prepare(`
      SELECT * FROM scrape_jobs 
      WHERE platform_id = ? 
      ORDER BY started_at DESC 
      LIMIT ?
    `).bind(id, limit).all();

    return c.json({
      data: jobs.results,
      error: null,
    });
  } catch (error) {
    console.error('Scrape jobs error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch scrape jobs',
    }, 500);
  }
});