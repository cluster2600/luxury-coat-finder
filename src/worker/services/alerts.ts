import type { Env, Preferences } from '../types';
import { formatPrice } from '../utils/format';
import { sizeIncludes } from '../utils/parse';
import { readSecret } from '../utils/auth';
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

/**
 * A listing is worth an alert when every confirmed fact fits and the facts that
 * matter most are confirmed: it is a coat, in a target fibre, in the target size.
 * Length may still be unknown (most listings never state it); the alert says so.
 */
export function matchesPreferences(row: ProductRow, prefs: Preferences): boolean {
  if (row.is_coat !== 1 || !row.is_active || row.is_sold) return false;
  if (row.gender === 'women' || row.cut === 'short') return false;
  if (row.is_black && prefs.excludedColors.includes('black')) return false;
  const colour = (row.color_primary || '').toLowerCase();
  if (colour && prefs.excludedColors.some(excluded => excluded !== 'black' && colour.includes(excluded.toLowerCase()))) return false;
  // A Milano Vice boutique label is a match on its own, whatever the fibre.
  if (!prefs.targetMaterials.some(material => Number(row[MATERIAL_COLUMNS[material]] ?? 0) !== 0)
    && Number(row.milano_vice ?? 0) !== 1) return false;
  if (!sizeIncludes(row.size_eu, Number(prefs.targetSizeEu))) return false;
  if (row.length_cm !== null && row.length_cm < prefs.minLengthCm) return false;
  if (prefs.maxPriceCents && (row.price_chf_cents === null || row.price_chf_cents > prefs.maxPriceCents)) return false;
  if (prefs.preferredBrands.length && !prefs.preferredBrands.some(brand => brand.toLowerCase() === (row.brand || '').toLowerCase())) return false;
  return true;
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
        new_match: 'New coat match',
        price_drop: 'Price drop',
        sold: 'Saved coat sold',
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
  const row = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(productId).first<ProductRow>();
  if (!row) return;
  const preferences = prefs ?? await getPreferences(env);
  const notify = preferences.notificationsEnabled;
  const saved = await env.DB.prepare('SELECT 1 FROM saved_products WHERE user_id = ? AND product_id = ?')
    .bind(OWNER_ID, productId)
    .first();

  if (matchesPreferences(row, preferences)) {
    const facts = [
      row.size_eu ? `EU ${row.size_eu}` : null,
      row.length_cm ? `${row.length_cm} cm` : 'length not stated',
      row.price_chf_cents !== null ? formatPrice(row.price_chf_cents, 'CHF') : null,
    ].filter(Boolean).join(' · ');
    await createAlert(env, 'new_match', row, `${row.title} — ${facts}`, `new_match:${row.id}`, notify);
  }

  if (saved && previousPriceChfCents !== null && row.price_chf_cents !== null && row.price_chf_cents < previousPriceChfCents * 0.98) {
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
