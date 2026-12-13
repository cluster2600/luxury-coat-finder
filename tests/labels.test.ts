import { describe, expect, it } from 'vitest';
import { compositionFromLabel, hasMilanoViceLabel, parseLabelAnswer, sizeFromLabel } from '../src/worker/services/labels';

describe('compositionFromLabel', () => {
  it('reads a complete outer-fabric label', () => {
    expect(compositionFromLabel('90% wool 10% cashmere')).toEqual({ wool: 90, cashmere: 10 });
    expect(compositionFromLabel('100% Kaschmir')).toEqual({ cashmere: 100 });
  });

  it('counts untracked fibres towards the total', () => {
    expect(compositionFromLabel('80% wool 20% polyamide')).toEqual({ wool: 80 });
  });

  it('ignores partial or percentage-free labels', () => {
    expect(compositionFromLabel('cashmere')).toBeNull();
    expect(compositionFromLabel('10% cashmere')).toBeNull();
    expect(compositionFromLabel(null)).toBeNull();
  });
});

describe('sizeFromLabel', () => {
  it('treats numeric sizes as exact', () => {
    expect(sizeFromLabel('IT 52')).toEqual({ sizeEu: '52', exact: true });
    expect(sizeFromLabel('42R')).toEqual({ sizeEu: '52', exact: true });
  });

  it('treats letter sizes as approximate', () => {
    expect(sizeFromLabel('XL')).toEqual({ sizeEu: '52', exact: false });
  });

  it('returns null without a size', () => {
    expect(sizeFromLabel('Made in Italy')).toBeNull();
  });
});

describe('parseLabelAnswer', () => {
  it('extracts JSON and keeps only photos that were sent', () => {
    const raw = 'Here: {"labels":[{"photo":7,"kind":"composition","text":"90% WO 10% CA"},{"photo":99,"kind":"size","text":"52"}],"composition_text":"90% wool 10% cashmere","size_text":"null","brand_text":"Kiton"}';
    expect(parseLabelAnswer(raw, [5, 6, 7, 8])).toEqual({
      composition_text: '90% wool 10% cashmere',
      size_text: null,
      brand_text: 'Kiton',
      text: '90% WO 10% CA',
      photos: [7],
    });
  });
});

describe('Milano Vice label', () => {
  it('reads the boutique label off any transcribed label text', () => {
    expect(hasMilanoViceLabel('G. Armani exclusive for MILANO VICE')).toBe(true);
    expect(hasMilanoViceLabel('MILANO-VICE', 'Made in Italy')).toBe(true);
    expect(hasMilanoViceLabel(null, 'Moessmer MOHAIR 35% Mohair 65% pura lana')).toBe(false);
    expect(hasMilanoViceLabel('Giorgio Armani A Milano Borgonuovo 21')).toBe(false);
    expect(hasMilanoViceLabel('Vice', null)).toBe(false);
    expect(hasMilanoViceLabel()).toBe(false);
  });
});

describe('hidden vicuña', () => {
  it('flags vicuña the seller never mentioned, at any price', async () => {
    const { isHiddenVicuna, vicunaFromLabel } = await import('../src/worker/services/labels');
    expect(isHiddenVicuna({ vicuna: 100 }, { material_vicuna_pct: 0 })).toBe(true);
    expect(isHiddenVicuna({ vicuna: 100 }, { material_vicuna_pct: -1 })).toBe(false);
    expect(isHiddenVicuna({ wool: 100 }, { material_vicuna_pct: 0 })).toBe(false);
    expect(vicunaFromLabel('Pure Vicuña')).toEqual({ vicuna: 100 });
    expect(vicunaFromLabel('Tessuto Vigogna Piacenza')?.vicuna).toBeLessThan(0);
    expect(vicunaFromLabel('100% wool')).toBeNull();
  });
});