import { makerChoices } from '../../tailors';
import type { SearchFilters } from '../types';

export { detectColor, extractMaterials, parsePrice } from './parse';

// Match the diffusion label by name, never by substring ("Armani" ends in "mani").
export function brandFilterValues(brands: string[]): string[] {
  return brands.flatMap(brand => {
    const name = brand.toLowerCase();
    return name === 'mani' ? ['mani', 'mani by giorgio armani', 'mani by armani', 'mani giorgio armani'] : [name];
  });
}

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

// The user selects a register ID, never a pattern. These are mentions only:
// cloth mills, comparisons and private-label attributions still need review.
// Boundaries keep MANI separate from Armani, and Isaia from Isaiah.
const makerText = `lower(replace(replace(replace(replace(
  ' ' || coalesce(brand,'') || ' | ' || title || ' | ' || coalesce(description,'') || ' | ' ||
  coalesce(json_extract(seller_facts, '$.brand'),'') || ' | ' ||
  CASE WHEN label_status='read' AND coalesce(json_extract(label_facts, '$.conflict'),0)=0
    THEN coalesce(label_facts,'') ELSE '' END || ' ',
  '.', ''), ' & ', '&'), '’', ''''), char(10), ' '))`;

function makerPatterns(id: string) {
  const entry = makerChoices.find(m => m.id === id);
  if (!entry) return [];
  const names = [entry.name, ...entry.aliases];
  const patterns = names.flatMap(name => {
    const term = name.toLowerCase().replaceAll('.', '').replaceAll('’', "'").replace(/\s*&\s*/g, '&');
    const plain = term.normalize('NFD').replace(/\p{M}/gu, '');
    return [term, term.replaceAll('&', ' and '), plain, name.toUpperCase().replace(/[A-Z]/g, c => c.toLowerCase())];
  });
  return [...new Set(patterns)].map(term => /[\u3000-\u9fff\uac00-\ud7af]/u.test(term)
    ? `*${term}*` : `*[^a-z0-9]${term}[^a-z0-9]*`);
}

/**
 * Shared predicate for exact counts and paged queries.
 * Unknown size/length are kept unless `strict` is set: most listings only state
 * them on the detail page, and hiding them would hide almost everything.
 */
export function buildSearchQuery(filters: SearchFilters): { query: string; params: unknown[] } {
  // Vicuña cloth lengths are a separate view: only them, never mixed with coats.
  const fabricView = filters.styles?.includes('vicuna_fabric') ?? false;
  // Garment category: coats by default, suits on request, or either.
  const garment = filters.garment ?? 'coat';
  const conditions: string[] = ['is_active = 1', 'is_sold = 0', fabricView ? 'is_fabric = 1 AND material_vicuna_pct <> 0'
    : garment === 'suit' ? "garment = 'suit' AND COALESCE(suit_set, 'unknown') NOT IN ('jacket', 'trousers')"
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
  if (!filters.includeShort && garment !== 'any') conditions.push("(cut IS NULL OR cut <> 'short' OR COALESCE(garment, 'coat') = 'suit' OR LOWER(COALESCE(title, '')) LIKE '%stadium%' OR LOWER(COALESCE(title, '')) LIKE '%p-wing%' OR LOWER(COALESCE(title, '')) LIKE '%snow beach%')");

  // The same coat on two platforms is shown once.
  conditions.push(`(duplicate_of IS NULL OR NOT EXISTS (SELECT 1 FROM products original
    WHERE original.id = products.duplicate_of AND original.is_active = 1 AND original.is_sold = 0))`);

  if (filters.maker) {
    const patterns = makerPatterns(filters.maker);
    conditions.push(patterns.length ? '(' + patterns.map(() => makerText + ' GLOB ?').join(' OR ') + ')' : '0');
    params.push(...patterns);
  }

  if (filters.q) {
    const like = `%${filters.q}%`;
    // Word matches (including the text read from listing photos, so a label
    // transcription like "Milano Vice" is findable), plus listings whose
    // meaning matches (Vectorize), capped by D1's bound-parameter limit.
    const tokens = filters.q.match(/[\p{L}\d]+/gu)?.slice(0, 12);
    const semantic = [...(filters.semanticIds?.keys() ?? [])].slice(0, 80);
    if (filters.localFts && tokens?.length) {
      conditions.push('rowid IN (SELECT rowid FROM listing_fts WHERE listing_fts MATCH ?)');
      params.push(tokens.map(token => `"${token}"*`).join(' AND '));
    } else {
      const semanticClause = semantic.length ? ' OR id IN (SELECT value FROM json_each(?))' : '';
      conditions.push(`(title LIKE ? OR brand LIKE ? OR description LIKE ? OR label_facts LIKE ?${semanticClause})`);
      params.push(like, like, like, like);
      if (semantic.length) params.push(JSON.stringify(semantic));
    }
  }

  if (filters.materials?.length) {
    const parts = Object.keys(MATERIAL_COLUMNS).filter(k => filters.materials!.includes(k))
      .map(k => `${MATERIAL_COLUMNS[k]} <> 0`);
    conditions.push(parts.length ? `(${parts.join(' OR ')})` : '1=0');
  }

  // Coat styles: closures are alternatives (double OR single), the belt is an
  // extra requirement (double + belted = belted double-breasted coats).
  // Listings of unknown style are hidden once a style is asked for.
  const styles = filters.styles ?? [];
  const closures = (['double', 'single'] as const).filter(c => styles.includes(`${c}_breasted`));
  const fronts = closures.length ? [`closure IN (${closures.map(c => `'${c}'`).join(', ')})`] : [];
  if (styles.includes('unknown_closure')) fronts.push('closure IS NULL');
  if (fronts.length) conditions.push('(' + fronts.join(' OR ') + ')');
  if (styles.includes('complete_set')) conditions.push("garment = 'suit' AND suit_set = 'complete'");
  if (styles.includes('measured_52')) conditions.push("garment = 'suit' AND size_eu = '52' AND COALESCE(size_length, 'R') = 'R' AND length_cm >= 79");
  if (styles.includes('armani_90s')) conditions.push("json_extract(armani_date, '$.nineties') = 1");
  if (styles.includes('armani_era')) conditions.push("json_extract(armani_date, '$.candidate') = 1");
  if (styles.includes('inventory')) conditions.push("json_extract(seller_facts, '$.source') IN ('detail','inventory') AND julianday(enriched_at) >= julianday('now','-7 days')");
  if (styles.includes('review')) conditions.push('review_reason IS NOT NULL');
  if (styles.includes('belted')) conditions.push('belted = 1');
  // Working (surgeon's) cuffs read from the text or a visibly open cuff vent.
  if (styles.includes('working_cuffs')) conditions.push('working_cuffs = 1');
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
  const origins = [...new Set(styles)].filter(style => Object.hasOwn(originByStyle, style)).map(style => originByStyle[style]);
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
        OR (json_extract(lc.value, '$.field') IN ('size_eu', 'size_length', 'brand', 'gender')
          AND json_extract(lc.value, '$.from') IS NOT NULL
          AND json_extract(lc.value, '$.from') <> ''))`);
  }

  // Black is excluded by default; pass excludedColors=none to include everything.
  const excluded = filters.excludedColors?.length ? filters.excludedColors : garment === 'coat' ? ['black'] : [];
  const colors = excluded.map(value => value.toLowerCase());
  if (colors.includes('black')) conditions.push('is_black = 0');
  const others = colors.filter(c => c !== 'black' && c !== 'none');
  if (others.length) {
    conditions.push("NOT EXISTS (SELECT 1 FROM json_each(?) WHERE instr(lower(COALESCE(color_primary, '')), value) > 0)");
    params.push(JSON.stringify(others));
  }

  if (filters.targetSizeEu && Number.isFinite(Number(filters.targetSizeEu))) {
    const target = Number(filters.targetSizeEu);
    const match = `(size_eu = ? OR (
        size_eu LIKE '%-%'
        AND CAST(substr(size_eu, 1, instr(size_eu, '-') - 1) AS INTEGER) <= ?
        AND CAST(substr(size_eu, instr(size_eu, '-') + 1) AS INTEGER) >= ?))`;
    conditions.push(filters.sizeLength ? 'size_eu = ?' : filters.strict ? match : `(size_eu IS NULL OR ${match})`);
    params.push(String(target));
    if (!filters.sizeLength) params.push(target, target);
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
    // D1 has a 100-binding limit across the entire query, including sorting.
    conditions.push('LOWER(brand) IN (SELECT value FROM json_each(?))');
    params.push(JSON.stringify(brandFilterValues(filters.preferredBrands)));
  }

  if (filters.preferredConditions?.length) {
    conditions.push('condition IN (SELECT value FROM json_each(?))');
    params.push(JSON.stringify(filters.preferredConditions));
  }

  if (filters.shipsToCountry) {
    conditions.push('EXISTS (SELECT 1 FROM json_each(products.ships_to) WHERE json_each.value = ?)');
    params.push(filters.shipsToCountry);
  }

  if (filters.platforms?.length) {
    conditions.push('platform_id IN (SELECT value FROM json_each(?))');
    params.push(JSON.stringify(filters.platforms));
  }

  return {
    query: `SELECT * FROM products WHERE ${conditions.join(' AND ')}`,
    params,
  };
}

// Sort the full match set in SQLite. Only matching rows reach this expression,
// so known sizes/lengths already passed their respective predicates.
export function searchOrder(filters: SearchFilters): { sql: string; params: string[] } {
  const dir = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const direct: Record<string, string> = {
    price_asc: 'price_chf_cents ASC NULLS LAST',
    price_desc: `price_chf_cents ${dir} NULLS LAST`,
    newest: `listed_at ${dir}`, oldest: 'listed_at ASC',
    length_desc: `length_cm ${dir} NULLS LAST`, discount: `discount_pct ${dir} NULLS LAST`,
    bargain: `(1.0 - 1.0 * price_chf_cents / comparable_cents) ${dir} NULLS LAST`,
  };
  const sort = filters.sortBy ?? 'relevance';
  if (Object.hasOwn(direct, sort)) return { sql: direct[sort] + ', id', params: [] };
  const fibres = filters.materials?.length ? filters.materials : sort === 'material_score' ? Object.keys(MATERIAL_COLUMNS) : [];
  const shares = [...new Set(fibres)].filter(k => Object.hasOwn(MATERIAL_COLUMNS, k))
    .map(k => `CASE WHEN ${MATERIAL_COLUMNS[k]} < 0 THEN 50 ELSE COALESCE(${MATERIAL_COLUMNS[k]},0) END`);
  const totalShare = shares.join(' + ');
  const material = shares.length ? `CASE WHEN ${totalShare} > 0 THEN (0.6 + 0.004 * MIN(100, ${totalShare})) ELSE 0 END` : '0';
  const size = filters.targetSizeEu ? 'CASE WHEN size_eu IS NULL THEN 0.35 ELSE 1 END' : '0';
  const length = filters.minLengthCm ? "CASE WHEN length_cm IS NOT NULL THEN 1 WHEN cut = 'long' THEN 0.7 ELSE 0.35 END" : '0';
  const coat = `(0.4 * ${material} + 0.25 * ${size} + 0.2 * ${length} +
    CASE WHEN is_black THEN 0 WHEN color_primary IS NOT NULL THEN 0.15 ELSE 0.09 END) *
    CASE WHEN is_coat IS NULL THEN 0.85 ELSE 1 END`;
  const suit = `0.30 * ${size} + CASE WHEN suit_set = 'complete' THEN 0.25 ELSE 0 END +
    CASE WHEN size_length = 'L' THEN 0.2 WHEN size_eu = '52' AND COALESCE(size_length,'R') = 'R' AND length_cm >= 79 THEN 0.1 ELSE 0 END +
    CASE WHEN closure = 'double' THEN 0.15 ELSE 0 END +
    CASE WHEN json_extract(armani_date, '$.candidate') THEN 0.10 ELSE 0 END`;
  let score = `CASE WHEN garment = 'suit' THEN ${suit} ELSE ${coat} END`;
  const params: string[] = [];
  if (filters.q) {
    score = `0.6 * (${score}) + 0.4 * MAX(COALESCE((SELECT value FROM json_each(?) WHERE key = products.id), 0),
      CASE WHEN NOT EXISTS (SELECT 1 FROM json_each(?) WHERE instr(lower(title || ' ' || COALESCE(brand,'')), value) = 0) THEN 0.75 ELSE 0 END)`;
    params.push(JSON.stringify(Object.fromEntries(filters.semanticIds ?? [])), JSON.stringify(filters.q.toLowerCase().split(/\s+/).filter(Boolean)));
  }
  score = `ROUND(MIN(1, (${score}) + CASE rl_line WHEN 'purple_label' THEN 0.1 WHEN 'rrl' THEN 0.08
    WHEN 'black_label' THEN 0.05 WHEN 'polo' THEN 0.02 ELSE 0 END + CASE WHEN working_cuffs THEN 0.03 ELSE 0 END), 2)`;
  const first = sort === 'material_score' && shares.length ? `${material} ${dir}, ` : '';
  return { sql: `${first}${score} ${dir}, last_seen_at ${dir}, id`, params };
}

const UNKNOWN_SCORE = 0.35;

/**
 * Scores a formatted (camelCase) product against the filters, 0–1 each.
 * Unknown facts score UNKNOWN_SCORE so they rank below confirmed matches
 * instead of being hidden.
 */
export function calculateScores(product: Record<string, any>, filters: SearchFilters) {
  let materialScore = 0;
  const fibres = filters.materials?.length ? filters.materials : filters.sortBy === 'material_score' ? Object.keys(MATERIAL_FIELDS) : [];
  if (fibres.length) {
    const shares = [...new Set(fibres)]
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
  if (product.garment === 'suit') {
    const alternative = product.sizeEu === '52' && (!product.sizeLength || product.sizeLength === 'R') && product.lengthCm >= 79;
    totalScore = sizeScore * 0.30 + (product.suitSet === 'complete' ? 0.25 : 0)
      + (product.sizeLength === 'L' ? 0.2 : alternative ? 0.1 : 0)
      + (product.closure === 'double' ? 0.15 : 0) + (product.armaniDate?.candidate ? 0.10 : 0);
  } else if (product.isCoat === null || product.isCoat === undefined) totalScore *= 0.85;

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

  // Working cuffs are a small tailoring-quality signal (bespoke-grade make),
  // never a filter: +0.03 when positively read, neutral when unknown/faux.
  if (product.workingCuffs === true || product.workingCuffs === 1) totalScore = Math.min(1, totalScore + 0.03);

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
