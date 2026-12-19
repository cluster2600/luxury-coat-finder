import { describe, expect, it } from 'vitest';
import { embeddingText, isDuplicatePair, pickDuplicateKeeper, titleSimilarity, vectorId } from '../src/worker/services/semantic';
import { openLocal } from '../scripts/local/db.mjs';
import { buildSearchQuery } from '../src/worker/utils/search';

const row = {
  id: 'vestiaire:1', platform_id: 'vestiaire', title: 'Cashmere coat', brand: 'Loro Piana', description: 'Long single-breasted overcoat.',
  color_primary: 'Camel', size_eu: '52', price_chf_cents: 100000,
  material_cashmere_pct: 100, material_alpaca_pct: 0, material_camel_hair_pct: 0, material_vicuna_pct: 0, material_mohair_pct: 0, material_wool_pct: -1, material_silk_pct: 0,
};

describe('embeddingText', () => {
  it('describes brand, fabric and colour in plain words', () => {
    expect(embeddingText(row)).toBe('Loro Piana. Cashmere coat. Fabric: 100% cashmere, wool. Colour: Camel. Long single-breasted overcoat.');
  });

  it('does not repeat a brand already in the title', () => {
    expect(embeddingText({ ...row, title: 'Loro Piana cashmere coat' }).startsWith('Loro Piana cashmere coat')).toBe(true);
  });
});

describe('vectorId', () => {
  it('keeps short ids and hashes ids over 64 bytes', async () => {
    expect(await vectorId('grailed:123')).toBe('grailed:123');
    const long = await vectorId(`sanpetuna:${'x'.repeat(80)}`);
    expect(long.startsWith('h:')).toBe(true);
    expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(64);
  });
});

describe('titleSimilarity', () => {
  it('scores near-identical titles high and different ones low', () => {
    expect(titleSimilarity('Giorgio Armani Long Wool Coat 52', 'Giorgio Armani long wool coat size 52')).toBeGreaterThan(0.7);
    expect(titleSimilarity('Blue Nike hoodie M', 'Camel Kiton overcoat 52')).toBeLessThan(0.3);
    expect(titleSimilarity('', 'anything')).toBe(0);
  });
});

describe('isDuplicatePair', () => {
  const a = { brand: 'Kiton', title: 'Kiton cashmere overcoat 52', size_eu: '52', price_chf_cents: 100000 };
  const b = { brand: 'kiton', title: 'Kiton Cashmere Overcoat', size_eu: '52', price_chf_cents: 110000 };

  it('accepts high-score pairs with compatible brand, size and price', () => {
    expect(isDuplicatePair(a, b, 0.97)).toBe(true);
    expect(isDuplicatePair(a, b)).toBe(true);
  });

  it('rejects low scores, other brands, other sizes and far-off prices', () => {
    expect(isDuplicatePair(a, b, 0.8)).toBe(false);
    expect(isDuplicatePair(a, { ...b, size_eu: null }, 0.99)).toBe(false);
    expect(isDuplicatePair({ ...a, size_length: 'L' }, { ...b, size_length: 'R' }, 0.99)).toBe(false);
    const suit = { ...a, garment: 'suit', suit_set: 'complete' };
    expect(isDuplicatePair(suit, { ...b, garment: 'coat' }, 0.99)).toBe(false);
    expect(isDuplicatePair(suit, { ...suit, suit_set: 'unknown' }, 0.99)).toBe(false);
    expect(isDuplicatePair(a, { ...b, brand: 'Brioni', title: 'Brioni overcoat' }, 0.99)).toBe(false);
    expect(isDuplicatePair(a, { ...b, size_eu: '48' }, 0.99)).toBe(false);
    expect(isDuplicatePair(a, { ...b, price_chf_cents: 300000 }, 0.99)).toBe(false);
  });
});

describe('pickDuplicateKeeper', () => {
  it('keeps the listing we know more about, then the first id', () => {
    expect(pickDuplicateKeeper(
      { id: 'b:2', enriched_at: null, stored_photos: null },
      { id: 'a:1', enriched_at: '2026-01-01', stored_photos: '[]' },
    )).toBe('a:1');
    expect(pickDuplicateKeeper(
      { id: 'b:2', enriched_at: '2026-01-01', stored_photos: null },
      { id: 'a:1', enriched_at: null, stored_photos: null },
    )).toBe('b:2');
    expect(pickDuplicateKeeper({ id: 'b:2' }, { id: 'a:1' })).toBe('a:1');
  });
});

describe('search with semantic matches', () => {
  it('adds meaning matches to word matches and hides duplicates', () => {
    const { query, params } = buildSearchQuery({ q: 'long camel coat', semanticIds: new Map([['a:1', 0.8], ['b:2', 0.7]]) });
    const { db } = openLocal(':memory:');
    try {
      db.exec("INSERT INTO products(id,platform_id,external_id,url,title,duplicate_of) VALUES " +
        "('a:1','vinted','1','url1','overcoat',NULL),('b:2','vinted','2','url2','camel', 'a:1')," +
        "('c:3','vinted','3','url3','long camel coat',NULL)");
      const ids = db.prepare(query).all(...params).map(row => row.id);
      expect(ids.sort()).toEqual(['a:1', 'c:3']);
    } finally {
      db.close();
    }
  });
});
