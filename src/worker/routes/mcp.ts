import { Hono } from 'hono';
import type { Env, ProductData, SearchFilters } from '../types';
import { requireOwner } from '../utils/auth';
import { formatProductResponse } from '../utils/format';
import { getPreferences, OWNER_ID } from '../services/preferences';
import { enqueueEnrich } from '../services/scraper';
import { platformStatus } from '../utils/governor-client';
import { searchProducts } from './products';

/**
 * A small remote MCP server (Streamable HTTP, stateless, JSON responses) so an
 * MCP client such as Claude can query the coat finder:
 *   claude mcp add --transport http coat-finder https://<host>/mcp \
 *     --header "Authorization: Bearer <owner token>"
 * Implemented directly on JSON-RPC: the Agents SDK's MCP handler needs React 19
 * and zod 4 peers this project does not use.
 */
export const mcpRoute = new Hono<{ Bindings: Env }>();
mcpRoute.use('*', requireOwner);

const PROTOCOL_VERSION = '2025-06-18';
const SERVER_INFO = { name: 'luxury-coat-finder', version: '1.0.0' };

interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (env: Env, args: Record<string, any>) => Promise<unknown>;
}

/** Compact listing for tool output: what a person needs to judge a coat. */
function brief(product: Record<string, any>) {
  return {
    id: product.id,
    title: product.title,
    brand: product.brand,
    platform: product.platformId,
    price: product.formattedPrice,
    sourcePrice: product.formattedSourcePrice,
    sizeEu: product.sizeEu ?? 'unknown',
    garment: product.garment ?? 'coat',
    sizeLength: product.sizeLength ?? null,
    lengthCm: product.lengthCm ?? 'unknown',
    materials: product.materialLabels,
    colour: product.colorPrimary,
    condition: product.condition,
    match: product.totalScore,
    url: product.url,
  };
}

const TOOLS: ToolDefinition[] = [
  {
    name: 'search_coats',
    description: 'Search current listings. Defaults to the owner\'s preferences (fibres, EU size, minimum length, not black, menswear, long cuts). Free text matches by meaning, in any language.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Free text, e.g. "long camel polo coat"' },
        maxPriceChf: { type: 'number', description: 'Maximum price in CHF' },
        strict: { type: 'boolean', description: 'Only listings with confirmed size and length' },
        garment: { type: 'string', enum: ['coat', 'suit', 'any'], description: 'Garment category (default coat)' },
        sizeLength: { type: 'string', enum: ['L', 'R', 'S'], description: 'Tailoring length suffix, e.g. L for 52L/42L' },
        usePreferences: { type: 'boolean', description: 'Apply saved preferences (default true)' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Default 10' },
      },
    },
    run: async (env, args) => {
      const prefs = args.usePreferences === false ? null : await getPreferences(env);
      const filters: SearchFilters = {
        q: typeof args.query === 'string' ? args.query : undefined,
        materials: prefs?.targetMaterials,
        excludedColors: prefs?.excludedColors,
        targetSizeEu: prefs?.targetSizeEu,
        minLengthCm: prefs?.minLengthCm,
        maxPriceCents: typeof args.maxPriceChf === 'number' ? Math.round(args.maxPriceChf * 100) : prefs?.maxPriceCents ?? undefined,
        strict: Boolean(args.strict),
        garment: (args.garment === 'suit' || args.garment === 'any' ? args.garment : undefined) as 'suit' | 'any' | undefined,
        sizeLength: (args.sizeLength === 'L' || args.sizeLength === 'R' || args.sizeLength === 'S' ? args.sizeLength : undefined) as 'L' | 'R' | 'S' | undefined,
        limit: Math.min(Math.max(Number(args.limit) || 10, 1), 50),
        page: 1,
      };
      const result = await searchProducts(env, filters);
      return { total: result.total, coats: result.products.map(brief) };
    },
  },
  {
    name: 'get_coat',
    description: 'Full details of one listing by id, including price history.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: async (env, args) => {
      const row = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(String(args.id)).first<ProductData>();
      if (!row) throw new Error('No listing with that id');
      const history = await env.DB.prepare('SELECT price_cents, currency, recorded_at FROM price_history WHERE product_id = ? ORDER BY recorded_at')
        .bind(String(args.id)).all();
      const product = formatProductResponse(row);
      return { ...brief(product), description: product.description, active: product.isActive, sold: product.isSold, priceHistory: history.results };
    },
  },
  {
    name: 'list_saved',
    description: 'The owner\'s saved coats.',
    inputSchema: { type: 'object', properties: {} },
    run: async (env) => {
      const rows = await env.DB.prepare(`
        SELECT p.* FROM saved_products s JOIN products p ON p.id = s.product_id WHERE s.user_id = ? ORDER BY s.saved_at DESC
      `).bind(OWNER_ID).all<ProductData>();
      return rows.results.map(row => brief(formatProductResponse(row)));
    },
  },
  {
    name: 'save_coat',
    description: 'Save a listing (starts daily price and sold checks).',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    run: async (env, args) => {
      const id = String(args.id);
      const product = await env.DB.prepare('SELECT platform_id FROM products WHERE id = ?').bind(id).first<{ platform_id: string }>();
      if (!product) throw new Error('No listing with that id');
      await env.DB.prepare('INSERT OR IGNORE INTO saved_products (id, user_id, product_id, saved_at) VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), OWNER_ID, id, new Date().toISOString()).run();
      await enqueueEnrich(env, product.platform_id, [id]);
      return { saved: id };
    },
  },
  {
    name: 'list_alerts',
    description: 'Recent alerts: new matches, price drops on saved coats, saved coats sold.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 100 } } },
    run: async (env, args) => {
      const rows = await env.DB.prepare('SELECT kind, product_id, message, created_at, read_at FROM alerts WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
        .bind(OWNER_ID, Math.min(Math.max(Number(args.limit) || 20, 1), 100)).all();
      return rows.results;
    },
  },
  {
    name: 'platform_health',
    description: 'Whether each platform is reachable or paused after a block, and today\'s visit counts.',
    inputSchema: { type: 'object', properties: {} },
    run: async (env) => {
      const platforms = await env.DB.prepare('SELECT id FROM platforms WHERE is_active = 1').all<{ id: string }>();
      return Promise.all(platforms.results.map(p => platformStatus(env, p.id)));
    },
  },
];

type JsonRpcRequest = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, any> };

const result = (id: JsonRpcRequest['id'], value: unknown) => ({ jsonrpc: '2.0', id: id ?? null, result: value });
const failure = (id: JsonRpcRequest['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

async function handle(env: Env, message: JsonRpcRequest): Promise<object | null> {
  // Notifications (no id) get no response.
  if (message.id === undefined || message.id === null) return null;
  switch (message.method) {
    case 'initialize':
      return result(message.id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: 'Tools for the owner\'s luxury coat search: search_coats first, then get_coat for details.',
      });
    case 'ping':
      return result(message.id, {});
    case 'tools/list':
      return result(message.id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find(t => t.name === message.params?.name);
      if (!tool) return failure(message.id, -32602, `Unknown tool: ${message.params?.name}`);
      try {
        const output = await tool.run(env, message.params?.arguments ?? {});
        return result(message.id, { content: [{ type: 'text', text: JSON.stringify(output, null, 2) }] });
      } catch (error) {
        return result(message.id, { content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }], isError: true });
      }
    }
    default:
      return failure(message.id, -32601, `Method not found: ${message.method}`);
  }
}

mcpRoute.post('/', async (c) => {
  let body: JsonRpcRequest | JsonRpcRequest[];
  try {
    body = await c.req.json();
  } catch {
    return c.json(failure(null, -32700, 'Parse error'), 400);
  }
  const messages = Array.isArray(body) ? body : [body];
  const responses = (await Promise.all(messages.map(message => handle(c.env, message)))).filter(Boolean);
  if (responses.length === 0) return c.body(null, 202);
  return c.json(Array.isArray(body) ? responses : responses[0]);
});

// No server-initiated stream: the spec allows 405 for GET.
mcpRoute.get('/', c => c.body(null, 405, { Allow: 'POST' }));
mcpRoute.delete('/', c => c.body(null, 405, { Allow: 'POST' }));
