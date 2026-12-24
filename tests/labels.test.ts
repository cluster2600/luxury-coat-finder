import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyLabelCheck, compositionFromLabel, countryFromLabel, hasMilanoViceLabel, parseLabelAnswer, rlFitFromLabel, rlLineFromLabel, sizeFromLabel } from '../src/worker/services/labels';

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
  it('uses the Italian production size and flags conflicting tickets from the same batch', () => {
    const ticket = { photo: 1, kind: 'care', text: 'Taglia 42 Tg prod 52 Statura Lun.' };
    const read = (...labels: object[]) => parseLabelAnswer({ labels: [ticket, ...labels] }, [1, 2, 3]);
    expect(read()?.size_text).toBe('IT 52L');
    expect(read({ photo: 2, kind: 'size', text: 'IT 52' })?.conflict).toBeFalsy();
    expect(read({ photo: 2, kind: 'size', text: '42R' })?.conflict).toBe(true);
    for (const [kind, a, b] of [['brand', 'Kiton', 'Giorgio Armani'], ['composition', '100% wool', '100% cashmere']]) {
      expect(read({ photo: 2, kind, text: a }, { photo: 3, kind, text: b })?.conflict).toBe(true);
    }
  });

  it('rejects summary-only guesses and does not borrow a reading from a different photo', () => {
    const answer = parseLabelAnswer({
      labels: [{ photo: 1, kind: 'size', text: 'IT 52' }, { photo: 2, kind: 'brand', text: 'Kiton' }],
      size_text: 'IT 52L', brand_text: 'Kiton', composition_text: '100% cashmere', line_text: 'Borgonuovo 21',
    }, [1]);
    expect(answer).toMatchObject({ photos: [1], size_text: 'IT 52', brand_text: null,
      composition_text: null, line_text: null });
    expect(parseLabelAnswer({ labels: [{ photo: 1, kind: 'size', text: '' }], size_text: '42L' }, [1]))
      .toMatchObject({ photos: [], size_text: null });
  });

  it('does not interpret the lining as hidden shell cashmere', () => {
    const read = (text: string) => parseLabelAnswer({ labels: [{ photo: 2, kind: 'composition', text }],
      composition_text: '100% cashmere' }, [2]);
    expect(read('Shell: 100% wool. Lining: 100% cashmere')?.composition_text).not.toContain('cashmere');
    expect(read('Lining: 100% cashmere')?.composition_text).toBeNull();
  });

  it('extracts JSON and keeps only photos that were sent', () => {
    const raw = 'Here: {"labels":[{"photo":7,"kind":"composition","text":"90% WO 10% CA"},{"photo":99,"kind":"size","text":"52"}],"composition_text":"90% wool 10% cashmere","size_text":"null","brand_text":"Kiton","line_text":"PURPLE LABEL","origin_text":"Made in Italy","model_text":"Custom Slim Fit"}';
    expect(parseLabelAnswer(raw, [5, 6, 7, 8])).toEqual({
      // Preserve the actual lettering, not speculative fibre expansions.
      composition_text: '90% WO 10% CA',
      size_text: null,
      brand_text: null,
      line_text: null,
      origin_text: null,
      model_text: null,
      text: '90% WO 10% CA',
      photos: [7],
      readings: [{ photo: 7, text: '90% WO 10% CA' }],
    });
  });
});

describe('rlLineFromLabel', () => {
  it('reads the line from the exact neck-label words', () => {
    expect(rlLineFromLabel('RALPH LAUREN PURPLE LABEL')).toBe('purple_label');
    expect(rlLineFromLabel('POLO RALPH LAUREN')).toBe('polo');
    expect(rlLineFromLabel('Polo by Ralph Lauren')).toBe('polo');
    expect(rlLineFromLabel('Polo Sport Ralph Lauren')).toBe('polo');
    expect(rlLineFromLabel('RRL')).toBe('rrl');
    expect(rlLineFromLabel('Double RL')).toBe('rrl');
    expect(rlLineFromLabel('RLX Ralph Lauren')).toBe('rlx');
    expect(rlLineFromLabel('Rugby Ralph Lauren')).toBe('rugby');
    expect(rlLineFromLabel('CHAPS by Ralph Lauren')).toBe('chaps');
  });

  it('LAUREN first is the diffusion line, never Black Label', () => {
    expect(rlLineFromLabel('LAUREN RALPH LAUREN')).toBe('lauren');
    expect(rlLineFromLabel('Lauren Ralph Lauren', 'Made in China')).toBe('lauren');
  });

  it('a bare RALPH LAUREN neck label is Black Label; Collection is not', () => {
    expect(rlLineFromLabel('RALPH LAUREN')).toBe('black_label');
    expect(rlLineFromLabel('Ralph Lauren Collection')).toBeNull();
  });

  it('returns null when no RL line words are read', () => {
    expect(rlLineFromLabel('Kiton', 'Made in Italy')).toBeNull();
    expect(rlLineFromLabel(null, undefined, '')).toBeNull();
    expect(rlLineFromLabel()).toBeNull();
  });
});

describe('countryFromLabel', () => {
  it('reads the printed origin line', () => {
    expect(countryFromLabel('Made in Italy')).toEqual({ country: 'Italy', ofUsaFabric: false, raw: 'Made in Italy' });
    expect(countryFromLabel('MADE IN U.S.A.')).toMatchObject({ country: 'USA' });
    expect(countryFromLabel('Made in Italy. TAGLIA 42')).toMatchObject({ country: 'Italy' });
    expect(countryFromLabel('Made in Italy Taglia 42')).toMatchObject({ country: 'Italy' });
    expect(countryFromLabel('Made in China')).toMatchObject({ country: 'China' });
    expect(countryFromLabel('RN 41381 CA 56658 Made in Vietnam')).toMatchObject({ country: 'Vietnam' });
  });

  it('normalises England/Great Britain to UK (not a fake marker)', () => {
    expect(countryFromLabel('Made in England')).toMatchObject({ country: 'UK' });
    expect(countryFromLabel('Made in Great Britain')).toMatchObject({ country: 'UK' });
    expect(countryFromLabel('Made in UK')).toMatchObject({ country: 'UK' });
  });

  it('"of USA fabric" abroad is not USA-made', () => {
    expect(countryFromLabel('MADE IN MEXICO OF USA FABRIC')).toMatchObject({ country: 'Mexico', ofUsaFabric: true });
  });

  it('"of imported components" under USA is a genuine USA origin', () => {
    expect(countryFromLabel('Made in USA of imported components')).toMatchObject({ country: 'USA', ofUsaFabric: false });
  });

  it('an RN number alone never yields a country', () => {
    expect(countryFromLabel('RN 41381')).toBeNull();
    expect(countryFromLabel('Supplier# 0200000713 Material# 710548561001')).toBeNull();
    expect(countryFromLabel(null, '')).toBeNull();
  });
});

describe('rlFitFromLabel', () => {
  it('prefers the most specific fit tab', () => {
    expect(rlFitFromLabel('Custom Slim Fit')).toBe('Custom Slim Fit');
    expect(rlFitFromLabel('Slim Fit')).toBe('Slim Fit');
    expect(rlFitFromLabel('Classic Fit')).toBe('Classic Fit');
    expect(rlFitFromLabel('Polo Soft')).toBe('Polo Soft');
    expect(rlFitFromLabel('Made in Italy')).toBeNull();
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

describe('applyLabelCheck', () => {
  const row = {
    id: 'grailed:1',
    title: 'Long coat',
    brand: null,
    gender: null,
    size_eu: null,
    image_urls: JSON.stringify(['https://cdn.example/coat.jpg']),
    thumbnail_url: null,
    stored_photos: null,
  };

  function fakeLabelEnv() {
    const runs: string[] = [];
    const env = {
      DB: {
        prepare: (sql: string) => ({
          bind: () => ({
            first: async () => row,
            run: async () => {
              runs.push(sql);
              return { meta: { changes: 1 } };
            },
          }),
        }),
      },
      PHOTOS: { get: vi.fn(async () => null) },
      IMAGES: {
        input: () => ({
          transform: () => ({
            output: () => ({
              response: () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/jpeg' } }),
            }),
          }),
        }),
      },
      AI: {
        run: vi.fn(async () => ({
          response: {
            labels: [{ photo: 1, kind: 'size', text: 'IT 52' }],
            composition_text: null,
            size_text: 'IT 52',
            brand_text: 'Kiton',
          },
        })),
      },
      METRICS: {},
    } as any;
    return { env, runs };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not mark the listing checked when no photo could be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('cdn refused'); }));
    const { env, runs } = fakeLabelEnv();
    const corrections = await applyLabelCheck(env, 'grailed:1');
    expect(corrections).toEqual([]);
    expect(runs).toEqual([]);
    expect(env.AI.run).not.toHaveBeenCalled();
  });

  it('records the Ralph Lauren line, printed origin and fit from the labels', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]).buffer, {
      headers: { 'Content-Type': 'image/jpeg' },
    })));
    const { env, runs } = fakeLabelEnv();
    (env as any).AI.run = vi.fn(async () => ({
      response: {
        labels: [
          { photo: 1, kind: 'brand', text: 'RALPH LAUREN PURPLE LABEL' },
          { photo: 1, kind: 'other', text: 'CUSTOM SLIM FIT' },
          { photo: 1, kind: 'care', text: 'Made in Italy' },
        ],
        composition_text: null,
        size_text: null,
        brand_text: 'RALPH LAUREN',
        line_text: 'PURPLE LABEL',
        origin_text: 'Made in Italy',
        model_text: 'Custom Slim Fit',
      },
    }));
    const corrections = await applyLabelCheck(env, 'grailed:1');
    expect(corrections).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'rl_line', to: 'purple_label' }),
      expect.objectContaining({ field: 'rl_origin', to: 'Italy' }),
      expect.objectContaining({ field: 'rl_fit', to: 'Custom Slim Fit' }),
    ]));
    expect(runs[0]).toContain('rl_line');
    expect(runs[0]).toContain('label_origin');
  });

  it('reads the only photo of a single-photo listing and marks it checked', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]).buffer, {
      headers: { 'Content-Type': 'image/jpeg' },
    })));
    const { env, runs } = fakeLabelEnv();
    const corrections = await applyLabelCheck(env, 'grailed:1');
    expect(env.AI.run).toHaveBeenCalledTimes(1);
    expect(corrections).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'size_eu', to: '52' }),
    ]));
    expect(corrections).not.toContainEqual(expect.objectContaining({ field: 'brand' }));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toContain('label_checked_at');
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