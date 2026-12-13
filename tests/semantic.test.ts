import { describe, expect, it } from 'vitest';
import { embeddingText, vectorId } from '../src/worker/services/semantic';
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

describe('search with semantic matches', () => {
  it('adds meaning matches to word matches and hides duplicates', () => {
    const { query, params } = buildSearchQuery({ q: 'long camel coat', semanticIds: new Map([['a:1', 0.8], ['b:2', 0.7]]) });
    expect(query).toContain('duplicate_of IS NULL');
    expect(query).toContain('OR id IN (?,?)');
    expect(params).toEqual(expect.arrayContaining(['a:1', 'b:2']));
  });
});
