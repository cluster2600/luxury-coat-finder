import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { prettyJSON } from 'hono/pretty-json';
import { secureHeaders } from 'hono/secure-headers';

import { productsRoute } from './routes/products';
import { platformsRoute } from './routes/platforms';
import { scrapeRoute } from './routes/scrape';
import { usersRoute } from './routes/users';
import { statsRoute } from './routes/stats';
import { healthRoute } from './routes/health';

import type { Env } from './types';
import queueConsumer, { scheduledScrape } from './queue-consumer';

const app = new Hono<{ Bindings: Env }>();

// Global middleware
app.use('*', logger());
app.use('*', prettyJSON());
app.use('*', secureHeaders());
app.use('*', cors({
  origin: ['http://localhost:3000', 'https://*.pages.dev', 'https://luxury-coat-finder.pages.dev'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
}));

// Simple KV-based rate limiting middleware
const rateLimitMiddleware = async (c: any, next: any) => {
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  const key = `ratelimit:${ip}`;
  const windowMs = 60 * 1000; // 1 minute
  const limit = 100;
  
  try {
    const now = Date.now();
    const windowStart = now - windowMs;
    
    // Get existing requests
    const stored = await c.env.RATE_LIMIT.get(key);
    let requests: number[] = stored ? JSON.parse(stored) : [];
    
    // Filter to current window
    requests = requests.filter(ts => ts > windowStart);
    
    if (requests.length >= limit) {
      return c.json({ error: 'Rate limit exceeded' }, 429);
    }
    
    // Add current request
    requests.push(now);
    await c.env.RATE_LIMIT.put(key, JSON.stringify(requests), { expirationTtl: 60 });
  } catch (e) {
    // Fail open on KV errors
    console.error('Rate limit error:', e);
  }
  
  await next();
};

app.use('/api/*', rateLimitMiddleware);

// Health check (no rate limit)
app.route('/api/health', healthRoute);

// API Routes
app.route('/api/products', productsRoute);
app.route('/api/platforms', platformsRoute);
app.route('/api/scrape', scrapeRoute);
app.route('/api/users', usersRoute);
app.route('/api/stats', statsRoute);

// Fallback to Assets for SPA (serves index.html for client-side routes)
app.all('*', async (c) => {
  // Skip API routes - they should 404 if not matched above
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Not found', path: c.req.path }, 404);
  }
  
  // Delegate to Assets binding for static files + SPA fallback
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  
  return c.json({ error: 'Assets not available' }, 500);
});

// Error handler
app.onError((err, c) => {
  console.error('Worker error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default {
  fetch: app.fetch,
  queue: queueConsumer.queue,
  scheduled: scheduledScrape,
};
export type { Env } from './types';