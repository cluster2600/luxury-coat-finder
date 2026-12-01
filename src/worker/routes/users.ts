import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import type { Env, UserPreferences } from '../types';

export const usersRoute = new Hono<{ Bindings: Env }>();

// Get user preferences
usersRoute.get('/:userId/preferences', async (c) => {
  const userId = c.req.param('userId');
  
  try {
    const prefs = await c.env.DB.prepare(`
      SELECT * FROM user_preferences WHERE user_id = ?
    `).bind(userId).first<UserPreferences>();
    
    if (!prefs) {
      // Return defaults
      return c.json({
        data: {
          id: crypto.randomUUID(),
          userId,
          targetMaterials: ['cashmere', 'alpaca', 'camel_hair', 'vicuna'],
          excludedColors: ['black'],
          targetSizeEu: '52',
          targetSizeUs: null,
          targetSizeUk: null,
          minLengthCm: 120,
          maxPriceCents: null,
          preferredBrands: [],
          preferredConditions: [],
          shipsToCountry: null,
          notificationsEnabled: 1,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        error: null,
      });
    }

    return c.json({
      data: {
        ...prefs,
        targetMaterials: JSON.parse(prefs.target_materials),
        excludedColors: JSON.parse(prefs.excluded_colors),
        preferredBrands: JSON.parse(prefs.preferred_brands),
        preferredConditions: JSON.parse(prefs.preferred_conditions),
      },
      error: null,
    });
  } catch (error) {
    console.error('Get preferences error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch preferences',
    }, 500);
  }
});

// Update user preferences
const prefsSchema = z.object({
  targetMaterials: z.array(z.string()).optional(),
  excludedColors: z.array(z.string()).optional(),
  targetSizeEu: z.string().optional(),
  targetSizeUs: z.string().optional(),
  targetSizeUk: z.string().optional(),
  minLengthCm: z.number().optional(),
  maxPriceCents: z.number().optional(),
  preferredBrands: z.array(z.string()).optional(),
  preferredConditions: z.array(z.string()).optional(),
  shipsToCountry: z.string().optional(),
  notificationsEnabled: z.number().optional(),
});

usersRoute.patch('/:userId/preferences', zValidator('json', prefsSchema), async (c) => {
  const userId = c.req.param('userId');
  const updates = c.req.valid('json');
  const now = new Date().toISOString();
  
  try {
    const existing = await c.env.DB.prepare('SELECT * FROM user_preferences WHERE user_id = ?').bind(userId).first();
    
    if (existing) {
      // Update
      const setParts: string[] = [];
      const values: unknown[] = [];
      
      if (updates.targetMaterials) {
        setParts.push('target_materials = ?');
        values.push(JSON.stringify(updates.targetMaterials));
      }
      if (updates.excludedColors) {
        setParts.push('excluded_colors = ?');
        values.push(JSON.stringify(updates.excludedColors));
      }
      if (updates.targetSizeEu) {
        setParts.push('target_size_eu = ?');
        values.push(updates.targetSizeEu);
      }
      if (updates.targetSizeUs) {
        setParts.push('target_size_us = ?');
        values.push(updates.targetSizeUs);
      }
      if (updates.targetSizeUk) {
        setParts.push('target_size_uk = ?');
        values.push(updates.targetSizeUk);
      }
      if (updates.minLengthCm !== undefined) {
        setParts.push('min_length_cm = ?');
        values.push(updates.minLengthCm);
      }
      if (updates.maxPriceCents !== undefined) {
        setParts.push('max_price_cents = ?');
        values.push(updates.maxPriceCents);
      }
      if (updates.preferredBrands) {
        setParts.push('preferred_brands = ?');
        values.push(JSON.stringify(updates.preferredBrands));
      }
      if (updates.preferredConditions) {
        setParts.push('preferred_conditions = ?');
        values.push(JSON.stringify(updates.preferredConditions));
      }
      if (updates.shipsToCountry) {
        setParts.push('ships_to_country = ?');
        values.push(updates.shipsToCountry);
      }
      if (updates.notificationsEnabled !== undefined) {
        setParts.push('notifications_enabled = ?');
        values.push(updates.notificationsEnabled);
      }
      
      setParts.push('updated_at = ?');
      values.push(now);
      values.push(userId);
      
      await c.env.DB.prepare(`UPDATE user_preferences SET ${setParts.join(', ')} WHERE user_id = ?`).bind(...values).run();
    } else {
      // Insert new
      await c.env.DB.prepare(`
        INSERT INTO user_preferences (id, user_id, target_materials, excluded_colors, target_size_eu, target_size_us, target_size_uk, min_length_cm, max_price_cents, preferred_brands, preferred_conditions, ships_to_country, notifications_enabled, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        userId,
        JSON.stringify(updates.targetMaterials || ['cashmere', 'alpaca', 'camel_hair', 'vicuna']),
        JSON.stringify(updates.excludedColors || ['black']),
        updates.targetSizeEu || '52',
        updates.targetSizeUs || null,
        updates.targetSizeUk || null,
        updates.minLengthCm || 120,
        updates.maxPriceCents || null,
        JSON.stringify(updates.preferredBrands || []),
        JSON.stringify(updates.preferredConditions || []),
        updates.shipsToCountry || null,
        updates.notificationsEnabled ?? 1,
        now,
        now
      ).run();
    }

    return c.json({ data: { success: true }, error: null });
  } catch (error) {
    console.error('Update preferences error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to update preferences',
    }, 500);
  }
});

// Saved products (watchlist)
usersRoute.get('/:userId/saved', async (c) => {
  const userId = c.req.param('userId');
  const limit = parseInt(c.req.query('limit') || '50');
  const offset = parseInt(c.req.query('offset') || '0');
  
  try {
    const saved = await c.env.DB.prepare(`
      SELECT sp.*, p.* 
      FROM saved_products sp
      JOIN products p ON sp.product_id = p.id
      WHERE sp.user_id = ? AND p.is_active = 1
      ORDER BY sp.saved_at DESC
      LIMIT ? OFFSET ?
    `).bind(userId, limit, offset).all();

    return c.json({
      data: saved.results,
      error: null,
    });
  } catch (error) {
    console.error('Get saved products error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to fetch saved products',
    }, 500);
  }
});

usersRoute.post('/:userId/saved', zValidator('json', z.object({
  productId: z.string(),
  notes: z.string().optional(),
})), async (c) => {
  const userId = c.req.param('userId');
  const { productId, notes } = c.req.valid('json');
  const now = new Date().toISOString();
  
  try {
    // Check if product exists
    const product = await c.env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(productId).first();
    if (!product) {
      return c.json({ data: null, error: 'Product not found' }, 404);
    }

    // Check if already saved
    const existing = await c.env.DB.prepare('SELECT id FROM saved_products WHERE user_id = ? AND product_id = ?').bind(userId, productId).first();
    if (existing) {
      return c.json({ data: null, error: 'Already saved' }, 409);
    }

    const saveId = crypto.randomUUID();
    await c.env.DB.prepare(`
      INSERT INTO saved_products (id, user_id, product_id, saved_at, notes)
      VALUES (?, ?, ?, ?, ?)
    `).bind(saveId, userId, productId, now, notes || null).run();

    return c.json({
      data: { id: saveId, userId, productId, savedAt: now, notes },
      error: null,
    }, 201);
  } catch (error) {
    console.error('Save product error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to save product',
    }, 500);
  }
});

usersRoute.delete('/:userId/saved/:productId', async (c) => {
  const userId = c.req.param('userId');
  const productId = c.req.param('productId');
  
  try {
    await c.env.DB.prepare('DELETE FROM saved_products WHERE user_id = ? AND product_id = ?').bind(userId, productId).run();
    return c.json({ data: { success: true }, error: null });
  } catch (error) {
    console.error('Unsave product error:', error);
    return c.json({
      data: null,
      error: error instanceof Error ? error.message : 'Failed to unsave product',
    }, 500);
  }
});