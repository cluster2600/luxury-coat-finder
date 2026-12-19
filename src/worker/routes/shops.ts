import { Hono } from 'hono';
import type { Env } from '../types';

export const shopsRoute = new Hono<{ Bindings: Env }>();

// A small public directory, fetched once so filtering never queries D1 per keystroke.
// Keep observations separate from live products, including when the item has sold.
shopsRoute.get('/', async c => {
  const db = c.env.DB;
  const [shops, finds] = await Promise.all([
    db.prepare(`
      SELECT id, country, kind, priority, name, location, channel, focus, armani,
             channel IN ('Shop','Listings','Catalogue','Marketplace','Classifieds') AS online,
             url, notes, links, checked_on
      FROM shops
      ORDER BY priority, CASE kind WHEN 'resale' THEN 0 WHEN 'market' THEN 1 ELSE 2 END, id
    `).all<{ links: string }>(),
    db.prepare(`
      SELECT f.id, f.maker_id, f.shop_id, s.name AS shop, COALESCE(s.country, f.market) AS country,
             f.category, f.status, f.name, f.url, f.photo_url, f.photo_rotation, f.currency, f.price_cents,
             f.size_evidence, f.jacket_cm, f.trousers_cm, f.offer, f.notes, f.links, f.checked_on
      FROM shop_finds f LEFT JOIN shops s ON s.id = f.shop_id
      ORDER BY f.status <> 'listed', f.id
    `).all<{ links: string }>(),
  ]);

  const withLinks = (row: { links: string }) => ({ ...row, links: JSON.parse(row.links) });
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json({ data: { shops: shops.results.map(withLinks), finds: finds.results.map(withLinks) }, error: null });
});
