import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, ProductData } from '../types';
import { requireOwner } from '../utils/auth';
import { formatProductResponse } from '../utils/format';
import { DEFAULT_PREFERENCES, getPreferences, OWNER_ID, savePreferences } from '../services/preferences';
import { enqueueEnrich } from '../services/scraper';

/** Owner-only endpoints: preferences, saved coats, alerts. All need the bearer token. */
export const meRoute = new Hono<{ Bindings: Env }>();
meRoute.use('*', requireOwner);

meRoute.get('/', c => c.json({ data: { authenticated: true }, error: null }));

meRoute.get('/preferences', async (c) => {
  return c.json({ data: await getPreferences(c.env), error: null });
});

const preferencesSchema = z.object({
  targetMaterials: z.array(z.enum(['cashmere', 'alpaca', 'camel_hair', 'vicuna', 'yak', 'guanaco', 'qiviut', 'llama', 'mohair', 'wool', 'silk'])).max(11),
  excludedColors: z.array(z.string().max(30)).max(20),
  targetSizeEu: z.string().regex(/^\d{2}$/),
  minLengthCm: z.number().min(0).max(200),
  maxPriceCents: z.number().int().positive().nullable(),
  preferredBrands: z.array(z.string().max(80)).max(50),
  preferredConditions: z.array(z.string().max(60)).max(20),
  notificationsEnabled: z.boolean(),
}).partial();

meRoute.put('/preferences', zValidator('json', preferencesSchema), async (c) => {
  const current = await getPreferences(c.env);
  const next = { ...DEFAULT_PREFERENCES, ...current, ...c.req.valid('json') };
  await savePreferences(c.env, next);
  return c.json({ data: next, error: null });
});

meRoute.get('/saved', async (c) => {
  const saved = await c.env.DB.prepare(`
    SELECT p.*, s.saved_at AS saved_at_ref, s.notes AS saved_notes
    FROM saved_products s JOIN products p ON p.id = s.product_id
    WHERE s.user_id = ?
    ORDER BY s.saved_at DESC
  `).bind(OWNER_ID).all<ProductData & { saved_at_ref: string; saved_notes: string | null }>();

  return c.json({
    data: saved.results.map(row => ({ ...formatProductResponse(row), savedAt: row.saved_at_ref, notes: row.saved_notes })),
    error: null,
  });
});

meRoute.post('/saved', zValidator('json', z.object({ productId: z.string().min(1), notes: z.string().max(2000).optional() })), async (c) => {
  const { productId, notes } = c.req.valid('json');
  const product = await c.env.DB.prepare('SELECT id, platform_id FROM products WHERE id = ?').bind(productId).first<{ id: string; platform_id: string }>();
  if (!product) return c.json({ data: null, error: 'Product not found' }, 404);

  const now = new Date().toISOString();
  const result = await c.env.DB.prepare(`
    INSERT OR IGNORE INTO saved_products (id, user_id, product_id, saved_at, notes) VALUES (?, ?, ?, ?, ?)
  `).bind(crypto.randomUUID(), OWNER_ID, productId, now, notes || null).run();
  if (!result.meta.changes) return c.json({ data: null, error: 'Already saved' }, 409);

  // Start price tracking straight away.
  await enqueueEnrich(c.env, product.platform_id, [productId]);
  return c.json({ data: { productId, savedAt: now, notes: notes || null }, error: null }, 201);
});

meRoute.delete('/saved/:productId', async (c) => {
  await c.env.DB.prepare('DELETE FROM saved_products WHERE user_id = ? AND product_id = ?')
    .bind(OWNER_ID, c.req.param('productId'))
    .run();
  return c.json({ data: { success: true }, error: null });
});

meRoute.get('/alerts', async (c) => {
  const limit = Math.min(Math.max(parseInt(c.req.query('limit') || '50', 10) || 50, 1), 200);
  const rows = await c.env.DB.prepare(`
    SELECT a.id AS alert_id, a.kind, a.product_id AS alert_product_id, a.message, a.created_at AS alert_created_at, a.read_at, p.*
    FROM alerts a LEFT JOIN products p ON p.id = a.product_id
    WHERE a.user_id = ?
    ORDER BY a.created_at DESC
    LIMIT ?
  `).bind(OWNER_ID, limit).all<Record<string, any>>();

  return c.json({
    data: rows.results.map(row => ({
      id: row.alert_id,
      kind: row.kind,
      productId: row.alert_product_id,
      message: row.message,
      createdAt: row.alert_created_at,
      readAt: row.read_at,
      product: row.id ? formatProductResponse(row as ProductData) : null,
    })),
    error: null,
  });
});

meRoute.post('/alerts/read-all', async (c) => {
  await c.env.DB.prepare('UPDATE alerts SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
    .bind(new Date().toISOString(), OWNER_ID)
    .run();
  return c.json({ data: { success: true }, error: null });
});
