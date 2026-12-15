import type { SearchFilters } from '../types';

export { detectColor, extractMaterials, parsePrice } from './parse';

const MATERIAL_COLUMNS: Record<string, string> = {
  cashmere: 'material_cashmere_pct',
  alpaca: 'material_alpaca_pct',
  camel_hair: 'material_camel_hair_pct',
  vicuna: 'material_vicuna_pct',
  yak: 'material_yak_pct',
  guanaco: 'material_guanaco_pct',
  qiviut: 'material_qiviut_pct',
  llama: 'material_llama_pct',
  mohair: 'material_mohair_pct',
  wool: 'material_wool_pct',
  silk: 'material_silk_pct',
};

const MATERIAL_FIELDS: Record<string, string> = {
  cashmere: 'materialCashmerePct',
  alpaca: 'materialAlpacaPct',
  camel_hair: 'materialCamelHairPct',
  vicuna: 'materialVicunaPct',
  yak: 'materialYakPct',
  guanaco: 'materialGuanacoPct',
  qiviut: 'materialQiviutPct',
  llama: 'materialLlamaPct',
  mohair: 'materialMohairPct',
  wool: 'materialWoolPct',
  silk: 'materialSilkPct',
};

/** Upper bound of rows scored per search; the catalogue is a few thousand rows at most. */
export const SEARCH_ROW_CAP = 5000;

/**
 * Builds the WHERE clause. Ranking and pagination happen in JS afterwards
 * (see rankProducts) so that sorting is correct across pages.
 *
 * Unknown size/length are kept unless `strict` is set: most listings only state
 * them on the detail page, and hiding them would hide almost everything.
 */
export function buildSearchQuery(filters: SearchFilters): { query: string; params: unknown[] } {
  // Vicuña cloth lengths are a separate view: only them, never mixed with coats.
  const fabricView = filters.styles?.includes('vicuna_fabric') ?? false;
  // Garment category: coats by default, suits on request, or either.
  const garment = filters.garment ?? 'coat';
  const conditions: string[] = ['is_active = 1', 'is_sold = 0', fabricView ? 'is_fabric = 1 AND material_vicuna_pct <> 0'
    : garment === 'suit' ? "garment = 'suit'"
    : garment === 'any' ? 'is_fabric = 0'
    : "COALESCE(garment, 'coat') = 'coat' AND (is_coat IS NULL OR is_coat = 1) AND is_fabric = 0"];
  const params: unknown[] = [];

  // Tailoring length suffix (52L / 42L …), when asked for.
  if (filters.sizeLength) {
    conditions.push('size_length = ?');
    params.push(filters.sizeLength.toUpperCase());
  }

  // Menswear by default: women's listings are hidden unless gender=any.
  if (filters.gender !== 'any') conditions.push("(gender IS NULL OR gender <> 'women')");
  // Long coats by default: pea coats, bombers, puffers etc. are hidden unless includeShort.
  // (Suit jackets are not overcoats; the short-cut hide does not apply to them.)
  // Grail exception: original Stadium / P-Wing / Snow Beach pieces measure
  // ~93 cm but must stay visible (mirrors isGrailShortException in parse.ts).
  if (!filters.includeShort) conditions.push("(cut IS NULL OR cut <> 'short' OR COALESCE(garment, 'coat') = 'suit' OR LOWER(COALESCE(title, '')) LIKE '%stadium%' OR LOWER(COALESCE(title, '')) LIKE '%p-wing%' OR LOWER(COALESCE(title, '')) LIKE '%snow beach%')");

  // The same coat on two platforms is shown once.
  conditions.push('duplicate_of IS NULL');

  if (filters.q) {
    const like = `%${filters.q}%`;
    // Word matches (including the text read from listing photos, so a label
    // transcription like "Milano Vice" is findable), plus listings whose
    // meaning matches (Vectorize), capped by D1's bound-parameter limit.
    const semantic = [...(filters.semanticIds?.keys() ?? [])].slice(0, 80);
    const semanticClause = semantic.length ? ` OR id IN (${semantic.map(() => '?').join(',')})` : '';
    conditions.push(`(title LIKE ? OR brand LIKE ? OR description LIKE ? OR label_facts LIKE ?${semanticClause})`);
    params.push(like, like, like, like, ...semantic);
  }

  if (filters.materials?.length) {
    const parts = filters.materials.map(material => MATERIAL_COLUMNS[material] ? `${MATERIAL_COLUMNS[material]} <> 0` : '1=0');
    conditions.push(`(${parts.join(' OR ')})`);
  }

  // Coat styles: closures are alternatives (double OR single), the belt is an
  // extra requirement (double + belted = belted double-breasted coats).
  // Listings of unknown style are hidden once a style is asked for.
  const styles = filters.styles ?? [];
  const closures = (['double', 'single'] as const).filter(c => styles.includes(`${c}_breasted`));
  if (closures.length) conditions.push(`closure IN (${closures.map(c => `'${c}'`).join(', ')})`);
  if (styles.includes('belted')) conditions.push('belted = 1');
  // Vicuña found on a label the seller never mentioned.
  // Fur on the collar or inside (real fur; imitation is left out).
  if (styles.includes('fur')) conditions.push("(fur_collar = 1 OR fur_lining = 1) AND COALESCE(fur_kind, '') <> 'faux'");
  if (styles.includes('hidden_vicuna')) conditions.push('vicuna_hidden = 1');
  // Hidden gems: label photos reveal a premium brand/fibre the ad missed or mislabeled.
  if (styles.includes('hidden_gem')) conditions.push('COALESCE(hidden_gem_score, 0) >= 50');
  // "G. Armani exclusive for MILANO VICE" boutique label read in the photos.
  if (styles.includes('milano_vice')) conditions.push('milano_vice = 1');
  // Ralph Lauren Purple Label, read off the neck label in the photos.
  if (styles.includes('purple_label')) conditions.push("rl_line = 'purple_label'");
  // Printed origin read off the care label: alternatives (Italy OR USA…).
  // "Made in Mexico of USA fabric" stores Mexico, so it never matches USA.
  const originByStyle: Record<string, string> = {
    made_in_italy: 'Italy',
    made_in_usa: 'USA',
    made_in_uk: 'UK',
    made_in_china: 'China',
  };
  const origins = styles.filter(style => style in originByStyle).map(style => originByStyle[style]);
  if (origins.length) conditions.push(`label_origin IN (${origins.map(() => '?').join(',')})`);
  if (origins.length) params.push(...origins);
  // Seller mislabeled the listing: a label correction that contradicts an
  // existing seller value (filling a missing one does not count), or a
  // hidden-vicuña find. Mirrors contradictsSellerValue in utils/format.ts.
  if (styles.includes('mislabeled')) {
    conditions.push(`json_valid(label_corrections) AND EXISTS (
      SELECT 1 FROM json_each(label_corrections) AS lc
      WHERE json_extract(lc.value, '$.field') = 'vicuna_hidden'
        OR (json_extract(lc.value, '$.field') = 'materials'
          AND json_type(lc.value, '$.from') = 'object'
          AND EXISTS (SELECT 1 FROM json_each(lc.value, '$.from') AS fv WHERE CAST(fv.value AS REAL) <> 0))
        OR (json_extract(lc.value, '$.field') IN ('size_eu', 'brand', 'gender')
          AND json_extract(lc.value, '$.from') IS NOT NULL
          AND json_extract(lc.value, '$.from') <> ''))`);
  }

  // Black is excluded by default; pass excludedColors=none to include everything.
  const excluded = filters.excludedColors?.length ? filters.excludedColors : ['black'];
  for (const color of excluded.map(value => value.toLowerCase())) {
    if (color === 'none') continue;
    if (color === 'black') {
      conditions.push('is_black = 0');
    } else {
      conditions.push("LOWER(COALESCE(color_primary, '')) NOT LIKE ?");
      params.push(`%${color}%`);
    }
  }

  if (filters.targetSizeEu && Number.isFinite(Number(filters.targetSizeEu))) {
    const target = Number(filters.targetSizeEu);
    const match = `(size_eu = ? OR (
        size_eu LIKE '%-%'
        AND CAST(substr(size_eu, 1, instr(size_eu, '-') - 1) AS INTEGER) <= ?
        AND CAST(substr(size_eu, instr(size_eu, '-') + 1) AS INTEGER) >= ?))`;
    conditions.push(filters.strict ? match : `(size_eu IS NULL OR ${match})`);
    params.push(String(target), target, target);
  }

  if (filters.minLengthCm) {
    conditions.push(filters.strict ? 'length_cm >= ?' : '(length_cm IS NULL OR length_cm >= ?)');
    params.push(filters.minLengthCm);
  }

  if (filters.maxPriceCents) {
    conditions.push('price_chf_cents <= ?');
    params.push(filters.maxPriceCents);
  }

  if (filters.preferredBrands?.length) {
    conditions.push(`LOWER(brand) IN (${filters.preferredBrands.map(() => '?').join(',')})`);
    params.push(...filters.preferredBrands.map(brand => brand.toLowerCase()));
  }

  if (filters.preferredConditions?.length) {
    conditions.push(`condition IN (${filters.preferredConditions.map(() => '?').join(',')})`);
    params.push(...filters.preferredConditions);
  }

  if (filters.shipsToCountry) {
    conditions.push('EXISTS (SELECT 1 FROM json_each(products.ships_to) WHERE json_each.value = ?)');
    params.push(filters.shipsToCountry);
  }

  if (filters.platforms?.length) {
    conditions.push(`platform_id IN (${filters.platforms.map(() => '?').join(',')})`);
    params.push(...filters.platforms);
  }

  return {
    query: `SELECT * FROM products WHERE ${conditions.join(' AND ')} LIMIT ${SEARCH_ROW_CAP}`,
    params,
  };
}

const UNKNOWN_SCORE = 0.35;

/**
 * Scores a formatted (camelCase) product against the filters, 0–1 each.
 * Unknown facts score UNKNOWN_SCORE so they rank below confirmed matches
 * instead of being hidden.
 */
export function calculateScores(product: Record<string, any>, filters: SearchFilters) {
  let materialScore = 0;
  if (filters.materials?.length) {
    const shares = filters.materials
      .map(material => Number(product[MATERIAL_FIELDS[material]] ?? 0))
      .filter(pct => pct !== 0)
      .map(pct => (pct < 0 ? 50 : pct));
    if (shares.length > 0) {
      const share = Math.min(100, shares.reduce((sum, pct) => sum + pct, 0));
      materialScore = 0.6 + 0.4 * (share / 100);
    }
  }

  let sizeScore = 0;
  const target = Number(filters.targetSizeEu);
  if (filters.targetSizeEu && Number.isFinite(target)) {
    const size = product.sizeEu ? String(product.sizeEu) : null;
    if (!size) {
      sizeScore = UNKNOWN_SCORE;
    } else {
      const range = size.match(/^(\d{2})-(\d{2})$/);
      const lower = range ? Number(range[1]) : Number(size);
      const upper = range ? Number(range[2]) : Number(size);
      const diff = target < lower ? lower - target : target > upper ? target - upper : 0;
      sizeScore = Math.max(0, 1 - diff / 4);
    }
  }

  let lengthScore = 0;
  if (filters.minLengthCm) {
    const length = Number(product.lengthCm);
    // Unknown length: a coat described as long ranks well above one we know nothing about.
    if (!product.lengthCm || !Number.isFinite(length)) lengthScore = product.cut === 'long' ? 0.7 : UNKNOWN_SCORE;
    else if (length >= filters.minLengthCm) lengthScore = 1;
    else lengthScore = Math.max(0, 1 - (filters.minLengthCm - length) / 30);
  }

  const colorScore = product.isBlack ? 0 : product.colorPrimary ? 1 : 0.6;

  let totalScore = materialScore * 0.4 + sizeScore * 0.25 + lengthScore * 0.2 + colorScore * 0.15;
  if (product.isCoat === null || product.isCoat === undefined) totalScore *= 0.85;

  // With a text query, how well the listing matches the query counts too.
  let queryScore: number | undefined;
  if (filters.q) {
    const similarity = filters.semanticIds?.get(String(product.id));
    const words = String(filters.q).toLowerCase().split(/\s+/).filter(Boolean);
    const text = `${product.title ?? ''} ${product.brand ?? ''}`.toLowerCase();
    const wordHit = words.length > 0 && words.every(word => text.includes(word));
    queryScore = Math.max(similarity ?? 0, wordHit ? 0.75 : 0);
    totalScore = totalScore * 0.6 + queryScore * 0.4;
  }

  // Ralph Lauren line tier is a small ranking signal, never a filter: a
  // label-read Purple Label / RRL / Black Label floats above mainline Polo,
  // Lauren and Chaps stay neutral (China-made RRL/Purple hand-knits must not
  // be hidden on origin — the boost keys on line only).
  const RL_LINE_BOOST: Record<string, number> = { purple_label: 0.1, rrl: 0.08, black_label: 0.05, polo: 0.02 };
  const rlBoost = RL_LINE_BOOST[String(product.rlLine ?? '')] ?? 0;
  if (rlBoost) totalScore = Math.min(1, totalScore + rlBoost);

  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    materialScore: round(materialScore),
    sizeScore: round(sizeScore),
    lengthScore: round(lengthScore),
    colorScore: round(colorScore),
    ...(queryScore !== undefined ? { queryScore: round(queryScore) } : {}),
    totalScore: round(totalScore),
  };
}

export function sortProducts(products: Array<Record<string, any>>, sortBy?: string, sortOrder?: 'asc' | 'desc'): void {
  const time = (value: unknown) => (value ? new Date(String(value)).getTime() || 0 : 0);
  const price = (p: Record<string, any>) => p.priceChfCents ?? Number.MAX_SAFE_INTEGER;
  const comparators: Record<string, (a: Record<string, any>, b: Record<string, any>) => number> = {
    price_asc: (a, b) => price(a) - price(b),
    price_desc: (a, b) => (b.priceChfCents ?? -1) - (a.priceChfCents ?? -1),
    newest: (a, b) => time(b.listedAt) - time(a.listedAt),
    oldest: (a, b) => time(a.listedAt) - time(b.listedAt),
    discount: (a, b) => (b.discountPct || 0) - (a.discountPct || 0),
    length_desc: (a, b) => (b.lengthCm || 0) - (a.lengthCm || 0),
    material_score: (a, b) => b.materialScore - a.materialScore || b.totalScore - a.totalScore,
    relevance: (a, b) => b.totalScore - a.totalScore || time(b.lastSeenAt) - time(a.lastSeenAt),
  };
  const compare = comparators[sortBy || 'relevance'] ?? comparators.relevance;
  // sortBy already carries a direction; sortOrder=asc on a "desc" sort flips it.
  const flip = sortOrder === 'asc' && ['price_desc', 'newest', 'discount', 'length_desc', 'material_score', 'relevance'].includes(sortBy || 'relevance');
  products.sort((a, b) => (flip ? -compare(a, b) : compare(a, b)));
}
