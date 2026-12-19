import type { ProductData } from '../types';
import { parseStoredPhotos, photoPath, storedPhotoIndex } from '../services/photos';

/**
 * D1 returns column names in snake_case (e.g. price_current_cents) while the
 * rest of the codebase works with camelCase. Normalise a raw row before it is
 * scored or serialised.
 */
function normaliseRow(product: ProductData | Record<string, unknown>): Record<string, any> {
  const p = product as unknown as Record<string, any>;
  const read = (camel: string, snake: string, fallback: unknown = undefined) => {
    if (p[camel] !== undefined) return p[camel];
    if (p[snake] !== undefined) return p[snake];
    return fallback;
  };

  return {
    id: p.id,
    platformId: read('platformId', 'platform_id'),
    externalId: read('externalId', 'external_id'),
    url: p.url,
    title: p.title,
    brand: p.brand ?? null,
    model: p.model ?? null,
    description: p.description ?? null,

    materialCashmerePct: read('materialCashmerePct', 'material_cashmere_pct', 0) ?? 0,
    materialAlpacaPct: read('materialAlpacaPct', 'material_alpaca_pct', 0) ?? 0,
    materialCamelHairPct: read('materialCamelHairPct', 'material_camel_hair_pct', 0) ?? 0,
    materialVicunaPct: read('materialVicunaPct', 'material_vicuna_pct', 0) ?? 0,
    materialYakPct: read('materialYakPct', 'material_yak_pct', 0) ?? 0,
    materialGuanacoPct: read('materialGuanacoPct', 'material_guanaco_pct', 0) ?? 0,
    materialQiviutPct: read('materialQiviutPct', 'material_qiviut_pct', 0) ?? 0,
    materialLlamaPct: read('materialLlamaPct', 'material_llama_pct', 0) ?? 0,
    materialMohairPct: read('materialMohairPct', 'material_mohair_pct', 0) ?? 0,
    materialWoolPct: read('materialWoolPct', 'material_wool_pct', 0) ?? 0,
    materialSilkPct: read('materialSilkPct', 'material_silk_pct', 0) ?? 0,
    materialOther: read('materialOther', 'material_other', null),

    colorPrimary: read('colorPrimary', 'color_primary', null),
    colorSecondary: read('colorSecondary', 'color_secondary', null),
    colorHex: read('colorHex', 'color_hex', null),
    isBlack: read('isBlack', 'is_black', 0) ?? 0,

    garment: read('garment', 'garment', 'coat') ?? 'coat',
    seller: read('seller', 'seller_facts'),
    suitSet: read('suitSet', 'suit_set'),
    armaniDate: read('armaniDate', 'armani_date'),
    visualFacts: read('visualFacts', 'visual_facts'),
    reviewReason: read('reviewReason', 'review_reason'),
    labelStatus: read('labelStatus', 'label_status'),
    galleryVersion: read('galleryVersion', 'gallery_version', 0),
    comparableCents: read('comparableCents', 'comparable_cents'),
    comparableCount: read('comparableCount', 'comparable_count'),
    sizeLength: read('sizeLength', 'size_length', null),
    hiddenGemScore: read('hiddenGemScore', 'hidden_gem_score', null),
    hiddenGemReasons: read('hiddenGemReasons', 'hidden_gem_reasons', null),

    sizeEu: read('sizeEu', 'size_eu', null),
    sizeUs: read('sizeUs', 'size_us', null),
    sizeUk: read('sizeUk', 'size_uk', null),
    sizeIt: read('sizeIt', 'size_it', null),
    sizeFr: read('sizeFr', 'size_fr', null),
    sizeJp: read('sizeJp', 'size_jp', null),
    sizeMeasuredChestCm: read('sizeMeasuredChestCm', 'size_measured_chest_cm', null),
    sizeMeasuredWaistCm: read('sizeMeasuredWaistCm', 'size_measured_waist_cm', null),
    sizeMeasuredLengthCm: read('sizeMeasuredLengthCm', 'size_measured_length_cm', null),
    sizeMeasuredSleeveCm: read('sizeMeasuredSleeveCm', 'size_measured_sleeve_cm', null),
    sizeFit: read('sizeFit', 'size_fit', null),

    lengthCm: read('lengthCm', 'length_cm', null),
    chestCm: read('chestCm', 'chest_cm', null),
    shoulderCm: read('shoulderCm', 'shoulder_cm', null),
    sleeveCm: read('sleeveCm', 'sleeve_cm', null),

    priceOriginalCents: read('priceOriginalCents', 'price_original_cents', null),
    priceCurrentCents: read('priceCurrentCents', 'price_current_cents', null),
    priceCurrency: read('priceCurrency', 'price_currency', 'EUR'),
    priceChfCents: read('priceChfCents', 'price_chf_cents', null),
    discountPct: read('discountPct', 'discount_pct', 0) ?? 0,
    isCoat: read('isCoat', 'is_coat', null),
    gender: read('gender', 'gender', null),
    cut: read('cut', 'cut', null),
    closure: read('closure', 'closure', null),
    styleSource: read('styleSource', 'style_source', null),
    belted: read('belted', 'belted', null),
    vicunaHidden: read('vicunaHidden', 'vicuna_hidden', 0),
    milanoVice: read('milanoVice', 'milano_vice', 0),
    workingCuffs: read('workingCuffs', 'working_cuffs', null),
    rlLine: read('rlLine', 'rl_line', null),
    labelOrigin: read('labelOrigin', 'label_origin', null),
    labelOriginOfUsaFabric: read('labelOriginOfUsaFabric', 'label_origin_of_usa_fabric', 0),
    rlFit: read('rlFit', 'rl_fit', null),
    furCollar: read('furCollar', 'fur_collar', null),
    furLining: read('furLining', 'fur_lining', null),
    furKind: read('furKind', 'fur_kind', null),
    enrichedAt: read('enrichedAt', 'enriched_at', null),
    storedPhotos: read('storedPhotos', 'stored_photos', null),
    labelFacts: read('labelFacts', 'label_facts', null),
    labelCorrections: read('labelCorrections', 'label_corrections', null),
    labelCheckedAt: read('labelCheckedAt', 'label_checked_at', null),
    duplicateOf: read('duplicateOf', 'duplicate_of', null),

    condition: p.condition ?? null,
    conditionNotes: read('conditionNotes', 'condition_notes', null),

    imageUrls: read('imageUrls', 'image_urls', null),
    thumbnailUrl: read('thumbnailUrl', 'thumbnail_url', null),

    sellerLocation: read('sellerLocation', 'seller_location', null),
    shipsTo: read('shipsTo', 'ships_to', null),
    shippingCostCents: read('shippingCostCents', 'shipping_cost_cents', null),
    shipsFrom: read('shipsFrom', 'ships_from', null),

    listedAt: read('listedAt', 'listed_at', null),
    scrapedAt: read('scrapedAt', 'scraped_at', null),
    lastSeenAt: read('lastSeenAt', 'last_seen_at', null),
    isActive: read('isActive', 'is_active', 1),
    isSold: read('isSold', 'is_sold', 0),

    materialScore: p.materialScore ?? p.material_score ?? 0,
    sizeScore: p.sizeScore ?? p.size_score ?? 0,
    lengthScore: p.lengthScore ?? p.length_score ?? 0,
    colorScore: p.colorScore ?? p.color_score ?? 0,
    totalScore: p.totalScore ?? p.total_score ?? 0,
  };
}

function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter(Boolean).map(String);
  if (typeof value !== 'string' || value.trim() === '') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(Boolean).map(String) : [];
  } catch {
    return [];
  }
}

function parseJsonObjectArray(value: unknown): Array<Record<string, unknown>> {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    if (value.trim() === '') return [];
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed)
    ? parsed.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    : [];
}

/**
 * Does this label-reading correction contradict a seller claim, rather than
 * merely fill a gap? Filling a missing size/brand/composition is not
 * mislabeling; hidden vicuña is a deliberate find and always counts.
 * Mirrored by the `styles=mislabeled` condition in utils/search.ts.
 */
function contradictsSellerValue(correction: Record<string, unknown>): boolean {
  const field = String(correction.field);
  if (field === 'vicuna_hidden') return true;
  if (field === 'materials') {
    const from = correction.from;
    return Boolean(from && typeof from === 'object' && !Array.isArray(from)
      && Object.values(from as Record<string, unknown>).some(value => Number(value) !== 0));
  }
  if (field === 'size_eu' || field === 'size_length' || field === 'brand' || field === 'gender') {
    const from = correction.from;
    return from !== null && from !== undefined && from !== '';
  }
  return false;
}

function parseJsonObject(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value !== 'string' || value.trim() === '') return null;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function listingChecked(seller: unknown, checkedAt: unknown): boolean {
  const source = parseJsonObject(seller)?.source;
  return (source === 'inventory' || source === 'detail') && Date.parse(String(checkedAt)) >= Date.now() - 7 * 86400_000;
}

export function formatProductResponse(product: ProductData | Record<string, unknown>): Record<string, any> {
  const p = normaliseRow(product);

  // A negative share means "mentioned, percentage unknown" (see MATERIAL_PRESENT_UNKNOWN).
  const materialLabels: string[] = [];
  const label = (name: string, pct: number) => {
    if (pct > 0) materialLabels.push(`${name} ${pct}%`);
    else if (pct < 0) materialLabels.push(name);
  };
  label('Vicuña', p.materialVicunaPct);
  label('Cashmere', p.materialCashmerePct);
  label('Alpaca', p.materialAlpacaPct);
  label('Camel Hair', p.materialCamelHairPct);
  label('Yak', p.materialYakPct);
  label('Guanaco', p.materialGuanacoPct);
  label('Qiviut', p.materialQiviutPct);
  label('Llama', p.materialLlamaPct);
  label('Mohair', p.materialMohairPct);
  label('Wool', p.materialWoolPct);
  label('Silk', p.materialSilkPct);
  const otherMaterials = parseJsonArray(p.materialOther);
  materialLabels.push(...otherMaterials);

  const imageUrls = parseJsonArray(p.imageUrls);
  const storedPhotos = parseStoredPhotos(p.storedPhotos);
  const labelFacts = parseJsonObject(p.labelFacts);
  const labelCorrections = parseJsonObjectArray(p.labelCorrections);
  const mislabeled = labelCorrections.some(contradictsSellerValue);
  const shipsTo = parseJsonArray(p.shipsTo);

  // Displayed photos always go through /img (our R2 copies, fetched and stored
  // on demand by servePhoto), so the browser never hotlinks a platform CDN —
  // Vestiaire answers those with 403. Stored keys carry their source index
  // (a failed photo 0 leaves a sparse list), so URLs use the real index.
  const displayIndexes = storedPhotos.length > 0 && !labelFacts?.photos && !p.reviewReason && p.garment !== 'suit'
    ? storedPhotos.map((key, position) => storedPhotoIndex(key) ?? position)
    : imageUrls.map((_, index) => index);

  const discount = p.priceOriginalCents && p.priceCurrentCents && p.priceOriginalCents > p.priceCurrentCents
    ? Math.round(((p.priceOriginalCents - p.priceCurrentCents) / p.priceOriginalCents) * 100)
    : 0;
  // Original price in CHF, using the same rate as the current price.
  const chfOriginal = p.priceChfCents && p.priceOriginalCents && p.priceCurrentCents
    ? Math.round(p.priceOriginalCents * (p.priceChfCents / p.priceCurrentCents))
    : null;
  const isCoat = p.isCoat === null || p.isCoat === undefined ? null : Boolean(p.isCoat);

  return {
    id: p.id,
    platformId: p.platformId,
    externalId: p.externalId,
    url: p.url,
    title: p.title,
    brand: p.brand,
    model: p.model,
    description: p.description,

    materialCashmerePct: p.materialCashmerePct,
    materialAlpacaPct: p.materialAlpacaPct,
    materialCamelHairPct: p.materialCamelHairPct,
    materialVicunaPct: p.materialVicunaPct,
    materialYakPct: p.materialYakPct,
    materialGuanacoPct: p.materialGuanacoPct,
    materialQiviutPct: p.materialQiviutPct,
    materialLlamaPct: p.materialLlamaPct,
    materialMohairPct: p.materialMohairPct,
    materialWoolPct: p.materialWoolPct,
    materialSilkPct: p.materialSilkPct,
    materialOther: otherMaterials,

    colorPrimary: p.colorPrimary,
    colorSecondary: p.colorSecondary,
    colorHex: p.colorHex,
    isBlack: Boolean(p.isBlack),

    sizeEu: p.sizeEu,
    sizeUs: p.sizeUs,
    sizeUk: p.sizeUk,
    sizeIt: p.sizeIt,
    sizeFr: p.sizeFr,
    sizeJp: p.sizeJp,
    sizeMeasuredChestCm: p.sizeMeasuredChestCm,
    sizeMeasuredWaistCm: p.sizeMeasuredWaistCm,
    sizeMeasuredLengthCm: p.sizeMeasuredLengthCm,
    sizeMeasuredSleeveCm: p.sizeMeasuredSleeveCm,
    sizeFit: p.sizeFit,

    lengthCm: p.lengthCm,
    chestCm: p.chestCm,
    shoulderCm: p.shoulderCm,
    sleeveCm: p.sleeveCm,

    priceOriginalCents: p.priceOriginalCents,
    priceCurrentCents: p.priceCurrentCents,
    priceCurrency: p.priceCurrency,
    discountPct: discount,

    condition: p.condition,
    conditionNotes: p.conditionNotes,

    // Our copies via /img (see displayIndexes above); platform URLs only as
    // the frontend fallback when /img cannot produce the photo either.
    imageUrls: displayIndexes.map(index => photoPath(p.id, index, 1200, p.galleryVersion)),
    thumbnailUrl: displayIndexes.length > 0
      ? photoPath(p.id, displayIndexes[0], 480, p.galleryVersion)
      : (p.thumbnailUrl ? photoPath(p.id, 0, 480, p.galleryVersion) : p.thumbnailUrl),
    sourceImageUrls: imageUrls.length > 0 ? imageUrls : (p.thumbnailUrl ? [p.thumbnailUrl] : []),
    // Text transcribed from the listing photos (labels and other legible text).
    labelFacts,
    labelCorrections,
    // The seller's listing contradicts the label read in the photos
    // (composition, size, brand/gender, or vicuña they never mentioned).
    mislabeled,
    labelCheckedAt: p.labelCheckedAt ?? null,
    duplicateOf: p.duplicateOf,

    sellerLocation: p.sellerLocation,
    shipsTo,
    shippingCostCents: p.shippingCostCents,
    shipsFrom: p.shipsFrom,

    listedAt: p.listedAt,
    scrapedAt: p.scrapedAt,
    lastSeenAt: p.lastSeenAt,
    isActive: Boolean(p.isActive),
    isSold: Boolean(p.isSold),

    materialScore: p.materialScore,
    sizeScore: p.sizeScore,
    lengthScore: p.lengthScore,
    colorScore: p.colorScore,
    totalScore: p.totalScore,

    priceChfCents: p.priceChfCents,
    garment: p.garment ?? 'coat',
    seller: parseJsonObject(p.seller),
    listingChecked: listingChecked(p.seller, p.enrichedAt),
    suitSet: p.suitSet,
    armaniDate: parseJsonObject(p.armaniDate),
    visualLeads: parseJsonObject(p.visualFacts)?.signals ?? [],
    reviewReason: p.reviewReason,
    labelStatus: p.labelStatus,
    galleryVersion: p.galleryVersion,
    comparableCents: p.comparableCents,
    comparableCount: p.comparableCount,
    belowMarketPct: p.comparableCents && p.priceChfCents ? Math.round((1 - p.priceChfCents / p.comparableCents) * 100) : null,
    sizeLength: p.sizeLength ?? null,
    hiddenGemScore: p.hiddenGemScore === null || p.hiddenGemScore === undefined ? null : Number(p.hiddenGemScore),
    hiddenGemReasons: parseJsonArray(p.hiddenGemReasons),
    isCoat,
    gender: p.gender,
    cut: p.cut,
    closure: p.closure ?? null,
    styleSource: p.styleSource ?? null,
    belted: p.belted === null || p.belted === undefined ? null : Boolean(p.belted),
    vicunaHidden: Boolean(p.vicunaHidden),
    milanoVice: Boolean(p.milanoVice),
    // Working (surgeon's) cuffs: true = visibly open vent / seller states it,
    // false = faux buttons read in text or photos, null = unknown.
    workingCuffs: p.workingCuffs === null || p.workingCuffs === undefined ? null : Boolean(p.workingCuffs),
    // Ralph Lauren line / printed origin / fit tab read off the label photos.
    rlLine: p.rlLine ?? null,
    labelOrigin: p.labelOrigin ?? null,
    labelOriginOfUsaFabric: Boolean(p.labelOriginOfUsaFabric),
    rlFit: p.rlFit ?? null,
    furCollar: Boolean(p.furCollar),
    furLining: Boolean(p.furLining),
    furKind: p.furKind ?? null,
    sizeConfirmed: Boolean(p.sizeEu),
    lengthConfirmed: p.lengthCm !== null && p.lengthCm !== undefined,
    enrichedAt: p.enrichedAt,

    // Computed. Prices are shown in CHF; the listing's own price stays available.
    formattedPrice: p.priceChfCents !== null && p.priceChfCents !== undefined
      ? formatPrice(p.priceChfCents, 'CHF')
      : formatPrice(p.priceCurrentCents, p.priceCurrency),
    formattedOriginalPrice: discount > 0 && chfOriginal ? formatPrice(chfOriginal, 'CHF') : null,
    formattedSourcePrice: formatPrice(p.priceCurrentCents, p.priceCurrency),
    discountLabel: discount > 0 ? `-${discount}%` : '',
    materialLabels,
    matchesCriteria: p.totalScore > 0.5,
  };
}

export function formatPrice(cents: number | null, currency: string = 'EUR'): string {
  if (cents === null || cents === undefined) return 'Price on request';

  const formatter = new Intl.NumberFormat('de-CH', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

  return formatter.format(cents / 100);
}

export function generateProductId(platformId: string, externalId: string): string {
  return `${platformId}:${externalId}`;
}

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length).trim() + '...';
}
