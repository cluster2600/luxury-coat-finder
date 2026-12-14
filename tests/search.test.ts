import { describe, expect, it } from 'vitest';
import { buildSearchQuery, calculateScores, sortProducts } from '../src/worker/utils/search';
import { isBlockedPage, isRemovedPage } from '../src/worker/services/scraper';

describe('isRemovedPage', () => {
  it('detects deleted listings', () => {
    expect(isRemovedPage('Page not found', 'Page not found\nGo back home')).toBe(true);
    expect(isRemovedPage('', '404 error - this page does not exist')).toBe(true);
  });

  it('keeps real listings, even ones that mention "not found" further down', () => {
    expect(isRemovedPage('Loro Piana cashmere overcoat', `Loro Piana cashmere overcoat\n${'Details. '.repeat(100)}\nSize not found? Ask the seller`)).toBe(false);
  });
});

describe('isBlockedPage', () => {
  it('detects rate-limit and bot-check pages', () => {
    expect(isBlockedPage('You are rate limited\nPlease try again later.')).toBe(true);
    expect(isBlockedPage(`Just a moment...\n${'x '.repeat(400)}`)).toBe(true);
  });

  it('accepts real listing pages', () => {
    const listing = `Max Mara cashmere coat\nSize: IT 52\nComposition: 100% cashmere\n${'Description text. '.repeat(40)}`;
    expect(isBlockedPage(listing)).toBe(false);
  });
});

const filters = { materials: ['cashmere', 'alpaca'], targetSizeEu: '52', minLengthCm: 120 };

describe('buildSearchQuery', () => {
  it('keeps unknown size and length unless strict', () => {
    const loose = buildSearchQuery(filters).query;
    expect(loose).toContain('size_eu IS NULL OR');
    expect(loose).toContain('length_cm IS NULL OR');
    const strict = buildSearchQuery({ ...filters, strict: true }).query;
    expect(strict).not.toContain('size_eu IS NULL');
    expect(strict).not.toContain('length_cm IS NULL');
  });

  it('hides non-coats and black by default, treats -1 materials as present', () => {
    const { query } = buildSearchQuery(filters);
    expect(query).toContain('(is_coat IS NULL OR is_coat = 1)');
    expect(query).toContain('is_black = 0');
    expect(query).toContain('material_cashmere_pct <> 0');
  });

  it('hides womenswear and short cuts by default', () => {
    const { query } = buildSearchQuery(filters);
    expect(query).toContain("(gender IS NULL OR gender <> 'women')");
    expect(query).toContain("(cut IS NULL OR cut <> 'short' OR COALESCE(garment, 'coat') = 'suit')");
    const all = buildSearchQuery({ ...filters, gender: 'any', includeShort: true }).query;
    expect(all).not.toContain('gender');
    expect(all).not.toContain('cut IS NULL');
  });

  it('can include black with excludedColors=none', () => {
    expect(buildSearchQuery({ excludedColors: ['none'] }).query).not.toContain('is_black');
  });

  it('filters on the Milano Vice label flag', () => {
    expect(buildSearchQuery({ styles: ['milano_vice'] }).query).toContain('milano_vice = 1');
  });

  it('filters on the mohair column', () => {
    expect(buildSearchQuery({ materials: ['mohair'] }).query).toContain('material_mohair_pct <> 0');
  });

  it('filters price on the CHF column', () => {
    const { query, params } = buildSearchQuery({ maxPriceCents: 150000 });
    expect(query).toContain('price_chf_cents <= ?');
    expect(params).toContain(150000);
  });

  it('matches the text read from photos when searching words', () => {
    const { query, params } = buildSearchQuery({ q: 'Milano Vice' });
    expect(query).toContain('label_facts LIKE ?');
    expect(params).toContain('%Milano Vice%');
  });

  it('filters on the mislabeled corrections flag', () => {
    const { query } = buildSearchQuery({ styles: ['mislabeled'] });
    expect(query).toContain("json_extract(lc.value, '$.field') = 'vicuna_hidden'");
    expect(query).toContain("json_extract(lc.value, '$.field') IN ('size_eu', 'brand', 'gender')");
    expect(query).toContain("json_extract(lc.value, '$.from') IS NOT NULL");
    expect(buildSearchQuery({}).query).not.toContain('label_corrections');
  });

  it('filters by garment category and tailoring length suffix', () => {
    const coats = buildSearchQuery({});
    expect(coats.query).toContain("COALESCE(garment, 'coat') = 'coat'");
    expect(coats.query).not.toContain("garment = 'suit'");

    const suits = buildSearchQuery({ garment: 'suit', sizeLength: 'L' });
    expect(suits.query).toContain("garment = 'suit'");
    expect(suits.query).toContain('size_length = ?');
    expect(suits.params).toContain('L');
    // Short-cut hiding is escaped for suits (cut clause OR garment='suit').
    expect(suits.query).toContain("OR COALESCE(garment, 'coat') = 'suit'");

    const any = buildSearchQuery({ garment: 'any' });
    expect(any.query).not.toContain("COALESCE(garment, 'coat') = 'coat' AND (is_coat");
    expect(any.query).toContain("OR COALESCE(garment, 'coat') = 'suit'");
  });

  it('filters per brand, case-insensitively, any of the selected brands', () => {
    const one = buildSearchQuery({ preferredBrands: ['Kiton'] });
    expect(one.query).toContain('LOWER(brand) IN (?)');
    expect(one.params).toContain('kiton');

    const several = buildSearchQuery({ preferredBrands: ['Kiton', 'Brioni'] });
    expect(several.query).toContain('LOWER(brand) IN (?,?)');
    expect(several.params).toEqual(expect.arrayContaining(['kiton', 'brioni']));

    expect(buildSearchQuery({ preferredBrands: [] }).query).not.toContain('LOWER(brand)');
  });
});

describe('calculateScores', () => {
  const confirmed = { materialCashmerePct: 100, sizeEu: '52', lengthCm: 122, colorPrimary: 'Camel', isBlack: false, isCoat: true };
  const unknown = { materialCashmerePct: -1, sizeEu: null, lengthCm: null, colorPrimary: null, isBlack: false, isCoat: null };

  it('ranks confirmed matches above unknowns', () => {
    const a = calculateScores(confirmed, filters);
    const b = calculateScores(unknown, filters);
    expect(a.totalScore).toBe(1);
    expect(b.totalScore).toBeLessThan(0.6);
    expect(b.totalScore).toBeGreaterThan(0);
  });

  it('ranks a coat described as long above an unknown cut when length is unknown', () => {
    const long = calculateScores({ ...unknown, cut: 'long' }, filters);
    const plain = calculateScores(unknown, filters);
    expect(long.lengthScore).toBeGreaterThan(plain.lengthScore);
  });

  it('accepts size ranges', () => {
    expect(calculateScores({ ...confirmed, sizeEu: '50-52' }, filters).sizeScore).toBe(1);
    expect(calculateScores({ ...confirmed, sizeEu: '56' }, filters).sizeScore).toBe(0);
  });

  it('scores a stated mohair share', () => {
    const mohair = calculateScores(
      { materialMohairPct: 35, sizeEu: '52', lengthCm: 120, colorPrimary: 'Grey', isBlack: false, isCoat: true },
      { materials: ['mohair'], targetSizeEu: '52', minLengthCm: 120 },
    );
    expect(mohair.materialScore).toBe(0.74);
    expect(mohair.totalScore).toBeGreaterThan(0.8);
  });

  it('does not punish a single-fibre coat when several fibres are requested', () => {
    expect(calculateScores(confirmed, filters).materialScore).toBe(1);
  });
});

describe('sortProducts', () => {
  it('sorts by CHF price with unknown prices last', () => {
    const items = [{ priceChfCents: 300 }, { priceChfCents: null }, { priceChfCents: 100 }];
    sortProducts(items, 'price_asc');
    expect(items.map(item => item.priceChfCents)).toEqual([100, 300, null]);
  });
});
