import { Hono } from 'hono';
import type { Env } from '../types';

export const healthRoute = new Hono<{ Bindings: Env }>();

healthRoute.get('/', async (c) => {
  try {
    // Check database connection
    await c.env.DB.prepare('SELECT 1').first();
    
    // Check KV
    await c.env.CACHE.get('health-check');
    
    // Check R2
    await c.env.PHOTOS.head('health-check');
    
    return c.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: 'ok',
        kv: 'ok',
        r2: 'ok',
      },
      version: '1.0.0',
    });
  } catch (error) {
    return c.json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unknown error',
    }, 503);
  }
});

healthRoute.get('/ready', async (c) => {
  return c.json({ ready: true, timestamp: new Date().toISOString() });
});

healthRoute.get('/live', (c) => {
  return c.json({ alive: true, timestamp: new Date().toISOString() });
});