import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { Hono } from 'hono';
import { productsRoute } from '../../src/worker/routes/products';
import { platformsRoute } from '../../src/worker/routes/platforms';
import { shopsRoute } from '../../src/worker/routes/shops';
import { statsRoute } from '../../src/worker/routes/stats';
import { meRoute } from '../../src/worker/routes/me';
import { localPhoto } from './vision.mjs';

export function serve(env, port = 4176) {
  const app = new Hono();
  app.route('/api/products', productsRoute);
  app.route('/api/me', meRoute);
  app.route('/api/platforms', platformsRoute);
  app.route('/api/shops', shopsRoute);
  app.route('/api/stats', statsRoute);
  app.get('/api/health', c => c.json({ data: { status: 'ok', local: true } }));
  app.get('/img/:id/:index', async c => {
    const row = env.db.prepare('SELECT image_urls, gallery_version FROM products WHERE id = ?').get(c.req.param('id'));
    if (row?.gallery_version !== Number(c.req.query('g') || 0)) return c.notFound();
    const source = JSON.parse(row?.image_urls || '[]')[Number(c.req.param('index'))];
    if (!source) return c.notFound();
    const data = await localPhoto(env.db, source);
    return data ? new Response(data, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' } }) : c.notFound();
  });
  const root = resolve('dist/frontend');
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
    '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
  app.get('*', async c => {
    if (c.req.path.startsWith('/api/')) return c.notFound();
    const file = resolve(root, extname(c.req.path) ? '.' + c.req.path : 'index.html');
    if (!file.startsWith(root + '/') || !types[extname(file)]) return c.notFound();
    const body = await readFile(file).catch(() => null);
    return body ? new Response(body, { headers: { 'Content-Type': types[extname(file)] } }) : c.notFound();
  });

  // Single-user loopback instance. Never forward browser cookies, use remote
  // credentials, or trust foreign origins/Host headers (including DNS rebinding).
  const origin = 'http://127.0.0.1:' + port;
  const session = crypto.randomUUID();
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      if (req.headers.host !== url.host || url.origin !== origin ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] && !['none','same-origin'].includes(req.headers['sec-fetch-site'])) ||
        (!['GET', 'HEAD'].includes(req.method) && req.headers.origin !== origin)) {
        res.writeHead(403).end();
        return;
      }
      let body = '';
      req.setEncoding('utf8');
      for await (const piece of req) {
        body += piece;
        if (body.length > 65536) { res.writeHead(413).end(); return; }
      }
      const headers = { 'content-type': req.headers['content-type'] || 'application/json' };
      if (url.pathname.startsWith('/api/me')) headers.authorization = 'Bearer ' + session;
      const response = await app.fetch(new Request(url, { method: req.method, headers, body: body || undefined }),
        { ...env, ADMIN_TOKEN: session });
      res.writeHead(response.status, { ...Object.fromEntries(response.headers), 'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      console.error('Local request failed:', err.message);
      res.writeHead(500).end();
    }
  });
  return server.listen(port, '127.0.0.1', () => console.log('Luxury Coat Finder:', origin + '/search?garment=suit'));
}
