import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openLocal } from '../scripts/local/db.mjs';
import { dealerListing, marketplaceDetail, scanSource } from '../scripts/local/sources.mjs';
import queueConsumer, { scheduledScrape } from '../src/worker/queue-consumer';
import { readTickets, transcribe } from '../scripts/local/vision.mjs';
import { meRoute } from '../src/worker/routes/me';
import { mcpRoute } from '../src/worker/routes/mcp';
import { productsRoute, searchProducts } from '../src/worker/routes/products';
import { saveProduct, enrichProduct, enqueueEnrich, processScrapeQueue } from '../src/worker/services/scraper';
import { applyLabelCheck, saveLabelFacts } from '../src/worker/services/labels';
import { evaluateAfterLabelCheck, evaluateBatchAlerts } from '../src/worker/services/alerts';
import { DEFAULT_PREFERENCES, savePreferences } from '../src/worker/services/preferences';
import { indexListings } from '../src/worker/services/semantic';
import { runMaintenance } from '../src/worker/services/maintenance';
import { refreshMarket } from '../src/worker/services/market';
import { tailors, priorityNames } from '../src/tailors';
import { stylePrompt } from '../src/worker/services/style';
import { scheduledSearches, suitTemplate, PLATFORM_SUIT_QUERIES, SCHEDULED_PLATFORMS } from '../src/worker/services/schedule';
import { dateArmani } from '../src/worker/utils/armani';
import { suitSet, parseExplicitLength } from '../src/worker/utils/parse';
import { ScrapeRunWorkflow } from '../src/worker/workflows/scrape-run';

vi.mock('cloudflare:workers', () => ({ WorkflowEntrypoint: class {} }));

const prices = { CHF: 1, JPY: 0.0054 };
const card = (key = '1', price = 200) => ({
  title: 'Giorgio Armani black double-breasted two-piece wool suit 42L',
  description: 'Sleeve length 63 cm. Jacket back length 80 cm', brand: 'Giorgio Armani',
  externalId: key, url: 'https://www.vinted.com/items/' + key, sizeField: '42L',
  images: ['https://images1.vinted.net/' + key + '.jpg'], priceText: 'CHF ' + price,
});
const id = 'vinted:1';
let env: ReturnType<typeof openLocal>;
const get = () => env.db.prepare('SELECT * FROM products WHERE id=?').get(id);
const alerts = () => env.db.prepare('SELECT kind FROM alerts ORDER BY rowid').all().map(r => r.kind);
const save = (values = {}) => saveProduct({ ...card(), ...values }, 'vinted', env, prices);
const photoStore = () => ({ get: async () => ({ arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }) });
beforeEach(async () => {
  env = openLocal(':memory:');
  await env.CACHE.put('fx:to-chf:v1', JSON.stringify(prices), { expirationTtl: 500 });
});
afterEach(() => {
  env.db.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('listing → search → alert', () => {
  it('keeps vector recommendations in the requested garment, falling back when all neighbours differ', async () => {
    for (const key of ['1', '2']) {
      await save({ ...card(key), title: 'Giorgio Armani cashmere overcoat 42L', description: 'Back length 125 cm' });
    }
    for (const key of ['3', '4']) await save(card(key));
    const query = vi.fn().mockResolvedValue({ matches: ['vinted:3', 'vinted:2'].map(productId => ({ metadata: { productId } })) });
    const cloud = { ...env, LOCAL_MODE: false, VECTORIZE: { getByIds: async () => [{ values: [1] }], query } };
    const similar = async (key: string) => {
      const response = await productsRoute.request('/vinted:' + key + '/similar', {}, cloud);
      expect(response.status).toBe(200);
      return (await response.json()).data.map((p: { id: string }) => p.id);
    };
    expect(await similar('1')).toEqual(['vinted:2']);
    expect(await similar('4')).toEqual(['vinted:3']);
    query.mockResolvedValueOnce({ matches: [{ metadata: { productId: 'vinted:3' } }] });
    expect(await similar('1')).toEqual(['vinted:2']);
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('keeps the catalogue, owner joins and large facet searches within D1 limits', async () => {
    const statements = vi.spyOn(env.DB, 'prepare');
    await save();
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    const token = crypto.randomUUID();
    for (const path of ['/alerts', '/saved']) {
      const response = await meRoute.request(path, { headers: { authorization: 'Bearer ' + token } }, { ...env, ADMIN_TOKEN: token });
      const { data } = await response.json();
      expect(path === '/alerts' ? data[0].product.id : data[0].id).toBe(id);
    }
    const brands = Array.from({ length: 100 }, (_, i) => 'Brand ' + i);
    const search = (preferredBrands: string[]) => searchProducts(env, { garment: 'suit', preferredBrands });
    expect((await search(brands)).total).toBe(0);
    expect((await search([...brands, 'GIORGIO ARMANI'])).total).toBe(1);
    for (const [sql] of statements.mock.calls) {
      expect(env.db.prepare(sql).columns().length, sql).toBeLessThanOrEqual(100);
      expect(sql.match(/\?/g)?.length ?? 0, sql).toBeLessThanOrEqual(100);
    }
  });

  it('finds maker mentions in descriptions and photo evidence without changing brand attribution', async () => {
    await save({ title: 'Italian suit', brand: 'Other', description: 'London House Napoli with MANI trousers' });
    await save({ ...card('2'), title: 'Giorgio Armani suit', description: 'Isaiah · grigio piombo' });
    await save({ ...card('3'), title: 'Wool suit', brand: 'Other', description: 'Vintage' });
    env.db.prepare("UPDATE products SET label_status='read',label_facts=? WHERE id='vinted:3'")
      .run(JSON.stringify({ photos: [1], text: 'MP MASSIMO PIOMBO' }));
    const matches = async (maker: string) => {
      const response = await productsRoute.request('/search?garment=suit&maker=' + maker, {}, env);
      expect(response.status).toBe(200);
      return (await response.json()).data.products.map(p => p.id).sort();
    };
    expect(await matches('mani')).toEqual([id]);
    expect(await matches('armani')).toEqual([id, 'vinted:2']);
    expect(await matches('rubinacci')).toEqual([id]);
    expect(await matches('isaia')).toEqual([]);
    expect(await matches('piombo')).toEqual(['vinted:3']);
    expect(await matches('invalid')).toEqual([]);
    expect(get().brand).toBe('Other');
    env.db.exec("UPDATE products SET label_facts=json_set(label_facts, '$.conflict', 1) WHERE id='vinted:3'");
    expect(await matches('piombo')).toEqual([]);
  });

  it('prioritises missing suit fronts and keeps unreviewed garments out of confirmed DB results', async () => {
    await save();
    await save({ ...card('2'), title: 'Vintage suit', brand: 'Other', sizeField: '52R', description: 'MANI wool suit' });
    await save({ ...card('3'), title: 'Other suit', brand: 'Vintage', description: 'Black' });
    env.db.exec("UPDATE products SET enriched_at=datetime('now')");
    const sendBatch = vi.fn();
    await runMaintenance({ ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch } }, { styleLimit: 1 });
    const jobs = sendBatch.mock.calls.flatMap(([batch]) => batch.map(m => m.body));
    expect(jobs.filter(m => m.kind === 'style').map(m => m.productId)).toEqual(['vinted:2']);
    const fronts = async (...styles: string[]) => (await searchProducts(env, { garment: 'suit', maker: 'armani', styles })).total;
    expect(await fronts('unknown_closure')).toBe(1);
    expect(await fronts('double_breasted')).toBe(1);
    expect(await fronts('double_breasted', 'unknown_closure')).toBe(2);
    expect(stylePrompt('suit')).toContain('actual suit jacket');
    expect(stylePrompt('coat')).toContain('ONE coat');
  });

  it('keeps MANI selectable below the popular brands and matches its full label, not Armani in general', async () => {
    env.db.exec("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<150) " +
      "INSERT INTO products(id,platform_id,external_id,url,title,brand) " +
      "SELECT 'vinted:'||i,'vinted',i,'https://www.vinted.com/items/'||i,'Coat','Brand '||((i-1)/3) FROM n");
    const brands = async () => {
      const response = await productsRoute.request('/facets', {}, env);
      return (await response.json()).data.brands;
    };
    expect((await brands()).MANI).toBe(0);
    await savePreferences(env, { ...DEFAULT_PREFERENCES, preferredBrands: ['MANI'] });
    await save({ ...card('151'), brand: 'Mani' });
    await save({ ...card('152'), brand: 'Mani By Giorgio Armani' });
    await save(card('153'));
    const facets = await brands();
    expect(facets.MANI).toBe(2);
    expect(facets['Mani By Giorgio Armani']).toBeUndefined();
    expect(Object.keys(facets).filter(b => b.startsWith('Brand '))).toHaveLength(50);
    const page = await searchProducts(env, { garment: 'suit', preferredBrands: ['mani'] });
    expect(page.products.map(p => p.id).sort()).toEqual(['vinted:151', 'vinted:152']);
    expect(alerts()).toEqual(['new_match', 'new_match']);
  });

  it('uses the full title brand for a truncated field without inventing a label or discrepancy', async () => {
    await savePreferences(env, { ...DEFAULT_PREFERENCES, preferredBrands: ['Giorgio Armani'] });
    await save({ brand: 'Giorgio' });
    const page = await searchProducts(env, { garment: 'suit', preferredBrands: ['Giorgio Armani'] });
    expect(page.products[0]).toMatchObject({ brand: 'Giorgio Armani', seller: { brand: 'Giorgio' },
      closure: 'double', styleSource: 'text', labelFacts: null });
    expect(alerts()).toEqual(['new_match']);
    await transcribe(env, id, 0, 1, 'Giorgio Armani 42L');
    expect(get().hidden_gem_score).toBeLessThan(50);
    expect(JSON.parse(get().label_corrections)).not.toContainEqual(expect.objectContaining({ field: 'brand' }));
    await save({ brand: 'Giorgio', title: 'Giorgio Armani style suit 42L', images: ['replacement'] });
    expect(get().brand).toBe('Giorgio');
  });

  it('finds a black 80 cm wool suit, alerts once, then records a saved price drop once', async () => {
    await savePreferences(env, { ...DEFAULT_PREFERENCES, suitDouble: true });
    await save();
    await save();
    const page = await searchProducts(env, { garment: 'suit', targetSizeEu: '52', sizeLength: 'L',
      styles: ['complete_set', 'double_breasted'], q: 'armani' });
    expect(page.total).toBe(1);
    expect(page.products[0]).toMatchObject({ sizeEu: '52', sizeLength: 'L', lengthCm: 80, suitSet: 'complete' });
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    await save(card('1', 150));
    await save({ ...card('1', 150), available: true });
    expect(alerts()).toEqual(['new_match', 'price_drop']);
    expect(env.db.prepare('SELECT price_cents FROM price_history ORDER BY rowid').all().map(r => r.price_cents)).toEqual([20000,15000]);
    await save({ ...card('1', 150), available: false });
    expect(alerts()).toEqual(['new_match', 'price_drop', 'sold']);
    expect((await searchProducts(env, { garment: 'suit' })).total).toBe(0);
  });

  it('keeps detail 42R separate from the card, annotates measured alternatives and applies opt-in alerts', async () => {
    await save({ sizeField: '42R', available: true });
    await save();
    expect(get().size_length).toBe('R');
    expect(alerts()).toEqual([]);
    expect((await searchProducts(env, { garment: 'suit', targetSizeEu: '52', sizeLength: 'L' })).total).toBe(0);
    expect((await searchProducts(env, { garment: 'suit', styles: ['measured_52'] })).total).toBe(1);
    await savePreferences(env, { ...DEFAULT_PREFERENCES, suitAlert: 'measured' });
    await evaluateAfterLabelCheck(env, id);
    expect(alerts()).toEqual(['new_match']);
  });

  it.each([
    ['Armani two-piece suit 44L', '44L'], ['Armani suit jacket only 42L', '42L'],
    ['Armani suit 42L', '42L'], ['Armani two-piece suit', 'L'],
    ['Salomon ski jacket & trousers set', '42L'], ['Suit Supply pleated linen pants', '42L'],
    ['Armani two-piece suit 42L, trousers are not included', '42L'],
    ['Armani two-piece suit 42L, trousers are optional', '42L'],
    ['42L Giorgio Armani tuxedo jacket. Styled with contrasting pleated trousers.', '42L'],
    ['Nike Storm Fit waterproof technical vent jacket & pants set', '42L'],
    ['Giorgio Armani two-piece suit 52 / L', '52 / L'],
  ])('does not alert for %s', async (title, sizeField) => {
    await save({ title, sizeField, description: null });
    expect(alerts()).toEqual([]);
  });

  it('does not turn a blazer or sport coat into a suit from generic two-piece metadata', async () => {
    await save({ title: 'Purple Label Blazer Mens 42L Cashmere Suit',
      description: 'Italian sport coat.\nStyle: 2 Piece\nType: Blazer\nSize: 42' });
    expect(alerts()).toEqual([]);
    expect(get().suit_set).toBe('jacket');
    expect(suitSet('Wool 44L Suit Jacket\nType: Suit Jacket\nStyle: 2 Piece')).toBe('jacket');
    expect(suitSet('Cashmere Sport Coat Jacket 46 REG Shirt/Coat 2 Piece Vintage Jacket')).toBe('jacket');
    await save({ description: 'Two-piece suit jacket with matching trousers' });
    expect(alerts()).toEqual(['new_match']);
  });

  it('withdraws a superseded suit match from the live alerts without deleting or resending it', async () => {
    const token = crypto.randomUUID();
    const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
    const owner = { ...env, ADMIN_TOKEN: token };
    const latest = async () => (await (await meRoute.request('/alerts', { headers }, owner)).json()).data[0];
    await save();
    const original = await latest();
    await save({ description: 'Type: Suit Jacket. Jacket only, trousers sold separately.', available: true });
    const corrected = await latest();
    expect(corrected).toMatchObject({ id: original.id, currentMatch: false, product: { suitSet: 'jacket' } });
    expect(corrected.message).not.toContain('Set stated by seller');
    const mcp = await mcpRoute.request('/', { method: 'POST', headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_alerts' } }) }, owner);
    const record = JSON.parse((await mcp.json()).result.content[0].text)[0];
    expect(record).toMatchObject({ product_id: id, current_match: false, message: corrected.message });
    expect(record).not.toHaveProperty('seller_facts');
    await save({ available: true, description: 'Jacket with matching trousers.' });
    const restored = await latest();
    expect(restored).toMatchObject({ id: original.id, currentMatch: true, product: { listingChecked: true } });
    expect(original.message).toContain('Stock unverified');
    expect(restored.message).not.toContain('Stock unverified');
    expect(env.db.prepare('SELECT message FROM alerts').get().message).toBe(original.message);
    env.db.exec("UPDATE products SET enriched_at='2020-01-01'");
    expect((await latest()).message).toContain('Stock unverified');
    expect(alerts()).toEqual(['new_match']);
  });

  it('uses an unambiguous tailoring suffix to disambiguate a bare US chest, preserving the raw field', async () => {
    await save({ title: 'Armani double‑breasted two‑piece suit 44L', sizeField: '44' });
    expect(get()).toMatchObject({ size_eu: '54', size_length: 'L', suit_set: 'complete', closure: 'double' });
    expect(JSON.parse(get().seller_facts).raw_size).toBe('44');
    await save({ title: 'Armani two-piece suit 44L', sizeField: 'IT 44' });
    expect(get()).toMatchObject({ size_eu: '44', size_length: null });
    await save({ title: 'Armani two-piece suit EU 52 Trousers Jacket', sizeField: 'S' });
    expect(get()).toMatchObject({ size_eu: '52', size_length: null });
    expect(alerts()).toEqual([]);
  });

  it('ranks known material percentages across suits even with no active fibre restriction', async () => {
    await save({ title: 'Two piece suit 42L', description: null });
    await save({ ...card('2'), title: 'Two piece suit 42L', description: '100% silk' });
    const results = await searchProducts(env, { garment: 'suit', sortBy: 'material_score' });
    expect(results.products.map(p => p.id)).toEqual(['vinted:2', id]);
    expect(results.products[0].materialScore).toBe(1);
  });

  it('orders all 5,001 rows in SQL before limiting, with stable pagination and duplicate fallback', async () => {
    env.db.exec("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5001) " +
      "INSERT INTO products(id,platform_id,external_id,url,title,price_chf_cents) " +
      "SELECT 'vinted:'||i,'vinted',i,'https://www.vinted.com/items/'||i,'Coat',CASE WHEN i=5001 THEN 999 ELSE 1000 END FROM n");
    const result = await searchProducts(env, { sortBy: 'price_asc', limit: 1 });
    expect(result.total).toBe(5001);
    expect(result.products[0].priceChfCents).toBe(999);
    expect((await searchProducts(env, { sortBy: 'price_asc', page: 2, limit: 1 })).products[0].id).toBe(id);
    env.db.exec("UPDATE products SET duplicate_of='vinted:1' WHERE id='vinted:5001'");
    expect((await searchProducts(env, { sortBy: 'price_asc', limit: 1 })).products[0].priceChfCents).toBe(1000);
    env.db.exec("UPDATE products SET is_sold=1 WHERE id='vinted:1'");
    expect((await searchProducts(env, { sortBy: 'price_asc', limit: 1 })).products[0].priceChfCents).toBe(999);
  });

  it('withdraws an estimate immediately when a new tag or seller correction changes the comparison group', async () => {
    for (let i = 1; i <= 4; i++) await save({ ...card(String(i)), condition: 'Good' });
    env.db.exec("UPDATE products SET gender='men'");
    await refreshMarket(env);
    expect(get().comparable_count).toBe(3);
    await transcribe(env, id, 0, 1, 'GIORGIO ARMANI LE COLLEZIONI');
    expect(get()).toMatchObject({ comparable_cents: null, comparable_count: null });
    await save({ ...card('2'), title: 'Giorgio Armani suit jacket only 42L', condition: 'Good' });
    expect(env.db.prepare("SELECT * FROM products WHERE id='vinted:2'").get())
      .toMatchObject({ suit_set: 'jacket', comparable_cents: null, comparable_count: null });
  });

  it('bounds hosted comparison writes and resumes after the last change without truncating peers', async () => {
    env.db.exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i < 1440)
      INSERT INTO products(id, platform_id, external_id, title, url, thumbnail_url, brand, garment, suit_set, gender, condition, price_chf_cents)
      SELECT 'vinted:'||i, 'vinted', i, 'Suit', 'url'||i, 'photo'||i, 'Kiton', 'suit', 'complete', 'men', 'good', i*100 FROM n`);
    const cloud = { ...env, LOCAL_MODE: false };
    const written = () => env.db.prepare('SELECT count(*) n FROM products WHERE comparable_count=1439').get().n;
    const first = await refreshMarket(cloud);
    expect(first).toBe(150);
    expect(written()).toBe(first);
    expect(get().comparable_cents).toBe(72100);
    // Churn on already-processed rows must not starve the rest of the group.
    env.db.exec('UPDATE products SET comparable_cents=NULL, comparable_count=NULL WHERE comparable_count IS NOT NULL');
    expect(await refreshMarket(cloud)).toBe(150);
    expect(get().comparable_cents).toBeNull();
    for (let n = 0; n < 9; n++) expect(await refreshMarket(cloud)).toBeLessThanOrEqual(150);
    expect(written()).toBe(1440);
    expect(get().comparable_cents).toBe(72100);
    expect(await refreshMarket(cloud)).toBe(0);
  });

  it('delivers saved price and sold events once and ends retries after three webhook failures', async () => {
    const post = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', post);
    const cloud = { ...env, LOCAL_MODE: false, ALERT_WEBHOOK_URL: 'https://notify.example.test/' };
    await save();
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    const write = available => saveProduct({ ...card('1', 150), available }, 'vinted', cloud, prices);
    await write(true);
    await write(true);
    await write(false);
    await write(false);
    expect(post.mock.calls.map(([, options]) => options.headers.Title)).toEqual(['Price drop', 'Saved item sold']);
    post.mockRejectedValue(new Error('Delivery unavailable'));
    await saveProduct(card('2'), 'vinted', cloud, prices);
    for (let n = 0; n < 3; n++) {
      env.db.exec("UPDATE alerts SET notify_after = '2000-01-01' WHERE notify_after IS NOT NULL");
      await evaluateBatchAlerts(cloud, []);
    }
    expect(post).toHaveBeenCalledTimes(5);
    expect(env.db.prepare("SELECT notify_attempts, notified_at, notify_after FROM alerts WHERE product_id='vinted:2'").get())
      .toEqual({ notify_attempts: 3, notified_at: null, notify_after: null });
  });

  it('resumes undelivered alerts, rechecks matches and never resends successful or disabled alerts', async () => {
    const post = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockImplementation(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', post);
    const cloud = { ...env, LOCAL_MODE: false, ALERT_WEBHOOK_URL: 'https://notify.example.test/', SCRAPE_QUEUE: { sendBatch: vi.fn() } };
    const changes = [{ id, previousPriceChfCents: null, wasSold: false }];
    await saveProduct(card(), 'vinted', cloud, prices);
    expect(post).toHaveBeenCalledOnce();
    await evaluateBatchAlerts(cloud, changes);
    expect(post).toHaveBeenCalledOnce();
    env.db.exec("UPDATE alerts SET notify_after = '2000-01-01'");
    await Promise.all([runMaintenance(cloud), runMaintenance(cloud)]);
    expect(post).toHaveBeenCalledTimes(2);
    expect(env.db.prepare('SELECT notified_at FROM alerts').get().notified_at).toBeTruthy();
    await evaluateBatchAlerts(cloud, changes);
    expect(post).toHaveBeenCalledTimes(2);
    await savePreferences(env, { ...DEFAULT_PREFERENCES, notificationsEnabled: false });
    await saveProduct(card('2'), 'vinted', cloud, prices);
    await savePreferences(env, DEFAULT_PREFERENCES);
    post.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await saveProduct(card('3'), 'vinted', cloud, prices);
    env.db.exec("UPDATE products SET size_length='R' WHERE id='vinted:3'");
    env.db.exec("UPDATE alerts SET notify_after='2000-01-01' WHERE product_id='vinted:3'");
    await runMaintenance(cloud);
    expect(post).toHaveBeenCalledTimes(3);
    expect(alerts()).toEqual(['new_match', 'new_match', 'new_match']);
    expect(env.db.prepare('SELECT count(notify_after) n FROM alerts').get().n).toBe(0);
  });

  it('uses three other live comparable asks and removes the estimate after a peer sells', async () => {
    for (const [i, price] of [100, 200, 300, 500, 5].entries()) await save(card(String(i+1), price));
    env.db.exec("UPDATE products SET duplicate_of='vinted:2' WHERE id='vinted:5'");
    await save({ ...card('6', 1000), title: 'Armani Collezioni navy two-piece suit 42L' });
    // The listing omits the diffusion line printed on the trouser waistband.
    await save({ ...card('12', 160), description: 'GIORGIO ARMANI Le Collezioni 2 PC pinstriped suit' });
    await save({ ...card('13', 161), title: 'Giorgio Armani LECOLLEZIONI two-piece suit 42L' });
    await save({ ...card('4', 500), title: 'Giorgio Armani two-piece suit 42L, not Armani Collezioni',
      description: 'Black label, distinct from secondary lines such as Armani Collezioni.' });
    await save(card('11', 150));
    await saveLabelFacts(env, 'vinted:11', { ...readTickets([{ photo: 1,
      text: 'GIORGIO ARMANI LE COLLEZIONI', reviewed: true }]).facts,
      brand_text: 'GIORGIO ARMANI', line_text: 'LE COLLEZIONI' }, 0);
    await save({ ...card('7', 600), images: card('8').images });
    await save(card('8', 600));
    env.db.exec("UPDATE products SET gender='men', condition='Very good'");
    await save({ ...card('9', 30), condition: 'Very good' }); // gender unknown
    await save({ ...card('10', 50), title: 'Giorgio Armani men’s two-piece suit 42L' }); // condition unknown
    await refreshMarket(env);
    const result = await searchProducts(env, { sortBy: 'bargain', garment: 'suit' });
    expect(result.products[0]).toMatchObject({ id, comparableCount: 3, comparableCents: 30000, belowMarketPct: 67 });
    expect(await refreshMarket(env)).toBe(0);
    await save({ ...card('3', 300), available: false });
    await refreshMarket(env);
    expect(get().comparable_cents).toBeNull();
  });
});

describe('photographic evidence', () => {
  it('preserves the ad, replays the label, rolls back superseded corrections and rejects stale jobs', async () => {
    const listing = { brand: 'Vintage', title: 'Vintage double breasted suit 42L' };
    await save(listing);
    const { facts } = readTickets([{ photo: 1, text: 'GIORGIO ARMANI 42R Borgonuovo 21 GFT' }]);
    await saveLabelFacts(env, id, facts, 0);
    const first = get();
    expect(first).toMatchObject({ size_length: 'R', brand: 'Giorgio Armani', label_status: 'read' });
    expect(JSON.parse(first.seller_facts)).toMatchObject({ brand: 'Vintage', size_length: 'L' });
    expect(first.hidden_gem_score).toBeGreaterThanOrEqual(50);
    await save(listing);
    await saveLabelFacts(env, id, facts, 0);
    expect(get()).toMatchObject({ hidden_gem_score: first.hidden_gem_score, label_corrections: first.label_corrections });
    expect((await searchProducts(env, { q: 'Borgonuovo', garment: 'suit', sortBy: 'material_score' })).total).toBe(1);
    await saveLabelFacts(env, id, readTickets([{ photo: 1, text: 'IT 52L' }]).facts, 0);
    expect(get()).toMatchObject({ size_length: 'L', brand: 'Vintage', hidden_gem_score: 0 });
    await saveLabelFacts(env, id, facts, 0);
    await save({ ...listing, images: ['https://images1.vinted.net/new.jpg'] });
    await saveLabelFacts(env, id, facts, 0);
    expect(get()).toMatchObject({ gallery_version: 1, label_status: null, label_facts: null, brand: 'Vintage', size_length: 'L', hidden_gem_score: null });
    expect((await searchProducts(env, { q: 'Borgonuovo', garment: 'suit' })).total).toBe(0);
  });

  it('retains a reviewed Vinted gallery across different card sizes and expiring URLs', async () => {
    const photo = 'https://images1.vinted.net/t/03_shirt/f800/full.webp?s=1';
    const images = [photo, 'https://images1.vinted.net/t/02_label/f800/full.webp'];
    await save({ available: true, images });
    await transcribe(env, id, 0, 2, 'Giorgio Armani Borgonuovo 21 Vestimenta SpA 42L');
    await save({ images: ['https://images2.vinted.net/t/03_shirt/300x400/thumb.webp?s=2'] });
    await save({ available: true, images: [photo.replace('s=1','s=3'), images[1]] });
    expect(get()).toMatchObject({ gallery_version: 0, label_status: 'read' });
    expect(JSON.parse(get().armani_date)).toMatchObject({ from: 1983, to: 2005, photos: [2] });
    await save({ images: [photo.replace('03_shirt','04_different')] });
    expect(get()).toMatchObject({ gallery_version: 1, label_facts: null, enriched_at: null });
  });

  it('reserves the final label attempt before concurrent jobs can spend it twice', async () => {
    await save({ images: Array.from({ length: 12 }, (_, i) => 'photo-' + i) });
    env.db.exec('UPDATE products SET label_failures=2');
    const run = vi.fn().mockResolvedValue({ response: null });
    const cloud = { ...env, LOCAL_MODE: false, AI: { run }, PHOTOS: photoStore() };
    const results = await Promise.allSettled([applyLabelCheck(cloud, id, true), applyLabelCheck(cloud, id, true)]);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    expect(run).toHaveBeenCalledTimes(3);
    expect(get()).toMatchObject({ label_failures: 3, label_checked_at: null, label_status: 'failed' });
    await applyLabelCheck(cloud, id, true);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it.each([false, true])('retries an incomplete label read without publishing partial corrections (legible: %s)', async legible => {
    await save({ images: Array.from({ length: 8 }, (_, i) => 'photo-' + i) });
    const answer = { labels: legible ? [{ photo: 8, kind: 'size', text: 'IT 54R' }] : [], size_text: legible ? 'IT 54R' : null };
    const run = vi.fn().mockResolvedValueOnce({ response: answer }).mockResolvedValueOnce({ response: null })
      .mockResolvedValue({ response: { labels: [] } });
    const cloud = { ...env, LOCAL_MODE: false, AI: { run }, PHOTOS: photoStore() };
    await expect(applyLabelCheck(cloud, id, true)).rejects.toThrow('Label inference failed');
    expect(get()).toMatchObject({ label_checked_at: null, label_status: 'failed', label_failures: 1, size_eu: '52' });
    await applyLabelCheck(cloud, id, true);
    expect(get()).toMatchObject({ label_status: 'unreadable', label_failures: 0 });
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('limits style attempts per gallery at scheduling and delivery, then accepts a replacement', async () => {
    await save({ available: true });
    const run = vi.fn().mockResolvedValue({ response: null });
    const cloud = { ...env, LOCAL_MODE: false, AI: { run }, PHOTOS: photoStore(), SCRAPE_QUEUE: { sendBatch: vi.fn() } };
    const check = () => processScrapeQueue({ kind: 'style', productId: id }, cloud);
    for (let n = 0; n < 3; n++) await expect(check()).rejects.toThrow('No usable style response');
    expect((await runMaintenance(cloud)).queuedStyle).toBe(0);
    await check();
    expect(run).toHaveBeenCalledTimes(3);
    expect(get().style_checked_at).toBeNull();
    await save({ available: true, images: ['replacement'] });
    expect((await runMaintenance(cloud)).queuedStyle).toBe(1);
    run.mockResolvedValue({ response: { closure: 'double', confidence: 1 } });
    await check();
    await check();
    expect(run).toHaveBeenCalledTimes(4);
    expect(get().style_checked_at).toBeTruthy();
  });

  it('keeps a late card batch from reusing a gallery version for different photos and prices', async () => {
    await save();
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    const batch = env.DB.batch.bind(env.DB);
    vi.spyOn(env.DB, 'batch').mockImplementationOnce(async writes => {
      await save({ images: ['newer'] });
      return batch(writes);
    });
    await save({ ...card('1', 90), images: ['delayed'] });
    expect(get()).toMatchObject({ gallery_version: 1, image_urls: '["newer"]', price_current_cents: 20000 });
    expect(env.db.prepare('SELECT count(*) n FROM price_history').get().n).toBe(1);
    expect(alerts()).toEqual(['new_match']);
  });

  it('stores visual checks under their captured gallery and discards superseded responses', async () => {
    await save({ available: true, title: 'Kiton cashmere overcoat', description: null });
    await save({ available: true, title: 'Kiton cashmere overcoat', description: null, images: ['https://example.org/a.jpg'] });
    const put = vi.fn();
    const run = vi.fn(async () => {
      await save({ available: true, title: 'Kiton cashmere overcoat', description: null, images: ['https://example.org/b.jpg'] });
      return { response: { garment_type: 'book', color: 'black', confidence: 1 } };
    });
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1,2,3]), { headers: { 'Content-Type': 'image/jpeg' } }));
    const cloud = { ...env, LOCAL_MODE: false, AI: { run }, PHOTOS: { ...photoStore(), put } };
    await processScrapeQueue({ kind: 'visual', productId: id }, cloud);
    expect(put.mock.calls[0][0]).toBe('photos/vinted:1/v1/0');
    expect(run).toHaveBeenCalledOnce();
    expect(get()).toMatchObject({ gallery_version: 2, stored_photos: null, visual_facts: null, visual_checked_at: null,
      cut: null, is_coat: 1, is_black: 0 });
  });

  it('keeps the new visual verdict when a detail read expands the gallery', async () => {
    const title = 'Kiton cashmere overcoat';
    await save({ title, description: null });
    env.db.exec("UPDATE products SET cut='short', is_coat=0, is_black=1, color_primary='black'");
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const body = { text: 'Buy now\nSize: 42L\nDescription: ' + 'Fine tailoring. '.repeat(24),
      html: '<h1>' + title + '</h1><img data-testid="item-photo-1--img" src="https://images1.vinted.net/new.jpg">' };
    const run = vi.fn().mockResolvedValueOnce({ response: null })
      .mockResolvedValueOnce({ response: { garment_type: 'coat', color: 'navy', confidence: 1 } });
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1,2,3]), { headers: { 'Content-Type': 'image/jpeg' } }));
    const cloud = { ...env, LOCAL_MODE: false, AI: { run }, GOVERNOR: { idFromName: x => x, get: () => governor },
      BROWSER: { quickAction: async () => Response.json({ result: [{ results: [body] }] }) } };
    await enrichProduct(cloud, id, { throwOnFailure: true, rates: prices });
    expect(run).toHaveBeenCalledTimes(2);
    expect(get()).toMatchObject({ gallery_version: 1, is_coat: 1, cut: null, is_black: 0 });
    expect(get().visual_checked_at).toBeTruthy();
    expect(JSON.parse(get().visual_facts)).toMatchObject({ color: 'navy' });
  });

  it('ignores a photo length prediction if a newer gallery arrived during inference', async () => {
    const coat = { title: 'Kiton cashmere overcoat', description: null };
    await save(coat);
    const classify = vi.fn(async () => {
      await save({ ...coat, images: ['replacement'] });
      return Response.json({ results: [{ best: 'short', margin: 1 }] });
    });
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1,2,3]), { headers: { 'Content-Type': 'image/jpeg' } }));
    const cloud = { ...env, LOCAL_MODE: false, FASHION_MODEL: { fetch: classify } };
    await processScrapeQueue({ kind: 'length', productId: id }, cloud);
    expect(classify).toHaveBeenCalled();
    expect(get()).toMatchObject({ gallery_version: 1, photo_length_checked_at: null, photo_length: null, cut: null });
  });

  it('rebuilds coat eligibility and colour from seller text when only the cover changes', async () => {
    const coat = { title: 'Kiton cashmere overcoat', description: null };
    await save({ ...coat, available: true });
    env.db.exec("UPDATE products SET visual_checked_at=datetime('now'), visual_facts='{}', cut='short', is_coat=0, " +
      "is_black=1, color_primary='black', color_hex='#000000', color_score=0");
    await save({ ...coat, images: ['replacement'] });
    expect(get()).toMatchObject({ gallery_version: 1, is_coat: 1, cut: null, is_black: 0, color_primary: null,
      color_hex: null, color_score: 1, visual_checked_at: null, visual_facts: null });
    await save({ ...coat, available: true, images: ['another'], description: 'Black, back length 124 cm' });
    expect(get()).toMatchObject({ is_coat: 1, is_black: 1, length_cm: 124, cut: 'long' });
  });

  it('does not reward the seller for an outage or conflate it with an unreadable label', async () => {
    await save({ description: 'Cashmere 100%' });
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1,2,3]), { headers: { 'Content-Type': 'image/jpeg' } }));
    const run = vi.fn().mockRejectedValue(Error('model offline'));
    const cloud = { ...env, LOCAL_MODE: false, AI: { run }, PHOTOS: { get: async () => null } };
    await expect(applyLabelCheck(cloud, id, true)).rejects.toThrow();
    expect(run).toHaveBeenCalledOnce();
    expect(get()).toMatchObject({ label_checked_at: null, label_status: 'failed', label_failures: 1, hidden_gem_score: null });
    await saveLabelFacts(env, id, readTickets([]).facts, 0);
    expect(get()).toMatchObject({ label_status: 'unreadable', label_failures: 0, hidden_gem_score: null });
  });

  it('links a normalised hosted production size to its care ticket, excluding lining from local OCR', async () => {
    await save({ sizeField: '42R', images: ['https://images1.vinted.net/1.jpg', 'https://images1.vinted.net/2.jpg'] });
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([1,2,3]), { headers: { 'Content-Type': 'image/jpeg' } }));
    const run = async () => ({ response: { labels: [
      { photo: 1, kind: 'brand', text: 'GIORGIO ARMANI' },
      { photo: 2, kind: 'care', text: 'Taglia 42 Tg prod 52 Statura Lun Vestimenta SpA' },
    ], brand_text: 'GIORGIO ARMANI' } });
    const result = await applyLabelCheck({ ...env, LOCAL_MODE: false, AI: { run }, PHOTOS: { get: async () => null } }, id);
    expect(result).toContainEqual(expect.objectContaining({ field: 'size_length', to: 'L', photos: [2] }));
    expect(readTickets([{ photo: 2, text: 'Futter: 100% cashmere' }]).facts.composition_text).toBeNull();
  });

  it('keeps a reviewed Vestimenta ticket separate from the Borgo 21 joint venture', async () => {
    await save({ sizeField: '42R' });
    await transcribe(env, id, 0, 1, 'Giorgio Armani A Milano Borgonuovo 21 Taglia 42 Tg prod 52 Statura Lun Vestimenta SpA 29.96');
    expect(get()).toMatchObject({ size_eu: '52', size_length: 'L' });
    expect(JSON.parse(get().armani_date)).toMatchObject({ from: 1983, to: 2005, photos: [1] });
    expect(JSON.parse(get().seller_facts).size_length).toBe('R');
    expect(dateArmani('Giorgio Armani', { text: 'Borgo 21 SpA', photos: [1] })?.from).toBe(2001);
    await expect(transcribe(env, id, 2, 1, 'Kiton')).rejects.toThrow('current listing');
  });

  it('links parsed fields to the right photos, reconciles equivalent tickets and abstains on conflict', async () => {
    await save({ brand: 'Vintage', title: 'Vintage double breasted two piece suit', sizeField: '42R',
      images: ['one', 'two', 'three'] });
    await transcribe(env, id, 0, 1, 'Giorgio Armani Borgonuovo 21');
    await transcribe(env, id, 0, 2, 'Made in Italy. Taglia 42 Tg prod 52 Statura Lun Vestimenta SpA');
    await transcribe(env, id, 0, 3, '42L 70% WOOL/LAINE/LANA 20% NYLON/POLY AMIDE/NILON 10% CASHMERE/CACHEMIRE LINING 100% VISCOSE');
    expect(get()).toMatchObject({ brand: 'Giorgio Armani', label_origin: 'Italy', size_length: 'L',
      material_cashmere_pct: 10, material_wool_pct: 70 });
    expect(JSON.parse(get().label_corrections)).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'brand', photos: [1] }),
      expect.objectContaining({ field: 'size_length', photos: [2,3] }),
      expect.objectContaining({ field: 'rl_origin', photos: [2] }),
      expect.objectContaining({ field: 'materials', photos: [3] }),
    ]));
    expect(JSON.parse(get().armani_date)).toMatchObject({ from: 1983, to: 2005, confidence: 'medium', photos: [1,2] });
    await transcribe(env, id, 0, 3, 'Kiton 44R');
    expect(get()).toMatchObject({ brand: 'Vintage', hidden_gem_score: 0, label_corrections: '[]', size_length: 'R',
      review_reason: 'Conflicting label readings' });
    expect(JSON.parse(get().armani_date)).toMatchObject({ from: null, to: null, confidence: 'unknown', candidate: false });
    await transcribe(env, id, 0, 3, 'US 42L');
    expect(get()).toMatchObject({ brand: 'Giorgio Armani', size_length: 'L', review_reason: null });
    expect(alerts()).toEqual(['new_match']);
  });

  it('accepts complementary sizes without allowing OCR to replace a reviewed ticket', async () => {
    const { facts, conflict } = readTickets([
      { photo: 1, text: 'Giorgio Armani 42L 100% pure new wool', reviewed: true },
      { photo: 2, text: 'IT 52 100% LANA' },
    ]);
    expect(conflict).toBe(false);
    expect(facts.size_text).toBe('42L');
    await save({ images: ['one', 'two'] });
    await saveLabelFacts(env, id, facts, 0);
    await saveLabelFacts(env, id, readTickets([{ photo: 1, text: 'Kiton 44R' }]).facts, 0);
    expect(get()).toMatchObject({ brand: 'Giorgio Armani', size_length: 'L' });
  });

  it('retains competing seller dates and ignores lines used only for comparison', () => {
    const listing = 'Giorgio Armani Black Label, distinguished from the brand’s secondary lines such as Armani Collezioni, Mani and Emporio Armani.';
    const dated = dateArmani(listing + ' Believed to date from the 1980s or 1990s.', null);
    expect(dated).toMatchObject({ claimed: '1980s / 1990s', candidate: false, nineties: false,
      from: null, to: null, conflicts: ['Seller also suggests a date outside 1980–85'] });
    expect(dateArmani('90s ' + listing, null)?.nineties).toBe(true);
    expect(dateArmani('Armani 1990s wool blazer. Hilton manufactured jackets throughout the 80s and 90s.', null))
      .toMatchObject({ claimed: '1990s', nineties: true });
    expect(dateArmani('Rare 90s Armani coat. See a documented FW 1992 example.', null)?.claimed).toBe('1990s');
    expect(dateArmani('Vintage 1992 Armani blazer. Era: 1990s (1992)', null)?.claimed).toBe('1992');
    expect(dateArmani('Armani suit (circa 2011–2015)', null)?.claimed).toBe('2011–2015');
    expect(dateArmani('1990s Giorgio Armani, not Armani Collezioni', null)?.nineties).toBe(true);
    expect(dateArmani('1990s Armani Collezioni, unlike Emporio Armani', null)?.nineties).toBe(false);
    expect(dateArmani('1990s ' + listing, { text: 'Armani Collezioni', photos: [1] }))
      .toMatchObject({ from: 2000, nineties: false });
  });

  it('dates tags conservatively, separately from claims, and excludes contradictions and reissues', () => {
    const title = 'Giorgio Armani soft shoulder, herringbone suit';
    const tag = { text: 'Giorgio Armani Borgonuovo 21 G.F.T.', photos: [4] };
    expect(dateArmani(title, tag)).toMatchObject({ candidate: true, from: 1983, to: 2001, photos: [4] });
    expect(dateArmani(title + ' 1990s', tag)?.candidate).toBe(false);
    expect(dateArmani(title + ' 1980', tag)?.candidate).toBe(false);
    expect(dateArmani('Armani vintage Borgonuovo 21', null)).toMatchObject({ from: null, to: null, candidate: false });
    expect(dateArmani(title, { ...tag, text: 'Armani Collezioni' })).toMatchObject({ candidate: false, from: 2000 });
    expect(dateArmani(title, { ...tag, text: 'Armani Le Collezioni' })?.from).toBe(1979);
    expect(dateArmani(title, { photos: [3], readings: [{ photo: 3, text: 'GIORGIO ARMANI LECOLLEZIONI' }] }))
      .toMatchObject({ from: 1979, photos: [3], to: null });
    expect(dateArmani(title, { ...tag, text: tag.text + ' Certilogo' })).toMatchObject({ candidate: false, from: null, to: null });
    expect(dateArmani(title, tag, 'https://example.com/cod-GM004213-a')).toMatchObject({ candidate: false, reissue: true });
    expect(dateArmani('Brioni suit', null)).toBeNull();
    expect(dateArmani('90s Emporio Armani', null)?.nineties).toBe(true);
    expect(dateArmani('Vintage ArmaniFW1996 red suit', null)).toMatchObject({ claimed: '1996', nineties: true, from: null });
    expect(dateArmani(title + ' AW1994', tag)?.candidate).toBe(false);
    expect(dateArmani(title + ' SS1994 re-edition', tag)?.nineties).toBe(false);
    expect(dateArmani(title + ' article QW1994', tag)?.claimed).toBeNull();
    expect(dateArmani(title, { photos: [1], readings: [{ photo: 1, text: 'Size 42L' }],
      line_text: 'Borgonuovo 21', model_text: 'GFT' })).toMatchObject({ from: null, to: null, confidence: 'unknown' });
    expect(dateArmani('90s Armani Collezioni', null)?.nineties).toBe(false);
    expect(dateArmani('90s ' + title + ' CLG 000000000000', null)?.nineties).toBe(false);
    expect(dateArmani(title + ' Borgo 21 SpA', null)).toMatchObject({ candidate: false, from: null });
    expect(dateArmani('Giorgio Armani 1990s', { text: 'Vestimenta SpA 29.96 Stag. 46', photos: [1] }))
      .toMatchObject({ claimed: '1990s', nineties: true, from: 1979, to: 2005 });
    expect(dateArmani('1983 Giorgio Armani', { photos: [], text: 'Certilogo' })?.from).toBeNull();
    expect(dateArmani(title + ' 80s / 90s', tag)?.candidate).toBe(false);
    expect(dateArmani(title + ' CHF 1990', tag)?.claimed).toBeNull();
    expect(dateArmani(title + ' © 2026', tag)).toMatchObject({ claimed: null, candidate: true });
    expect(dateArmani('Giorgio Armani 90s © 2026', null)?.nineties).toBe(true);
    expect(dateArmani('Giorgio Armani Article 1995', null)?.claimed).toBeNull();
  });
});

describe('free discovery and maintenance', () => {
  it('imports in-stock Shopify inventory once, revalidates and handles sold variants', async () => {
    const item = { id: 12, handle: 'suit', vendor: 'Armani', title: card().title, body_html: '<style>.x {}</style>Jacket length: 81 cm',
      images: [], variants: [{ title: '42L', price: '150.00', available: true }] };
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response('Shopify.currency = {"active":"CHF"}', { headers: { ETag: '"c"' } }))
      .mockResolvedValueOnce(Response.json({ products: [item] }, { headers: { ETag: '"p"' } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    vi.stubGlobal('fetch', fetcher);
    expect(await scanSource(env, 'sylk', prices)).toMatchObject({ added: 1, sets: 1, error: null });
    expect(await scanSource(env, 'sylk', prices)).toMatchObject({ requests: 0, error: 'deferred' });
    env.db.exec('UPDATE visits SET next_at=0');
    expect(await scanSource(env, 'sylk', prices)).toMatchObject({ added: 0, sets: 0, error: null });
    expect(fetcher.mock.calls[3][1].headers['If-None-Match']).toBe('"p"');
    item.variants[0].available = false;
    fetcher.mockResolvedValueOnce(Response.json({ products: [item] }));
    env.db.exec('UPDATE visits SET next_at=0');
    await scanSource(env, 'sylk', prices);
    expect(env.db.prepare('SELECT is_sold,price_chf_cents,length_cm FROM products').get()).toMatchObject({ is_sold: 1, price_chf_cents: 15000, length_cm: 81 });
    expect(alerts()).toEqual(['new_match']);
    expect(dealerListing(item, 'https://example.org', undefined).priceText).toBeNull();
  });

  it('uses only the product gallery and distinguishes a public card from inventory', async () => {
    await save({ title: 'Armani suit 42L', description: null });
    const html = '<script type="application/ld+json">' + JSON.stringify({ '@type':'Product', name: 'Armani suit 42L',
      description: 'Matching trousers. Back length — 33"', image: card().images[0], offers: { availability: 'InStock', priceCurrency: 'CHF', price: 198 } })
      + '</script><img data-testid="item-photo-2--img" src="https://images1.vinted.net/tag.jpg"><img src="https://images1.vinted.net/recommended.jpg">';
    expect((await searchProducts(env, { garment: 'suit', styles: ['inventory'] })).total).toBe(0);
    const detail = marketplaceDetail(get(), html);
    expect(detail.images).toHaveLength(2);
    await save(detail);
    expect(get()).toMatchObject({ suit_set: 'complete', length_cm: 83.8 });
    expect(JSON.parse(get().seller_facts).source).toBe('detail');
    const mixed = { '@type': 'Product', url: card().url, name: card().title,
      offers: [{ url: card('2').url, availability: 'InStock' }] };
    expect(marketplaceDetail(get(), '<script type="application/ld+json">' + JSON.stringify(mixed) + '</script>')).toBeNull();
    expect((await searchProducts(env, { garment: 'suit', styles: ['inventory'] })).total).toBe(1);
    expect(alerts()).toEqual(['new_match']);
    expect(marketplaceDetail(get(), '<div>Sold out</div>')).toBeNull();
    expect(suitSet('Armani スーツ 着丈約78cm 股下約77cm')).toBe('complete');
    expect(parseExplicitLength('肩幅約48cm 着丈約78cm 袖丈約61cm')).toBe(78);
  });

  it('archives untraceable legacy claims, restoring only fields still set to the old correction', () => {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(readFileSync('schema.sql', 'utf8'));
      for (const file of readdirSync('migrations').filter(f => f.endsWith('.sql') && f < '0022').sort()) {
        db.exec(readFileSync('migrations/' + file, 'utf8'));
      }
      const insert = db.prepare(`INSERT INTO products(id,platform_id,external_id,url,title,brand,size_eu,
        material_cashmere_pct,material_wool_pct,material_vicuna_pct,vicuna_hidden,label_facts,label_corrections,label_checked_at)
        VALUES (?, 'vinted', ?, ?, 'Wool coat', 'Kiton', '50', 90, 0, 10, 1, ?, ?, '2026-12-01')`);
      const corrections = JSON.stringify([{ field: 'brand', from: null, to: 'Kiton' },
        { field: 'size_eu', from: '46', to: '52' },
        { field: 'materials', from: { wool: -1 }, to: { cashmere: 90, vicuna: 10 } }]);
      const old = { brand_text: 'Kiton', photos: [2] };
      const reviewed = { ...old, readings: [{ photo: 2, text: 'Kiton', reviewed: true }] };
      for (const [key, facts] of [['old', old], ['unsupported', { photos: [] }], ['read', reviewed]]) {
        insert.run(key, key, 'https://www.vinted.com/items/' + key, JSON.stringify(facts), corrections);
      }
      db.exec("INSERT INTO product_legacy_details(product_id,size_uk) VALUES ('old','42')");
      db.exec(readFileSync('migrations/0022_legacy_labels.sql', 'utf8'));
      for (const key of ['old', 'unsupported']) {
        expect(db.prepare('SELECT * FROM products WHERE id=?').get(key)).toMatchObject({
          brand: null, size_eu: '50', material_cashmere_pct: 0, material_wool_pct: -1, material_vicuna_pct: 0,
          vicuna_hidden: 0, label_checked_at: null, label_facts: null, label_corrections: null });
      }
      const saved = db.prepare("SELECT * FROM product_legacy_details WHERE product_id='old'").get();
      expect(saved.size_uk).toBe('42');
      expect(JSON.parse(saved.label_snapshot)).toMatchObject({ facts: old, corrections: JSON.parse(corrections) });
      expect(db.prepare("SELECT * FROM products WHERE id='read'").get()).toMatchObject({
        brand: 'Kiton', label_facts: JSON.stringify(reviewed), vicuna_hidden: 1, label_checked_at: '2026-12-01' });
      expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    } finally {
      db.close();
    }
  });

  it('migrates a legacy suit once and never queues cloud work in free mode', async () => {
    env.db.exec("INSERT INTO products(id,platform_id,external_id,url,title,is_coat,price_current_cents,price_currency,price_chf_cents) " +
      "VALUES ('vinted:1','vinted','1','https://www.vinted.com/items/1','Armani suit with matching trousers US 42 Long',0,20000,'CHF',20000)");
    const report = await runMaintenance(env, { labelLimit: 100, embedLimit: 100, lengthLimit: 100 });
    expect(report).toMatchObject({ repriced: 0, queuedBackfill: 0, queuedEmbeds: 0, queuedLabels: 0, reclassified: 1 });
    expect(get()).toMatchObject({ suit_set: 'complete', size_eu: '52', size_length: 'L' });
    expect((await runMaintenance(env)).reclassified).toBe(0);
    expect(alerts()).toEqual(['new_match']);
    await expect(enrichProduct(env, id)).rejects.toThrow('disabled');
    await expect(processScrapeQueue({ kind: 'length', productId: id }, env)).rejects.toThrow('disabled');
  });

  it.each(['title', 'vector'])('checks complete suits across platforms during the %s duplicate sweep', async mode => {
    await save();
    const other = { ...card('2'), url: 'https://www.grailed.com/listings/2' };
    if (mode === 'vector') other.title = 'Armani black double breasted two piece suit with matching trousers';
    await saveProduct(other, 'grailed', env, prices);
    await save({ ...card('3'), sizeField: '42R', title: card().title.replace('42L', '42R') });
    expect(get()).toMatchObject({ is_coat: 0, garment: 'suit', suit_set: 'complete' });
    const cloud = { ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch: vi.fn() }, VECTORIZE: {
      getByIds: async () => [{ values: [1] }],
      query: async () => ({ matches: [{ score: 1, metadata: { productId: 'grailed:2', platform: 'grailed' } }] }),
    } };
    if (mode === 'vector') env.db.exec("UPDATE products SET embedded_at=datetime('now') WHERE id='vinted:1'");
    const context = mode === 'vector' ? cloud : env;
    expect((await runMaintenance(context)).duplicatesMerged).toBe(1);
    expect(get().duplicate_of).toBe('grailed:2');
    expect(env.db.prepare("SELECT duplicate_of FROM products WHERE id='vinted:3'").get().duplicate_of).toBeNull();
    expect((await runMaintenance(context)).duplicatesMerged).toBe(0);
  });

  it.each(['title', 'vector', 'index'])('keeps distinct suits visible during %s matching', async mode => {
    await save();
    await saveProduct({ ...card('2'), url: 'https://www.grailed.com/listings/2' }, 'grailed', env, prices);
    const query = vi.fn(async () => ({ matches: [{ score: 1, metadata: { productId: 'grailed:2', platform: 'grailed' } }] }));
    const cloud = { ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch: vi.fn() },
      AI: { run: async () => ({ data: [[1]] }) },
      VECTORIZE: { getByIds: async () => [{ values: [1] }], upsert: vi.fn(), query } };
    if (mode === 'vector') {
      env.db.exec("UPDATE products SET embedded_at=datetime('now'), title='Other title' WHERE id='vinted:1'");
    }
    for (const difference of ["closure='single'", "gender='women'", 'size_length=NULL', 'closure=NULL']) {
      env.db.exec("UPDATE products SET closure='double', gender='men', size_length='L'");
      env.db.exec("UPDATE products SET " + difference + " WHERE id='grailed:2'");
      if (mode === 'index') await indexListings(cloud, [id]);
      else await runMaintenance(mode === 'vector' ? cloud : env);
      expect(env.db.prepare('SELECT count(duplicate_of) n FROM products').get().n, difference).toBe(0);
    }
    if (mode !== 'title') expect(query).toHaveBeenCalled();
  });

  it.each(["suit_set='jacket'", "garment='coat'", "size_eu='54'", 'size_length=NULL', "closure='single'", "gender='women'"])(
    'restores a hidden suit when its active keeper changes: %s', async evidence => {
      await save();
      await saveProduct({ ...card('2'), url: 'https://www.grailed.com/listings/2' }, 'grailed', env, prices);
      await runMaintenance(env);
      expect(get().duplicate_of).toBe('grailed:2');
      env.db.exec("UPDATE products SET " + evidence + " WHERE id='grailed:2'");
      await runMaintenance(env);
      expect(get().duplicate_of).toBeNull();
    });

  it('paces saved listings after a successful read, including card jobs and redelivery', async () => {
    await save();
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const quickAction = vi.fn(async () => Response.json({ result: [{ results: [{
      text: 'Buy now\nSize: 42L\nDescription: Matching trousers.\n' + 'Italian tailoring. '.repeat(20),
      html: '<h1>Italian two-piece suit 42L</h1>',
    }] }] }));
    const cloud = { ...env, LOCAL_MODE: false, BROWSER: { quickAction }, SCRAPE_QUEUE: { sendBatch: vi.fn() },
      AI: { run: vi.fn() }, GOVERNOR: { idFromName: x => x, get: () => governor } };
    expect(await enqueueEnrich(cloud, 'vinted', [id])).toEqual([]);
    expect((await runMaintenance(cloud)).queuedRechecks).toBe(1);
    const deliver = () => processScrapeQueue({ kind: 'enrich', productId: id }, cloud);
    await deliver();
    expect(get().enriched_at).toBeTruthy();
    await deliver();
    expect(quickAction).toHaveBeenCalledOnce();
    expect(env.db.prepare("SELECT count(*) n FROM discovery_attempts WHERE kind='saved'").get().n).toBe(0);
    env.db.exec("UPDATE products SET enriched_at='2000-01-01', enrich_queued_at='2000-01-01'");
    expect((await runMaintenance(cloud)).queuedRechecks).toBe(1);
    await deliver();
    expect(quickAction).toHaveBeenCalledTimes(2);
  });

  it.each(['structured', 'text', 'removed'])('discards a delayed %s detail response after a gallery change', async kind => {
    const coat = { title: 'Kiton cashmere overcoat', description: null, sizeField: '52' };
    await save(coat);
    const offer = { '@type': 'Product', name: 'Italian two-piece suit 42L', image: card().images, url: card().url,
      offers: { availability: 'InStock', priceCurrency: 'CHF', price: 90 } };
    const body = { text: 'Buy now\nSize: 42L\nDescription: Matching trousers.\n' + 'Italian tailoring. '.repeat(20),
      html: kind === 'removed' ? '<h1>Page not found</h1>' : '<h1>Italian two-piece suit 42L</h1>' };
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const cloud = { ...env, LOCAL_MODE: false, AI: { run: vi.fn() }, GOVERNOR: { idFromName: x => x, get: () => governor },
      BROWSER: { quickAction: async () => {
        await save({ ...coat, images: ['replacement'] });
        return Response.json({ result: [{ results: [body] },
          { results: kind === 'structured' ? [{ text: JSON.stringify(offer) }] : [] }] });
      } } };
    const before = alerts();
    await enrichProduct(cloud, id, { throwOnFailure: true, rates: prices });
    expect(get()).toMatchObject({ gallery_version: 1, image_urls: '["replacement"]', title: coat.title,
      enriched_at: null, is_sold: 0, price_current_cents: 20000 });
    expect(env.db.prepare('SELECT count(*) n FROM price_history').get().n).toBe(1);
    expect(alerts()).toEqual(before);
  });

  it('paces saved rechecks daily, including inactive items, and stops after three failed reads', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await save();
      env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
      env.db.exec('UPDATE products SET is_active=0');
      const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
      const quickAction = vi.fn().mockRejectedValue(Error('offline'));
      const cloud = { ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch: vi.fn() }, BROWSER: { quickAction },
        GOVERNOR: { idFromName: x => x, get: () => governor } };
      const advance = (hours: number) => vi.setSystemTime(Date.now() + hours * 3600_000);
      const deliver = () => processScrapeQueue({ kind: 'enrich', productId: id }, cloud);
      for (let i = 0; i < 3; i++) {
        expect((await runMaintenance(cloud)).queuedRechecks).toBe(1);
        await expect(deliver()).rejects.toThrow();
        const reads = quickAction.mock.calls.length;
        await deliver();
        expect(quickAction).toHaveBeenCalledTimes(reads);
        advance(6);
        expect((await runMaintenance(cloud)).queuedRechecks).toBe(0);
        advance(19);
      }
      expect((await runMaintenance(cloud)).queuedRechecks).toBe(0);
      expect(get()).toMatchObject({ enriched_at: null, is_active: 0 });
      await save({ images: ['replacement'] });
      expect((await runMaintenance(cloud)).queuedRechecks).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never alerts from a Grailed URL slug after a failed import and leaves the key for a real match', async () => {
    const { url } = env.db.prepare('SELECT url FROM shop_finds WHERE id=305').get();
    env.db.exec("INSERT INTO scrape_jobs(id,platform_id,job_type,status) VALUES('import','grailed','detail','pending')");
    const acquire = vi.fn().mockRejectedValue(Error('offline'));
    const cloud = { ...env, LOCAL_MODE: false, GOVERNOR: { idFromName: x => x, get: () => ({ acquire, report: vi.fn() }) } };
    const job = { kind: 'detail', platformId: 'grailed', jobId: 'import', searchQuery: url, searchParams: { productUrl: url } };
    await processScrapeQueue(job, cloud);
    expect(acquire).toHaveBeenCalledOnce();
    expect(alerts()).toEqual([]);
    expect(env.db.prepare("SELECT status FROM scrape_jobs WHERE id='import'").get().status).toBe('failed');
    expect(env.db.prepare("SELECT is_active FROM products WHERE id='grailed:99055307'").get().is_active).toBe(0);

    env.db.exec("INSERT INTO scrape_jobs(id,platform_id,job_type,status) VALUES('retry','grailed','detail','pending')");
    acquire.mockResolvedValue({ ok: true, waitMs: 0 });
    const body = { text: 'Buy now\nSize: 42L\nDescription: Matching trousers. ' + 'Fine tailoring. '.repeat(25),
      html: '<h1>Italian double-breasted two-piece suit 42L</h1>' };
    await processScrapeQueue({ ...job, jobId: 'retry' }, { ...cloud, AI: { run: vi.fn() },
      BROWSER: { quickAction: async () => Response.json({ result: [{ results: [body] }] }) } });
    expect(env.db.prepare("SELECT status FROM scrape_jobs WHERE id='retry'").get().status).toBe('completed');
    expect(alerts()).toEqual(['new_match']);
  });

  it('keeps saved suits in the enrichment queue just once across overlapping maintenance runs', async () => {
    await save();
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    const sendBatch = vi.fn();
    const cloud = { ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch } };
    await runMaintenance(cloud);
    await runMaintenance(cloud);
    const messages = sendBatch.mock.calls.flatMap(([batch]) => batch.map(m => m.body));
    expect(messages.filter(m => m.kind === 'enrich')).toHaveLength(1);
  });

  it('reserves label capacity for unbranded tailoring without increasing the hosted quota', async () => {
    for (let i = 1; i <= 5; i++) await save(card(String(i)));
    await save({ ...card('6'), brand: 'Vintage', title: 'Italian double breasted two-piece suit', sizeField: null,
      images: ['cover', 'ticket'] });
    const sendBatch = vi.fn();
    await runMaintenance({ ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch } }, { labelLimit: 3 });
    const jobs = sendBatch.mock.calls.flatMap(([batch]) => batch.map(m => m.body));
    const ids = jobs.filter(m => m.kind === 'label').map(m => m.productId);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toContain('vinted:6');
  });

  it('rereads promising archived photos within the allowance, without treating a prior guess as evidence', async () => {
    for (let i = 1; i <= 16; i++) await save(card(String(i)));
    for (let i = 17; i <= 20; i++) {
      await save({ ...card(String(i)), brand: 'Kiton', title: 'Kiton wool coat', sizeField: '50' });
      const productId = 'vinted:' + i;
      env.db.prepare("UPDATE products SET review_reason='Legacy label needs a photo check' WHERE id=?").run(productId);
      env.db.prepare('INSERT INTO product_legacy_details(product_id, label_snapshot) VALUES (?,?)')
        .run(productId, JSON.stringify({ vicuna_hidden: i === 17 ? 0 : 1, gallery_version: i === 18 ? 1 : 0 }));
    }
    const sendBatch = vi.fn();
    const summary = await runMaintenance({ ...env, LOCAL_MODE: false, SCRAPE_QUEUE: { sendBatch } });
    const ids = sendBatch.mock.calls.flatMap(([batch]) => batch.map(m => m.body))
      .filter(m => m.kind === 'label').map(m => m.productId);
    expect(summary.queuedLabels).toBe(15);
    expect(new Set(ids).size).toBe(15);
    expect(ids).toEqual(expect.arrayContaining(['vinted:19', 'vinted:20']));
    expect(ids).not.toContain('vinted:18');
    expect(env.db.prepare('SELECT sum(vicuna_hidden) n FROM products').get().n).toBe(0);
  });

  it('retries a busy queued search with its original job, bounded to three attempts', async () => {
    const body = { kind: 'search', platformId: 'vinted', searchQuery: 'armani suit', jobId: 'busy' };
    env.db.exec("INSERT INTO scrape_jobs(id, platform_id, job_type, status, search_query) VALUES ('busy','vinted','search','pending','armani suit')");
    const acquire = vi.fn().mockResolvedValue({ ok: false, reason: 'busy', retryAfterMs: 180000 });
    const cloud = { ...env, LOCAL_MODE: false, GOVERNOR: { idFromName: () => 'vinted', get: () => ({ acquire }) } };
    const ack = vi.fn(), retry = vi.fn();
    const status = () => env.db.prepare("SELECT status FROM scrape_jobs WHERE id='busy'").get().status;
    for (const attempts of [1, 2, 3]) {
      await queueConsumer.queue({ messages: [{ body, ack, retry, attempts }] }, cloud);
      expect(status()).toBe(attempts === 3 ? 'failed' : 'pending');
    }
    expect(retry).toHaveBeenCalledTimes(2);
    expect(retry).toHaveBeenCalledWith({ delaySeconds: 180 });
    expect(ack).toHaveBeenCalledOnce();
  });

  it('retires stale saved listings from search without reporting a sale or losing the save', async () => {
    await save();
    env.db.exec("INSERT INTO saved_products(id,user_id,product_id) VALUES ('saved','me','vinted:1')");
    env.db.exec("UPDATE products SET last_seen_at='2020-01-01'");
    expect((await runMaintenance(env)).expired).toBe(1);
    expect((await searchProducts(env, { garment: 'suit' })).total).toBe(0);
    expect(env.db.prepare("SELECT product_id FROM saved_products").get().product_id).toBe(id);
    expect(get().is_sold).toBe(0);
    expect(alerts()).toEqual(['new_match']);
  });

  it('accepts repeated cron IDs but surfaces a missed maintenance trigger', async () => {
    const createBatch = vi.fn()
      .mockResolvedValueOnce({ errors: [{ code: 10405 }] })
      .mockResolvedValueOnce({ errors: [{ code: 10002, id: 'cron-maintenance' }] });
    const run = () => scheduledScrape({ cron: '0 */6 * * *', scheduledTime: 0 }, { SCRAPE_RUN: { createBatch } });
    await run();
    await expect(run()).rejects.toThrow('cron-maintenance (10002)');
  });

  it('keeps later Vinted slots after an exhausted busy retry and reports category failures', async () => {
    const event = { timestamp: new Date(0), payload: { phase: 'search', reason: 'cron', platforms: ['vinted'] } };
    const run = (message: string, busySlots = 3) => {
      let attempts = 0;
      const step = {
        sleep: vi.fn(),
        do: async (name: string) => {
          if (name === 'list active platforms') return ['vinted'];
          const category = name.includes('category');
          const error = category ? 'No readable listing cards' : attempts++ < busySlots ? message : null;
          return { platform: 'vinted', query: name, status: error ? 'failed' : 'completed', error,
            found: error ? 0 : 1, added: 0 };
        },
      };
      return ScrapeRunWorkflow.prototype.run.call({ env }, event, step);
    };
    const busy = await run('vinted is busy; retry in 3 min');
    expect(busy).toMatchObject({ searches: 12, found: 11, categoryPages: 1 });
    expect(busy.failed).toHaveLength(2);
    expect(busy.failed[1]).toContain('No readable listing cards');
    // Four extra three-minute deferrals total, even with prolonged contention.
    expect(await run('vinted is busy; retry in 3 min', 15)).toMatchObject({ searches: 12, found: 1 });
    expect(await run('vinted is paused after a block')).toMatchObject({ searches: 1, categoryPages: 0 });
  });

  it.each([false, true])('keeps 12 new pages inside the platform request budget (all match: %s)', async matching => {
    const post = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', post);
    const title = matching ? 'Vintage Italian two-piece suit 42L' : 'Vintage Italian suit 42R';
    const createBatch = vi.fn(async () => ({ errors: [] }));
    await scheduledScrape({ cron: '0 */6 * * *', scheduledTime: 21600000 }, { SCRAPE_RUN: { createBatch } });
    const runs = createBatch.mock.calls[0][0].instances;
    expect(new Set(runs.map(r => r.id)).size).toBe(6);
    expect(runs.filter(r => r.params.phase === 'maintenance')).toHaveLength(1);
    expect(runs.filter(r => r.params.phase === 'search').every(r => r.params.platforms.length === 1)).toBe(true);
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    let page = 0;
    const browser = { quickAction: async () => {
      const cards = Array.from({ length: 120 }, (_, i) => ({
        html: `<a href="/items/${page * 120 + i}-suit"><img alt="${title}, Brand: Vintage, Size: ${matching ? "42L" : "42R"}"><span data-testid="p--price-text">CHF 200</span></a>`,
        text: '', attributes: [],
      }));
      cards.push({ ...cards[0], html: cards[0].html.replace('-suit"', '-alternate-slug"') });
      return Response.json({ result: [{ results: cards }] });
    } };
    const cloud = { ...env, LOCAL_MODE: false, BROWSER: browser, ALERT_WEBHOOK_URL: 'https://notify.example.test/',
      GOVERNOR: { idFromName: x => x, get: () => governor } };
    const batches = vi.spyOn(env.DB, 'batch');
    const queries = vi.spyOn(env.DB, 'prepare');
    const plans = scheduledSearches('vinted', 0);
    for (const { query } of plans) {
      const jobId = 'scheduled-' + page++;
      env.db.prepare("INSERT INTO scrape_jobs(id, platform_id, job_type, status, search_query) VALUES (?,'vinted','search','pending',?)").run(jobId, query);
      await processScrapeQueue({ kind: 'search', platformId: 'vinted', searchQuery: query, jobId }, cloud);
    }
    expect(env.db.prepare("SELECT count(*) n FROM scrape_jobs WHERE status='completed'").get().n).toBe(12);
    expect(env.db.prepare('SELECT count(*) n FROM price_history').get().n).toBe(1440);
    expect(alerts()).toHaveLength(matching ? 1440 : 0);
    expect(post.mock.calls.length).toBeLessThanOrEqual(12 * 5);
    if (matching) {
      expect(post.mock.calls.length).toBeGreaterThan(0);
      expect(env.db.prepare('SELECT count(notify_after) n FROM alerts').get().n).toBe(1440 - post.mock.calls.length);
    }
    // Each batch, however many statements it contains, uses one D1 request.
    const batched = batches.mock.calls.reduce((n, [items]) => n + items.length, 0);
    expect(queries.mock.calls.length - batched + batches.mock.calls.length).toBeLessThan(500);
  });

  it('does not preserve a legacy letter conversion when a thin card arrives before backfill', async () => {
    const title = 'Armani Collezioni Suit G-Line Two Piece EU 52 Trousers Jacket';
    await save({ title, description: null, available: true, sizeField: 'S' });
    env.db.exec("UPDATE products SET seller_facts=NULL, suit_set=NULL, size_eu='46', size_length='S'");
    await save({ title, sizeField: 'S', description: null });
    expect(get()).toMatchObject({ size_eu: '52', size_length: null });
    expect(JSON.parse(get().seller_facts)).toMatchObject({ size_eu: '52', size_length: null, source: 'legacy' });
    expect(alerts()).toEqual([]);
  });

  it('drops ungrounded legacy Long claims and checks only current inventory', async () => {
    await save({ available: true, sizeField: '52 / L', title: 'Armani two-piece suit 52 / L' });
    env.db.exec("UPDATE products SET seller_facts=NULL, size_length='L', length_cm=82, description='Sleeve length 82 cm'");
    await runMaintenance(env);
    expect(get()).toMatchObject({ size_eu: '52', size_length: null, length_cm: null });
    expect(alerts()).toEqual([]);
    expect(JSON.parse(get().seller_facts).source).toBe('legacy');
    expect((await searchProducts(env, { garment: 'suit', styles: ['inventory'] })).total).toBe(0);
    env.db.exec("UPDATE products SET seller_facts=json_set(seller_facts,'$.source','detail'), enriched_at='2021-01-01'");
    expect((await searchProducts(env, { garment: 'suit', styles: ['inventory'] })).total).toBe(0);
  });

  it('stops at the Grailed footer before extracting seller dates, stock, size and set evidence', async () => {
    const title = 'Vintage Giorgio Armani Suit 44L';
    await saveProduct({ ...card(), title, sizeField: '44', description: null }, 'grailed', env, prices);
    const text = 'Description\nA double‑breasted suit.\nSize Type: Regular\nSize: 44\n' +
      'Grailed Purchase Protection\n\nWe want you to feel safe buying and selling on Grailed.\n' +
      'Terms and conditions. '.repeat(14) + '\nMatching trousers\nBuy now\nGrailed © 2026';
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const cloud = { ...env, LOCAL_MODE: false, AI: { run: vi.fn() },
      GOVERNOR: { idFromName: x => x, get: () => governor },
      BROWSER: { quickAction: async () => Response.json({ result: [{ results: [{ text, html: '<h1>' + title + '</h1>' }] }] }) } };
    await enrichProduct(cloud, 'grailed:1', { throwOnFailure: true, rates: prices });
    const row = env.db.prepare("SELECT * FROM products WHERE id='grailed:1'").get();
    expect(row.description).not.toContain('Grailed');
    expect(JSON.parse(row.seller_facts)).toMatchObject({ source: 'unverified', raw_size: '44' });
    expect(JSON.parse(row.armani_date).claimed).toBeNull();
    expect(row).toMatchObject({ suit_set: 'unknown', closure: 'double', size_eu: '54', size_length: 'L' });
  });

  it('uses the hosted Vinted page’s own offer without calling a model or mixing in recommendations', async () => {
    await save({ title: 'Italian suit 42L', description: null });
    const offer = { '@type': 'Product', name: 'Italian suit 42L', description: 'Matching trousers. Back length 82 cm.',
      url: card().url, offers: { availability: 'https://schema.org/InStock', priceCurrency: 'CHF', price: 210 } };
    const unrelated = { ...offer, url: card('2').url, description: 'Jacket only', offers: { availability: 'SoldOut' } };
    const body = { text: 'Size: 42L\n' + 'Fine tailoring. '.repeat(24), html: '<h1>Italian suit 42L</h1>' };
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const cloud = { ...env, LOCAL_MODE: false, AI: { run: vi.fn() }, GOVERNOR: { idFromName: x => x, get: () => governor },
      BROWSER: { quickAction: async () => Response.json({ result: [
        { results: [body] }, { results: [{ text: JSON.stringify([unrelated, offer]) }] },
      ] }) } };
    await enrichProduct(cloud, id, { throwOnFailure: true, rates: prices });
    expect(get()).toMatchObject({ is_sold: 0, suit_set: 'complete', length_cm: 82, price_chf_cents: 21000 });
    expect(cloud.AI.run).not.toHaveBeenCalled();
    expect(alerts()).toEqual(['new_match']);
    offer.offers.availability = 'https://schema.org/SoldOut';
    await enrichProduct(cloud, id, { throwOnFailure: true, rates: prices });
    expect(get().is_sold).toBe(1);
  });

  it('isolates Vinted product photos, avoids AI-only jacket lengths and rejects unsupported detail pages', async () => {
    await save({ title: 'Armani suit 42R', sizeField: '42R', description: null });
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const body = { text: 'Size: 42R\nDescription: Suit with matching trousers. ' + 'Fabric. '.repeat(40),
      html: '<h1>Armani suit 42R</h1><img data-testid="item-photo-1--img" src="https://images1.vinted.net/suit.jpg"><img src="https://images1.vinted.net/recommended.jpg">' };
    const cloud = { ...env, LOCAL_MODE: false, AI: { run: async () => ({ response: { length_cm: 85 } }) },
      GOVERNOR: { idFromName: x => x, get: () => governor },
      BROWSER: { quickAction: async () => Response.json({ result: [{ results: [body] }] }) } };
    await enrichProduct(cloud, id, { throwOnFailure: true, rates: prices });
    expect(get()).toMatchObject({ length_cm: null, suit_set: 'complete', size_length: 'R',
      image_urls: '["https://images1.vinted.net/suit.jpg"]' });
    const checked = () => searchProducts(env, { garment: 'suit', styles: ['inventory'] });
    expect((await checked()).total).toBe(0);
    body.text += '\nBuy now';
    await enrichProduct(cloud, id, { throwOnFailure: true, rates: prices });
    expect((await checked()).total).toBe(1);
    body.html = '<h1>Sign in</h1>';
    body.text = 'Unrelated page. '.repeat(30);
    const before = get();
    await expect(enrichProduct(cloud, id, { throwOnFailure: true, rates: prices })).rejects.toThrow('No listing details');
    expect(get()).toEqual(before);
  });

  it('reads French Vinted suit cards with an empty alt, keeps the item link and skips profile links', async () => {
    const html = `<img alt="" src="https://images1.vinted.net/suit.jpg">
      <a href="/member/123"></a><a href="/items/1-costume?ref=search">
      <div title="Costume croisé d'été, marque: MANI, état: Très bon état, taille: 52, 80.00 €, 84.70 €"></div></a>
      <p data-testid="1--description-title">MANI</p>
      <p data-testid="1--description-subtitle">52 · Très bon état</p>
      <span data-testid="1--price-text">80,00&nbsp;€</span><button>84,70 €</button>`;
    const governor = { acquire: async () => ({ ok: true, waitMs: 0 }), report: vi.fn() };
    const quickAction = vi.fn(async () => Response.json({ result: [{ results: [
      { html, text: '', attributes: [] },
      { html: html.replace('/items/1-costume', 'https://www.vinted.fr.example/items/2-costume'), text: '', attributes: [] },
    ] }] }));
    const cloud = { ...env, LOCAL_MODE: false, BROWSER: { quickAction },
      GOVERNOR: { idFromName: x => x, get: () => governor } };
    const event = { timestamp: new Date(0),
      payload: { phase: 'search', reason: 'manual', platforms: ['vinted'], queries: ['costume armani'] } };
    const step = { do: async (_name, ...args) => args.at(-1)(), sleep: vi.fn() };
    await ScrapeRunWorkflow.prototype.run.call({ env: cloud }, event, step);
    expect(quickAction).toHaveBeenCalledTimes(1);
    expect(quickAction.mock.calls[0][1].url).toBe('https://www.vinted.fr/catalog/1789-suit-sets?search_text=costume%20armani');
    expect(env.db.prepare('SELECT count(*) n FROM products').get().n).toBe(1);
    expect(get()).toMatchObject({ title: "Costume croisé d'été", brand: 'Mani', garment: 'suit',
      price_current_cents: 8000, price_currency: 'EUR', size_eu: '52', size_length: null,
      condition: 'Très bon état', url: 'https://www.vinted.fr/items/1-costume' });
  });

  it('uses the same regional inventory for local scans and detail reads, retaining one Vinted ID', async () => {
    const index = PLATFORM_SUIT_QUERIES.vinted.indexOf('completo armani');
    vi.spyOn(Date, 'now').mockReturnValue(index * 2 * 21600000);
    const name = "Completo d'estate Armani";
    const html = `<html><body><div data-testid="product-item-id-1"><a href="/items/1-abito">
      <img alt="${name}, marca: Armani, condizioni: Ottime, taglia: 52, 90.00 €">
      <span data-testid="1--price-text">90,00 €</span></a></div>` + 'Public shop. '.repeat(28) + '</body></html>';
    const item = { '@type': 'Product', name, url: '/items/1-abito',
      offers: { availability: 'InStock', priceCurrency: 'EUR', price: 90 } };
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(html)).mockResolvedValueOnce(new Response(
      `<span data-testid="item-attributes-size">Taglia52R</span><script type="application/ld+json">${JSON.stringify(item)}</script>`));
    vi.stubGlobal('fetch', fetcher);
    expect(await scanSource(env, 'vinted', prices)).toMatchObject({ added: 1, error: null });
    expect(fetcher.mock.calls[0][0]).toContain('https://www.vinted.it/catalog/1789-suit-sets');
    expect(get()).toMatchObject({ title: name, url: 'https://www.vinted.it/items/1-abito', size_eu: '52' });
    env.db.exec('UPDATE visits SET next_at=0');
    expect(await scanSource(env, 'vinted', prices, true)).toMatchObject({ requests: 1, error: null });
    expect(fetcher.mock.calls[1][0]).toBe('https://www.vinted.it/items/1-abito');
    expect(JSON.parse(get().seller_facts).raw_size).toBe('52R');
    expect(get().size_length).toBe('R');
    await save({ title: name, url: 'https://www.vinted.fr/items/1-costume' });
    expect(env.db.prepare('SELECT count(*) n FROM products').get().n).toBe(1);
  });

  it('limits regional routing to known Vinted suit terms', () => {
    for (const [term, market] of [
      ['mani anzug', 'de'], ['armani croisé', 'fr'], ['armani doppiopetto', 'it'],
      ['traje armani', 'es'], ['double breasted armani', 'co.uk'], ['mani suit', 'com'],
      ['mani giorgio armani', 'it'], ['__proto__', 'com'],
    ]) expect(suitTemplate('vinted', term)).toBe(`https://www.vinted.${market}/catalog/1789-suit-sets?search_text={query}`);
    expect(suitTemplate('vestiaire', 'armani doppiopetto')).toContain('www.vestiairecollective.com');
    expect(suitTemplate('ricardo', 'mani anzug')).toBeUndefined();
  });

  it('does not burn another Vinted slot on an empty search', async () => {
    const governor = { acquire: vi.fn(async () => ({ ok: true, waitMs: 0 })), report: vi.fn() };
    const cloud = { ...env, LOCAL_MODE: false, GOVERNOR: { idFromName: x => x, get: () => governor },
      BROWSER: { quickAction: async () => Response.json({ result: [{ results: [] }] }) } };
    env.db.exec("INSERT INTO scrape_jobs(id, platform_id, job_type, status) VALUES ('empty','vinted','search','pending')");
    await processScrapeQueue({ kind: 'search', platformId: 'vinted', searchQuery: 'armany suit', jobId: 'empty' }, cloud);
    expect(governor.acquire).toHaveBeenCalledTimes(1);
    expect(env.db.prepare("SELECT status, error_message FROM scrape_jobs").get()).toMatchObject({
      status: 'failed', error_message: expect.stringContaining('no readable listing cards'),
    });
  });

  it('rotates Vinted terms within capacity, reserving suit and detail slots', () => {
    const runs = Array.from({ length: 8 }, (_, i) => scheduledSearches('vinted', i * 21600000));
    expect(runs.every(run => run.length <= 12 && run.some(q => q.suit) && run.some(q => !q.suit))).toBe(true);
    const terms = runs.flat().filter(q => q.suit).map(q => q.query);
    expect(terms).toEqual(expect.arrayContaining(PLATFORM_SUIT_QUERIES.vinted));
    expect(terms).toContain('mani suit');
    for (const platform of SCHEDULED_PLATFORMS) {
      const searches = Array.from({ length: tailors.length }, (_, i) => scheduledSearches(platform, i * 21600000));
      expect(searches.every(run => run.length === 12 && run.filter(q => q.suit).length === 6)).toBe(true);
      const queries = searches.flat().filter(q => q.suit).map(q => q.query);
      for (const id of priorityNames) expect(queries.some(q => q.includes(id)), id).toBe(true);
      expect(queries.some(q => q.includes('london house'))).toBe(true);
      for (const name of ['kevin seah', 'chester barrie', 'hickey freeman']) {
        expect(queries.some(q => q.includes(name)), name).toBe(true);
      }
    }
  });
});
