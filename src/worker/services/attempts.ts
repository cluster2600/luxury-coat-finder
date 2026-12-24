import type { Env } from '../types';

export const MAX_ATTEMPTS = 3;
export const savedCutoff = () => new Date(Date.now() - 24 * 3600_000).toISOString();

// One atomic reservation before external work, including redeliveries. A crash
// uses one attempt. Replacing the gallery starts a fresh budget.
export async function reserveAttempt(env: Pick<Env, 'DB'>, id: string, version: number, kind: 'style' | 'saved') {
  const due = savedCutoff();
  const result = await env.DB.prepare(`
    INSERT INTO discovery_attempts(product_id, kind, gallery_version, attempts, attempted_at)
    SELECT id, ?, gallery_version, 1, ? FROM products WHERE id = ? AND gallery_version = ?
      AND is_sold = 0 AND CASE WHEN ? = 'saved' THEN enriched_at IS NULL OR enriched_at <= ?
        ELSE is_active = 1 AND style_checked_at IS NULL END
    ON CONFLICT(product_id, kind) DO UPDATE SET
      gallery_version = excluded.gallery_version, attempted_at = excluded.attempted_at,
      attempts = CASE WHEN gallery_version = excluded.gallery_version THEN attempts + 1 ELSE 1 END
    WHERE gallery_version <> excluded.gallery_version
       OR (attempts < ? AND (kind = 'style' OR attempted_at <= ?))
  `).bind(kind, new Date().toISOString(), id, version, kind, due, MAX_ATTEMPTS, due).run();
  return Boolean(result.meta.changes);
}
