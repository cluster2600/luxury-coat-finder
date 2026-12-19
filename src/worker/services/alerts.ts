import { suitSet, sizeIncludes } from '../utils/parse';
import type { Env, Preferences } from '../types';
import { formatPrice, listingChecked } from '../utils/format';
import { readSecret } from '../utils/auth';
import { brandFilterValues } from '../utils/search';
import { track } from '../utils/metrics';
import { getPreferences, OWNER_ID } from './preferences';

export type AlertKind = 'new_match' | 'price_drop' | 'sold';

const MATERIAL_COLUMNS: Record<string, string> = {
  cashmere: 'material_cashmere_pct',
  alpaca: 'material_alpaca_pct',
  camel_hair: 'material_camel_hair_pct',
  yak: 'material_yak_pct',
  guanaco: 'material_guanaco_pct',
  qiviut: 'material_qiviut_pct',
  llama: 'material_llama_pct',
  mohair: 'material_mohair_pct',
  vicuna: 'material_vicuna_pct',
  wool: 'material_wool_pct',
  silk: 'material_silk_pct',
};

interface ProductRow {
  id: string;
  title: string;
  url: string;
  brand: string | null;
  is_coat: number | null;
  is_black: number;
  is_active: number;
  is_sold: number;
  size_eu: string | null;
  length_cm: number | null;
  price_chf_cents: number | null;
  color_primary: string | null;
  gender: string | null;
  cut: string | null;
  [column: string]: unknown;
}

/** Suits and coats have independent fit rules but share price, brand and condition filters. */
export function matchesPreferences(row: ProductRow, prefs: Preferences): boolean {
  if (!row.is_active || row.is_sold || row.duplicate_of || row.gender === 'women' || row.review_reason === 'Conflicting label readings') return false;
  if (row.garment === 'suit') {
    const mode = prefs.suitAlert ?? 'long';
    const set = row.suit_set ?? suitSet(row.title);
    if (mode === 'off' || set !== 'complete' || row.size_eu !== prefs.targetSizeEu) return false;
    if (prefs.suitDouble && row.closure !== 'double') return false;
    const alternative = mode === 'measured' && row.size_eu === '52' && (!row.size_length || row.size_length === 'R')
      && Number(row.length_cm) >= 79;
    if (mode !== 'any' && row.size_length !== 'L' && !alternative) return false;
  } else {
    if (row.is_coat !== 1 || row.cut === 'short') return false;
    if (row.is_black && prefs.excludedColors.includes('black')) return false;
    const colour = (row.color_primary || '').toLowerCase();
    if (colour && prefs.excludedColors.some(excluded => excluded !== 'black' && colour.includes(excluded.toLowerCase()))) return false;
    if (prefs.targetMaterials.length && !prefs.targetMaterials.some(material => Number(row[MATERIAL_COLUMNS[material]] ?? 0) !== 0)
      && Number(row.milano_vice ?? 0) !== 1) return false;
    if (!sizeIncludes(row.size_eu, Number(prefs.targetSizeEu))) return false;
    if (row.length_cm !== null && row.length_cm < prefs.minLengthCm) return false;
  }
  if (prefs.preferredConditions.length && !prefs.preferredConditions.includes(String(row.condition))) return false;
  if (prefs.maxPriceCents && (row.price_chf_cents === null || row.price_chf_cents > prefs.maxPriceCents)) return false;
  if (prefs.preferredBrands.length && !brandFilterValues(prefs.preferredBrands).includes((row.brand || '').toLowerCase())) return false;
  return true;
}

function matchMessage(row: ProductRow, preferences: Preferences) {
  const facts = [
    row.garment === 'suit' ? 'Set stated by seller' : null,
    !listingChecked(row.seller_facts, row.enriched_at)
      ? 'Stock unverified' : null,
    row.size_eu ? `EU ${row.size_eu}${row.size_length ?? ''}${row.garment === 'suit' && row.size_length !== 'L' && preferences.suitAlert === 'measured' ? ' (measured alternative)' : ''}` : null,
    row.length_cm ? `${row.length_cm} cm` : 'length not stated',
    row.price_chf_cents !== null ? formatPrice(row.price_chf_cents, 'CHF') : null,
  ].filter(Boolean).join(' · ');
  return `${row.title} — ${facts}`;
}

// Read against current evidence. A changed size or a jacket-only correction
// must not leave a false match in the inbox, or erase the deduplication key.
export async function recentAlerts(env: Pick<Env, 'DB'>, limit: number) {
  const [rows, prefs] = await Promise.all([
    env.DB.prepare(`
      SELECT a.id AS alert_id, a.kind, a.product_id AS alert_product_id, a.message, a.created_at AS alert_created_at, a.read_at, p.*
      FROM alerts a LEFT JOIN products p ON p.id = a.product_id
      WHERE a.user_id = ?
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ?
    `).bind(OWNER_ID, limit).all<ProductRow & {
      alert_id: string; kind: AlertKind; alert_product_id: string;
      message: string; alert_created_at: string; read_at: string | null;
    }>(),
    getPreferences(env),
  ]);
  return rows.results.map(row => {
    const currentMatch = row.kind === 'new_match' ? matchesPreferences(row, prefs) : null;
    let message = currentMatch ? matchMessage(row, prefs) : row.message;
    if (currentMatch === false) {
      if (!row.is_active || row.is_sold) message = 'This listing is no longer active.';
      else if (row.review_reason === 'Conflicting label readings') message = 'Conflicting label readings. Check the photos.';
      else if (row.garment === 'suit' && row.suit_set !== 'complete') message = 'The listing no longer qualifies as a complete suit.';
      else message = 'This listing no longer matches your preferences.';
    }
    return { id: row.alert_id, kind: row.kind, productId: row.alert_product_id, message, currentMatch,
      createdAt: row.alert_created_at, readAt: row.read_at, product: row.id ? row : null };
  });
}

/**
 * Records an alert once per dedupe key and pushes it to the webhook if one is
 * configured. Returns true when a new alert was created.
 */
export async function createAlert(
  env: Pick<Env, 'DB' | 'ALERT_WEBHOOK_URL' | 'ALERT_WEBHOOK_STORE' | 'METRICS'>,
  kind: AlertKind,
  row: Pick<ProductRow, 'id' | 'title' | 'url'>,
  message: string,
  dedupeKey: string,
  notify: boolean,
): Promise<boolean> {
  const id = crypto.randomUUID();
  const result = await env.DB.prepare(`
    INSERT OR IGNORE INTO alerts (id, user_id, kind, product_id, message, dedupe_key, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(id, OWNER_ID, kind, row.id, message, dedupeKey, new Date().toISOString()).run();
  if (!result.meta.changes) return false;
  track(env, 'alert', row.id.split(':')[0], { productId: row.id, note: kind });

  const webhookUrl = notify ? await readSecret(env.ALERT_WEBHOOK_STORE, env.ALERT_WEBHOOK_URL) : undefined;
  if (webhookUrl) {
    try {
      const titles: Record<AlertKind, string> = {
        new_match: 'New match',
        price_drop: 'Price drop',
        sold: 'Saved item sold',
      };
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { Title: titles[kind], Click: row.url, Tags: 'coat', 'Content-Type': 'text/plain; charset=utf-8' },
        body: `${message}\n${row.url}`,
      });
      if (response.ok) {
        await env.DB.prepare('UPDATE alerts SET notified_at = ? WHERE id = ?').bind(new Date().toISOString(), id).run();
      } else {
        console.warn(`Alert webhook HTTP ${response.status}`);
      }
    } catch (error) {
      console.warn('Alert webhook failed:', error);
    }
  }
  return true;
}

/** Called after a product's detail page has been read. */
export async function evaluateProductAlerts(
  env: Pick<Env, 'DB' | 'ALERT_WEBHOOK_URL' | 'ALERT_WEBHOOK_STORE' | 'METRICS'>,
  productId: string,
  previousPriceChfCents: number | null,
  wasSold: boolean,
  prefs?: Preferences,
): Promise<void> {
  await evaluateBatchAlerts(env, [{ id: productId, previousPriceChfCents, wasSold }], prefs);
}

/** Fetch post-write evidence and save status once per page, not once per card. */
export async function evaluateBatchAlerts(
  env: Pick<Env, 'DB' | 'ALERT_WEBHOOK_URL' | 'ALERT_WEBHOOK_STORE' | 'METRICS'>,
  changes: { id: string; previousPriceChfCents: number | null; wasSold: boolean }[],
  prefs?: Preferences,
) {
  if (!changes.length) return;
  const preferences = prefs ?? await getPreferences(env);
  const byId = new Map(changes.map(c => [c.id, c]));
  const rows = await env.DB.prepare(`SELECT p.*, s.product_id AS saved
    FROM products p LEFT JOIN saved_products s ON s.product_id=p.id AND s.user_id=?
    WHERE p.id IN (SELECT value FROM json_each(?))`)
    .bind(OWNER_ID, JSON.stringify([...byId.keys()])).all<ProductRow>();
  for (const row of rows.results) {
    const { previousPriceChfCents, wasSold } = byId.get(row.id)!;
    await evaluateRow(env, row, previousPriceChfCents, wasSold, preferences);
  }
}

async function evaluateRow(
  env: Pick<Env, 'DB' | 'ALERT_WEBHOOK_URL' | 'ALERT_WEBHOOK_STORE' | 'METRICS'>,
  row: ProductRow, previousPriceChfCents: number | null, wasSold: boolean, preferences: Preferences,
) {
  const notify = preferences.notificationsEnabled;
  const saved = row.saved;

  if (matchesPreferences(row, preferences)) {
    await createAlert(env, 'new_match', row, matchMessage(row, preferences), `new_match:${row.id}`, notify);
  }

  if (saved && row.is_active && !row.is_sold && previousPriceChfCents !== null && row.price_chf_cents !== null && row.price_chf_cents < previousPriceChfCents * 0.98) {
    await createAlert(
      env,
      'price_drop',
      row,
      `${row.title}: ${formatPrice(previousPriceChfCents, 'CHF')} → ${formatPrice(row.price_chf_cents, 'CHF')}`,
      `price_drop:${row.id}:${row.price_chf_cents}`,
      notify,
    );
  }

  if (saved && row.is_sold && !wasSold) {
    await createAlert(env, 'sold', row, `${row.title} is no longer available`, `sold:${row.id}`, notify);
  }
}

/**
 * Re-evaluate after a label check corrected facts (size, fibres, or a
 * Milano Vice boutique label). Detail enrichment evaluates alerts before the
 * queued label check runs, so a coat that only matches on label facts (e.g.
 * the milano_vice flag) would never alert without this. Price/sold are
 * neutralised (previous = current) so the label check itself cannot fire
 * spurious price-drop or sold alerts; dedupe keys make repeats harmless.
 */
export async function evaluateAfterLabelCheck(
  env: Pick<Env, 'DB' | 'ALERT_WEBHOOK_URL' | 'ALERT_WEBHOOK_STORE' | 'METRICS'>,
  productId: string,
): Promise<void> {
  const row = await env.DB.prepare('SELECT price_chf_cents, is_sold FROM products WHERE id = ?')
    .bind(productId)
    .first<{ price_chf_cents: number | null; is_sold: number }>();
  if (!row) return;
  await evaluateProductAlerts(env, productId, row.price_chf_cents, Boolean(row.is_sold));
}
