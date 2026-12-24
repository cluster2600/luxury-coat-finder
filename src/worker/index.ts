import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { prettyJSON } from 'hono/pretty-json';
import { secureHeaders } from 'hono/secure-headers';

import { productsRoute } from './routes/products';
import { platformsRoute } from './routes/platforms';
import { shopsRoute } from './routes/shops';
import { scrapeRoute } from './routes/scrape';
import { meRoute } from './routes/me';
import { statsRoute } from './routes/stats';
import { mcpRoute } from './routes/mcp';
import { healthRoute } from './routes/health';
import { rateLimit } from './utils/auth';
import { servePhoto } from './services/photos';
import { accessTokenFrom, verifyAccessJwt } from './utils/access';

import type { Env } from './types';
import queueConsumer, { scheduledScrape } from './queue-consumer';

const app = new Hono<{ Bindings: Env }>();

app.use('*', logger());
app.use('*', prettyJSON());
app.use('*', secureHeaders());
// The SPA is served from the same origin; CORS only matters for local Vite dev.
app.use('/api/*', cors({
  origin: ['http://localhost:3000'],
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
}));

// Health check is registered before the rate limiter.
app.route('/api/health', healthRoute);

app.use('/api/*', rateLimit);
app.route('/api/products', productsRoute);
app.route('/api/platforms', platformsRoute);
app.route('/api/shops', shopsRoute);
app.route('/api/scrape', scrapeRoute);
app.route('/api/me', meRoute);
app.route('/api/stats', statsRoute);

app.all('/api/*', c => c.json({ data: null, error: 'Not found', path: c.req.path }, 404));

// Remote MCP server for MCP clients (owner only).
app.use('/mcp', rateLimit);
app.route('/mcp', mcpRoute);

// Sign-in: Cloudflare Access guards /auth/login; reaching it means the owner signed in.
app.get('/auth/login', async (c) => {
  const identity = await verifyAccessJwt(accessTokenFrom(c.req), c.env);
  if (!identity) return c.text('Sign-in required (this page is protected by Cloudflare Access).', 401);
  const next = c.req.query('next') || '/preferences';
  // Only same-site paths, never "//other.host".
  return c.redirect(/^\/(?!\/)/.test(next) ? next : '/preferences');
});
app.get('/auth/logout', c => c.redirect('/cdn-cgi/access/logout'));

// Stored listing photos, resized on the fly (R2 + Images).
app.get('/img/:id/:n', c => servePhoto(c.req.raw as any, c.env, c.executionCtx as any) as unknown as Response);

// Everything else: static assets with SPA fallback (configured in wrangler.toml).
// The asset response has immutable headers; copy it so secureHeaders can add its own.
app.all('*', async (c) => {
  const asset = await c.env.ASSETS.fetch(c.req.raw as any) as unknown as Response;
  return new Response(asset.body, asset);
});

app.onError((err, c) => {
  console.error('Worker error:', err);
  // Never cacheable: a 500 sent with a photo's "immutable, 1 week" header was
  // kept by browsers and kept photos broken after the bug was fixed (02.12.2026).
  return c.json({ data: null, error: 'Internal server error' }, 500, { 'Cache-Control': 'no-store' });
});

export default {
  fetch: app.fetch,
  queue: queueConsumer.queue,
  scheduled: scheduledScrape,
};
export type { Env } from './types';
export { PlatformGovernor } from './governor';
export { ScrapeRunWorkflow } from './workflows/scrape-run';
