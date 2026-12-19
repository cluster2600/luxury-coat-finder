import type { Env, Preferences, UserPreferencesRow } from '../types';

/** This is a single-owner tool: all private data belongs to user_id 'me'. */
export const OWNER_ID = 'me';

export const DEFAULT_PREFERENCES: Preferences = {
  targetMaterials: ['cashmere', 'alpaca', 'camel_hair', 'vicuna', 'yak', 'guanaco', 'qiviut', 'llama', 'mohair'],
  excludedColors: ['black'],
  targetSizeEu: '52',
  minLengthCm: 120,
  maxPriceCents: null,
  preferredBrands: [],
  preferredConditions: [],
  suitAlert: 'long',
  suitDouble: false,
  notificationsEnabled: true,
};

function parseList(value: string | null | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : fallback;
  } catch {
    return fallback;
  }
}

export async function getPreferences(env: Pick<Env, 'DB'>): Promise<Preferences> {
  const row = await env.DB.prepare('SELECT * FROM user_preferences WHERE user_id = ?')
    .bind(OWNER_ID)
    .first<UserPreferencesRow>();
  if (!row) return { ...DEFAULT_PREFERENCES };
  return {
    targetMaterials: parseList(row.target_materials, DEFAULT_PREFERENCES.targetMaterials),
    excludedColors: parseList(row.excluded_colors, DEFAULT_PREFERENCES.excludedColors),
    targetSizeEu: row.target_size_eu || DEFAULT_PREFERENCES.targetSizeEu,
    minLengthCm: row.min_length_cm ?? DEFAULT_PREFERENCES.minLengthCm,
    maxPriceCents: row.max_price_cents ?? null,
    preferredBrands: parseList(row.preferred_brands, []),
    preferredConditions: parseList(row.preferred_conditions, []),
    suitAlert: row.suit_alert ?? 'long',
    suitDouble: Boolean(row.suit_double),
    notificationsEnabled: row.notifications_enabled !== 0,
  };
}

export async function savePreferences(env: Pick<Env, 'DB'>, prefs: Preferences): Promise<void> {
  const now = new Date().toISOString();
  await env.DB.prepare(`
    INSERT INTO user_preferences (id, user_id, target_materials, excluded_colors, target_size_eu, min_length_cm,
      max_price_cents, preferred_brands, preferred_conditions, notifications_enabled, suit_alert, suit_double, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      target_materials = excluded.target_materials,
      excluded_colors = excluded.excluded_colors,
      target_size_eu = excluded.target_size_eu,
      min_length_cm = excluded.min_length_cm,
      max_price_cents = excluded.max_price_cents,
      preferred_brands = excluded.preferred_brands,
      preferred_conditions = excluded.preferred_conditions,
      notifications_enabled = excluded.notifications_enabled,
      suit_alert = excluded.suit_alert,
      suit_double = excluded.suit_double,
      updated_at = excluded.updated_at
  `).bind(
    crypto.randomUUID(),
    OWNER_ID,
    JSON.stringify(prefs.targetMaterials),
    JSON.stringify(prefs.excludedColors),
    prefs.targetSizeEu,
    prefs.minLengthCm,
    prefs.maxPriceCents,
    JSON.stringify(prefs.preferredBrands),
    JSON.stringify(prefs.preferredConditions),
    prefs.notificationsEnabled ? 1 : 0,
    prefs.suitAlert ?? 'long',
    prefs.suitDouble ? 1 : 0,
    now,
    now,
  ).run();
}
