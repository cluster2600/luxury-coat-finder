import type { Env } from '../types';
import { withoutLineComparisons } from '../utils/armani';
import { isGenericBrand } from '../utils/gem';
import { photoIdentity } from './photos';

/** Median asking price of *other* comparable listings, never a sold valuation. */
export async function refreshMarket(env: Pick<Env, 'DB' | 'LOCAL_MODE'>) {
  const { results } = await env.DB.prepare(`
    SELECT id, lower(trim(brand)) AS brand, garment, suit_set, price_chf_cents AS price,
      comparable_cents AS median, comparable_count AS peers, condition, gender, rl_line,
      is_coat, duplicate_of, is_fabric, thumbnail_url AS cover, review_reason,
      CASE WHEN lower(brand) LIKE '%armani%' THEN lower(
        COALESCE(json_extract(label_facts, '$.line_text'), '') || ' ' ||
        COALESCE(json_extract(label_facts, '$.brand_text'), '') || ' ' || title || ' ' ||
        -- Include a line in the opening brand name, not later comparisons
        -- with the maker's other collections.
        CASE WHEN trim(description) LIKE 'giorgio armani %' OR trim(description) LIKE 'armani %'
               OR trim(description) LIKE 'emporio armani %'
             THEN substr(trim(description), 1, 32) ELSE '' END
      ) END AS armani
    FROM products WHERE is_active = 1 AND is_sold = 0
      AND (comparable_cents IS NOT NULL OR (price_chf_cents > 0 AND brand IS NOT NULL))
    ORDER BY price_chf_cents, id
  `).all<{ id: string; brand: string; garment: string; suit_set: string; price: number; median: number | null;
    peers: number | null; condition: string; gender: string; rl_line: string; is_coat: number; duplicate_of: string; is_fabric: number;
    cover: string | null; review_reason: string | null; armani: string | null }>();
  // A shared cover might be a stock photo. Exclude it from valuation rather
  // than merging two products or counting the same jacket as its own peer.
  const covers = new Map<string, number>();
  for (const row of results) {
    if (row.cover) {
      row.cover = photoIdentity(row.cover);
      if (!row.duplicate_of) covers.set(row.cover, (covers.get(row.cover) ?? 0) + 1);
    }
  }
  const groups = new Map<string, typeof results>();
  for (const row of results) {
    const eligible = row.cover && covers.get(row.cover) === 1 && row.gender && row.condition?.trim()
      && !row.duplicate_of && row.price > 0 && !row.is_fabric && !isGenericBrand(row.brand)
      && row.review_reason !== 'Conflicting label readings'
      && (row.garment === 'suit' ? row.suit_set === 'complete' : row.is_coat === 1);
    const line = row.rl_line ?? withoutLineComparisons(row.armani ?? '').replace(/\ble\s*collezioni\b/g, 'le collezioni')
      .match(/\b(?:le collezioni|collezioni|mani|emporio|exchange|jeans|priv[eé])\b/)?.[0];
    const key = eligible ? JSON.stringify([row.brand, line, row.garment, row.condition?.trim().toLowerCase(), row.gender]) : row.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const changes = [];
  for (const rows of groups.values()) {
    const n = rows.length - 1;
    for (const [i, row] of rows.entries()) {
      const other = (j: number) => rows[j < i ? j : j + 1].price;
      const median = n >= 3 ? Math.round((other(Math.floor((n - 1) / 2)) + other(Math.floor(n / 2))) / 2) : null;
      if (row.median !== median || row.peers !== (median ? n : null)) {
        changes.push({ id: row.id, median, count: median ? n : null });
      }
    }
  }
  // Medians require complete peer groups. Limit only the changed rows we
  // write and rotate by a stable key, even when the cheapest prices churn.
  const limit = 150;
  let pending = changes;
  if (!env.LOCAL_MODE && changes.length > limit) {
    const last = await env.DB.prepare('SELECT last_product FROM market_progress WHERE id = 1')
      .first<string>('last_product') ?? '';
    changes.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const start = Math.max(0, changes.findIndex(row => row.id > last));
    pending = changes.slice(start, start + limit);
    if (pending.length < limit) pending.push(...changes.slice(0, limit - pending.length));
  }
  const writes = pending.map(({ id, median, count }) =>
    env.DB.prepare('UPDATE products SET comparable_cents = ?, comparable_count = ? WHERE id = ?')
      .bind(median, count, id));
  if (pending.length < changes.length) {
    writes.push(env.DB.prepare(`INSERT INTO market_progress(id, last_product) VALUES (1, ?)
      ON CONFLICT(id) DO UPDATE SET last_product = excluded.last_product`).bind(pending[pending.length - 1].id));
  }
  for (let i = 0; i < writes.length; i += 75) await env.DB.batch(writes.slice(i, i + 75));
  return pending.length;
}
