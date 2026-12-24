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

type AlertEnv = Pick<Env, 'DB' | 'ALERT_WEBHOOK_URL' | 'ALERT_WEBHOOK_STORE' | 'METRICS'>;

interface AlertInput {
  id: string;
  kind: AlertKind;
  product: string;
  message: string;
  key: string;
}

async function recordAlerts(env: AlertEnv, alerts: AlertInput[], notify: boolean) {
  const now = new Date().toISOString();
  // A single JSON parameter keeps each page below D1's parameter limit.
  // Insert the notification state with the alert; duplicate keys never requeue.
  for (let i = 0; i < alerts.length; i += 100) {
    const inserted = await env.DB.prepare(`
      INSERT INTO alerts(id, user_id, kind, product_id, message, dedupe_key, created_at, notify_after)
      SELECT json_extract(value, '$.id'), ?, json_extract(value, '$.kind'), json_extract(value, '$.product'),
        json_extract(value, '$.message'), json_extract(value, '$.key'), ?, ?
      FROM json_each(?) WHERE true ON CONFLICT(dedupe_key) DO NOTHING
      RETURNING product_id, kind
    `).bind(OWNER_ID, now, notify ? now : null, JSON.stringify(alerts.slice(i, i + 100)))
      .all<{ product_id: string; kind: AlertKind }>();
    for (const row of inserted.results) {
      track(env, 'alert', row.product_id.split(':')[0], { productId: row.product_id, note: row.kind });
    }
  }
}

// Drain at most five per job or maintenance pass. The lease prevents two
// concurrent workers sending the same alert and expires after an interruption.
async function deliverPendingAlerts(env: AlertEnv, prefs: Preferences) {
  const now = new Date().toISOString();
  const retryAt = new Date(Date.now() + 5 * 60_000).toISOString();
  const claimed = await env.DB.prepare(`
    UPDATE alerts SET notify_attempts = notify_attempts + 1,
      notify_after = CASE WHEN notify_attempts < 2 THEN ? ELSE NULL END
    WHERE id IN (SELECT id FROM alerts WHERE user_id = ? AND notify_after <= ? AND notified_at IS NULL
      ORDER BY notify_after, id LIMIT 5)
    RETURNING id
  `).bind(retryAt, OWNER_ID, now).all<{ id: string }>();
  if (!claimed.results.length) return;
  const webhookUrl = await readSecret(env.ALERT_WEBHOOK_STORE, env.ALERT_WEBHOOK_URL);
  if (!webhookUrl) return;
  const rows = await env.DB.prepare(`
    SELECT p.*, a.id AS alert_id, a.kind, a.message, a.dedupe_key, s.product_id AS saved
    FROM alerts a LEFT JOIN products p ON p.id = a.product_id
    LEFT JOIN saved_products s ON s.product_id = p.id AND s.user_id = a.user_id
    WHERE a.id IN (SELECT value FROM json_each(?))
  `).bind(JSON.stringify(claimed.results.map(r => r.id))).all<ProductRow & {
    alert_id: string; kind: AlertKind; message: string; dedupe_key: string;
  }>();
  const titles = { new_match: 'New match', price_drop: 'Price drop', sold: 'Saved item sold' };
  const completed = [];
  for (const row of rows.results) {
    // A queued match can go stale while earlier notifications are delivered.
    const current = row.kind === 'new_match' ? matchesPreferences(row, prefs)
      : row.saved && (row.kind === 'sold' ? row.is_sold
        : row.is_active && !row.is_sold && row.dedupe_key === `price_drop:${row.id}:${row.price_chf_cents}`);
    if (current) {
      try {
        const message = row.kind === 'new_match' ? matchMessage(row, prefs) : row.message;
        const response = await fetch(webhookUrl, {
          method: 'POST',
          headers: { Title: titles[row.kind], Click: row.url, Tags: 'coat', 'Content-Type': 'text/plain; charset=utf-8' },
          body: `${message}\n${row.url}`,
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          console.warn(`Alert webhook HTTP ${response.status}`);
          continue;
        }
      } catch {
        console.warn('Alert webhook failed');
        continue;
      }
    }
    completed.push(env.DB.prepare('UPDATE alerts SET notified_at = ?, notify_after = NULL WHERE id = ?')
      .bind(current ? now : null, row.alert_id));
  }
  if (completed.length) await env.DB.batch(completed);
}

/** Called after a product's detail page has been read. */
export async function evaluateProductAlerts(
  env: AlertEnv,
  productId: string,
  previousPriceChfCents: number | null,
  wasSold: boolean,
  prefs?: Preferences,
): Promise<void> {
  await evaluateBatchAlerts(env, [{ id: productId, previousPriceChfCents, wasSold }], prefs);
}

/** Fetch current evidence once per page. Maintenance also drains pending
 * deliveries when it has no newly reclassified listings. */
export async function evaluateBatchAlerts(
  env: AlertEnv,
  changes: { id: string; previousPriceChfCents: number | null; wasSold: boolean }[],
  prefs?: Preferences,
  deliverNotifications = true,
) {
  const configured = Boolean(env.ALERT_WEBHOOK_STORE || env.ALERT_WEBHOOK_URL);
  if (!changes.length && (!configured || !deliverNotifications)) return;
  const preferences = prefs ?? await getPreferences(env);
  const notify = configured && preferences.notificationsEnabled;
  if (changes.length) {
    const byId = new Map(changes.map(c => [c.id, c]));
    const rows = await env.DB.prepare(`SELECT p.*, s.product_id AS saved
      FROM products p LEFT JOIN saved_products s ON s.product_id=p.id AND s.user_id=?
      WHERE p.id IN (SELECT value FROM json_each(?))`)
      .bind(OWNER_ID, JSON.stringify([...byId.keys()])).all<ProductRow>();
    const alerts: AlertInput[] = [];
    for (const row of rows.results) {
      const { previousPriceChfCents, wasSold } = byId.get(row.id)!;
      const add = (kind: AlertKind, message: string, key = `${kind}:${row.id}`) =>
        alerts.push({ id: crypto.randomUUID(), product: row.id, kind, message, key });
      if (matchesPreferences(row, preferences)) add('new_match', matchMessage(row, preferences));
      if (!row.saved) continue;
      if (row.is_active && !row.is_sold && previousPriceChfCents !== null &&
        row.price_chf_cents !== null && row.price_chf_cents < previousPriceChfCents * 0.98) {
        add('price_drop', `${row.title}: ${formatPrice(previousPriceChfCents, 'CHF')} → ${formatPrice(row.price_chf_cents, 'CHF')}`,
          `price_drop:${row.id}:${row.price_chf_cents}`);
      }
      if (row.is_sold && !wasSold) add('sold', `${row.title} is no longer available`);
    }
    await recordAlerts(env, alerts, notify);
  }
  if (notify && deliverNotifications) await deliverPendingAlerts(env, preferences);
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
  env: AlertEnv,
  productId: string,
): Promise<void> {
  const row = await env.DB.prepare('SELECT price_chf_cents, is_sold FROM products WHERE id = ?')
    .bind(productId)
    .first<{ price_chf_cents: number | null; is_sold: number }>();
  if (!row) return;
  await evaluateProductAlerts(env, productId, row.price_chf_cents, Boolean(row.is_sold));
}
