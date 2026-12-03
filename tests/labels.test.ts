import { describe, expect, it } from 'vitest';
import { compositionFromLabel, parseLabelAnswer, sizeFromLabel } from '../src/worker/services/labels';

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
      photos: [7],
    });
  });
});

describe('plausibleVicuna', () => {
  it('rejects unmentioned vicuña on a cheap listing', async () => {
    const { plausibleVicuna } = await import('../src/worker/services/labels');
    expect(plausibleVicuna({ vicuna: 100 }, { material_vicuna_pct: 0, price_chf_cents: 12_000 })).toBe(false);
    expect(plausibleVicuna({ vicuna: 100 }, { material_vicuna_pct: 0, price_chf_cents: 1_090_000 })).toBe(true);
    expect(plausibleVicuna({ vicuna: 100 }, { material_vicuna_pct: -1, price_chf_cents: 12_000 })).toBe(true);
    expect(plausibleVicuna({ cashmere: 100 }, { material_vicuna_pct: 0, price_chf_cents: 12_000 })).toBe(true);
  });
});
