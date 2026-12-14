import { Hono } from 'hono';
import type { Env } from '../types';
import { platformStatus } from '../utils/governor-client';

export const statsRoute = new Hono<{ Bindings: Env }>();

statsRoute.get('/', async (c) => {
  try {
    const [
      totalProducts,
      totalPlatforms,
      lastScrape,
      materialsBreakdown,
      topBrands,
      priceStats,
      recentActivity,
    ] = await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) as count FROM products WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1)').first<{ count: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as count FROM platforms WHERE is_active = 1').first<{ count: number }>(),
      c.env.DB.prepare('SELECT MAX(completed_at) as last_scrape FROM scrape_jobs WHERE status = \'completed\'').first<{ last_scrape: string }>(),
      c.env.DB.prepare(`
        SELECT 
          SUM(CASE WHEN material_cashmere_pct <> 0 THEN 1 ELSE 0 END) as cashmere,
          SUM(CASE WHEN material_alpaca_pct <> 0 THEN 1 ELSE 0 END) as alpaca,
          SUM(CASE WHEN material_camel_hair_pct <> 0 THEN 1 ELSE 0 END) as camel_hair,
          SUM(CASE WHEN material_vicuna_pct <> 0 THEN 1 ELSE 0 END) as vicuna,
          SUM(CASE WHEN material_wool_pct <> 0 THEN 1 ELSE 0 END) as wool,
          SUM(CASE WHEN material_silk_pct <> 0 THEN 1 ELSE 0 END) as silk
        FROM products WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1)
      `).first<Record<string, number>>(),
      c.env.DB.prepare(`
        SELECT brand, COUNT(*) as count 
        FROM products 
        WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1) AND brand IS NOT NULL
        GROUP BY brand 
        ORDER BY count DESC 
        LIMIT 10
      `).all<{ brand: string; count: number }>(),
      c.env.DB.prepare(`
        SELECT 
          MIN(price_chf_cents) as min_price,
          MAX(price_chf_cents) as max_price,
          AVG(price_chf_cents) as avg_price
        FROM products 
        WHERE is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1) AND price_chf_cents IS NOT NULL
      `).first<Record<string, number>>(),
      c.env.DB.prepare(`
        SELECT 
          DATE(scraped_at) as date,
          COUNT(*) as products_scraped
        FROM products 
        WHERE is_active = 1 
        GROUP BY DATE(scraped_at) 
        ORDER BY date DESC 
        LIMIT 30
      `).all<{ date: string; products_scraped: number }>(),
    ]);

    return c.json({
      data: {
        overview: {
          totalProducts: totalProducts?.count || 0,
          totalPlatforms: totalPlatforms?.count || 0,
          lastScrape: lastScrape?.last_scrape || null,
        },
        materialsBreakdown: materialsBreakdown || {},
        topBrands: topBrands.results,
        priceStats: priceStats || {},
        recentActivity: recentActivity.results,
      },
      error: null,
    });
  } catch (error) {
    console.error('Stats error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch stats',
    }, 500);
  }
});

// Scraping health: per-platform governor state, data coverage, last search job.
statsRoute.get('/health', async (c) => {
  try {
    const platforms = await c.env.DB.prepare('SELECT id, display_name FROM platforms WHERE is_active = 1 ORDER BY id')
      .all<{ id: string; display_name: string }>();
    const coverage = await c.env.DB.prepare(`
      SELECT platform_id,
        COUNT(*) AS listings,
        SUM(enriched_at IS NOT NULL) AS page_read,
        SUM(size_eu IS NOT NULL) AS size_known,
        SUM(length_cm IS NOT NULL) AS length_known,
        SUM(visual_checked_at IS NOT NULL) AS photo_checked,
        SUM(stored_photos IS NOT NULL) AS photos_stored,
        SUM(label_checked_at IS NOT NULL) AS label_checked,
        SUM(enriched_at IS NOT NULL AND label_checked_at IS NULL) AS awaiting_label,
        SUM(label_corrections IS NOT NULL AND json_valid(label_corrections) AND json_array_length(label_corrections) > 0) AS corrections,
        SUM(duplicate_of IS NOT NULL) AS duplicates_hidden,
        SUM(is_coat = 0) AS not_coats,
        SUM((is_coat IS NULL OR is_coat = 1) AND (gender IS NULL OR gender <> 'women') AND (cut IS NULL OR cut <> 'short') AND is_black = 0) AS candidates
      FROM products WHERE is_active = 1 AND is_sold = 0 GROUP BY platform_id
    `).all<Record<string, number | string>>();
    const lastJobs = await c.env.DB.prepare(`
      SELECT platform_id, status, products_found, completed_at, substr(error_message, 1, 200) AS error
      FROM scrape_jobs j
      WHERE job_type = 'search' AND completed_at = (SELECT MAX(completed_at) FROM scrape_jobs k WHERE k.platform_id = j.platform_id AND k.job_type = 'search')
    `).all<Record<string, unknown>>();

    const byPlatform = await Promise.all(platforms.results.map(async platform => ({
      id: platform.id,
      name: platform.display_name,
      governor: await platformStatus(c.env, platform.id).catch(() => null),
      coverage: coverage.results.find(row => row.platform_id === platform.id) ?? null,
      lastSearch: lastJobs.results.find(row => row.platform_id === platform.id) ?? null,
    })));
    return c.json({ data: { platforms: byPlatform, timestamp: new Date().toISOString() }, error: null });
  } catch (error) {
    console.error('Health error:', error);
    return c.json({ data: null, error: 'Failed to fetch health' }, 500);
  }
});

// Real-time stats for dashboard
statsRoute.get('/realtime', async (c) => {
  try {
    const [activeJobs, pendingJobs, productsToday, errorsToday] = await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) as count FROM scrape_jobs WHERE status = \'running\'').first<{ count: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as count FROM scrape_jobs WHERE status = \'pending\'').first<{ count: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as count FROM products WHERE DATE(scraped_at) = DATE(\'now\')').first<{ count: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as count FROM scrape_jobs WHERE status = \'failed\' AND DATE(completed_at) = DATE(\'now\')').first<{ count: number }>(),
    ]);

    return c.json({
      data: {
        activeJobs: activeJobs?.count || 0,
        pendingJobs: pendingJobs?.count || 0,
        productsToday: productsToday?.count || 0,
        errorsToday: errorsToday?.count || 0,
        timestamp: new Date().toISOString(),
      },
      error: null,
    });
  } catch (error) {
    console.error('Realtime stats error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch realtime stats',
    }, 500);
  }
});