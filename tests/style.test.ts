import { describe, expect, it } from 'vitest';
import { detectBelted, detectClosure, detectWorkingCuffs } from '../src/worker/utils/parse';
import { buildSearchQuery } from '../src/worker/utils/search';
import { parseStyleAnswer, styleFromText } from '../src/worker/services/style';

describe('detectClosure', () => {
  it.each([
    ['Double-breasted cashmere overcoat', 'double'],
    ['MANI Navy Wool Suit Double Breast Italy', 'double'],
    ['Armani Zweireiher Anzug', 'double'],
    ['Armani 6x1 suit', 'double'],
    ['Trousers 36x31', null],
    ['Boglioli Single-Breast Suit', 'single'],
    ['Kiton DB camel coat', 'double'],
    ['Zweireihiger Kaschmirmantel', 'double'],
    ['Cappotto doppiopetto in alpaca', 'double'],
    ['Manteau croisé en cachemire', 'double'],
    ['Camel hair polo coat', 'double'],
    ['Single breasted overcoat', 'single'],
    ['Einreihiger Mantel', 'single'],
    ['Cappotto monopetto', 'single'],
    ['Chesterfield with fly front', 'single'],
    ['Cashmere overcoat', null],
    ['Double-breasted or single breasted?', null],
  ])('%s → %s', (text, expected) => {
    expect(detectClosure(text)).toBe(expected);
  });
});

describe('detectBelted', () => {
  it.each([
    ['Belted camel wrap coat', true],
    ['Mantel mit Gürtel', true],
    ['Manteau avec ceinture', true],
    ['Burberry trench coat', true],
    ['Coat, belt missing', false],
    ['Mantel ohne Gürtel', false],
    ['Cappotto, vita 52 cm', null],
    ['Cashmere overcoat', null],
  ])('%s → %s', (text, expected) => {
    expect(detectBelted(text)).toBe(expected);
  });
});

describe('detectWorkingCuffs', () => {
  it.each([
    ['Purple Label suit with working cuffs', true],
    ['Working cuff, four buttons', true],
    ['Functional sleeve buttonholes', true],
    ['Surgeon’s cuffs, leave one open', true],
    ["surgeon's cuffs", true],
    ['Cuffs that actually open', true],
    ['Mantelovercoat with functional cuffs', true],
    ['Funktionsknopflöcher am Ärmel', true],
    ['Echte, aufknöpfbare Ärmelschlitze', true],
    ['Manteau à boutonnières fonctionnelles', true],
    ['Cappotto con polsini funzionanti', true],
    ['Giacca con asole funzionanti ai polsini', true],
    ['Working cuffs throughout, fourth button dummy', true],
    ['Faux surgeon cuffs', false],
    ['Non-functional sleeve buttons', false],
    ['Fake working cuffs, sewn on', false],
    ['Buttons are sewn on, decorative only', false],
    ['Dummy buttons only', false],
    ['Knopflöcher nicht offen, nur aufgestickt', false],
    ['Boutons de manches non fonctionnels', false],
    ['Asole non apribili, solo decorativi', false],
    ['Four-button cuff', null],
    ['Unfinished sleeves, basted and ready for the tailor', null],
    ['Cashmere overcoat', null],
    ['', null],
  ])('%s → %s', (text, expected) => {
    expect(detectWorkingCuffs(text)).toBe(expected);
  });
});

describe('styleFromText working cuffs', () => {
  it('fills working_cuffs from the text without overwriting a known value', () => {
    const rows = [
      { id: 'a', title: 'Coat with working cuffs', description: null, closure: 'single', belted: 1, working_cuffs: null },
      { id: 'b', title: 'Cashmere coat', description: 'faux working cuffs', closure: 'single', belted: 1, working_cuffs: 1 },
      { id: 'c', title: 'Cashmere coat', description: null, closure: 'single', belted: 1, working_cuffs: null },
    ];
    expect(styleFromText(rows)).toEqual([
      { id: 'a', closure: 'single', belted: 1, workingCuffs: 1 },
    ]);
  });
});

describe('style filter', () => {
  const base = { materials: [], excludedColors: [] } as any;
  it('ORs closures and ANDs the belt', () => {
    const { query } = buildSearchQuery({ ...base, styles: ['double_breasted', 'single_breasted', 'belted'] });
    expect(query).toContain("closure IN ('double', 'single')");
    expect(query).toContain('belted = 1');
  });
  it('adds nothing without styles', () => {
    expect(buildSearchQuery(base).query).not.toContain('closure');
  });
  it('filters on working cuffs', () => {
    expect(buildSearchQuery({ ...base, styles: ['working_cuffs'] }).query).toContain('working_cuffs = 1');
  });
});

describe('parseStyleAnswer', () => {
  it('reads the model JSON', () => {
    expect(parseStyleAnswer('{"closure":"double","belted":false,"confidence":0.9}')).toMatchObject({ closure: 'double', belted: false, confidence: 0.9 });
    expect(parseStyleAnswer('nonsense')).toBeNull();
  });
  it('reads working_cuffs and defaults it to null', () => {
    expect(parseStyleAnswer('{"closure":"single","belted":true,"working_cuffs":true,"confidence":0.85}'))
      .toMatchObject({ workingCuffs: true });
    expect(parseStyleAnswer('{"closure":"single","belted":true,"confidence":0.85}'))
      .toMatchObject({ workingCuffs: null });
  });
});

describe('classifyCoat non-coats (vicuña searches)', () => {
  it.each([
    ['Pull Fedeli 100% Vicuna Taille 40/42', false],
    ['Loro Piana Vicuña Iconic Crewneck', false],
    ['Amethyst Engel Figur Edelstein Vikunja', false],
    ['Coupon tissu vigogne 3 m', false],
    ['Manteau 100% vicuna (vigogne)', true],
  ])('%s → %s', async (title, expected) => {
    const { classifyCoat } = await import('../src/worker/utils/parse');
    expect(classifyCoat(title)).toBe(expected);
  });
});

describe('isFabric', () => {
  it.each([
    ['3 STÜCK WOLLSTOFFE MIT CASHMERE-VICUNA', true],
    ['Coupon tissu vigogne 3 m', true],
    ['Vikunja Mantelstoff 2,5 Meter', true],
    ['Vicuna coating fabric 3 yards', true],
    ['Manteau en tissu vigogne', false],
    ['Loro Piana vicuña overcoat', false],
  ])('%s → %s', async (title, expected) => {
    const { isFabric } = await import('../src/worker/utils/parse');
    expect(isFabric(title)).toBe(expected);
  });
  it('fabric view replaces the coat condition', () => {
    const { query } = buildSearchQuery({ materials: [], excludedColors: [], styles: ['vicuna_fabric'] } as any);
    expect(query).toContain('is_fabric = 1');
    expect(query).not.toContain('is_coat IS NULL');
  });
});

describe('Super Vigugna is wool', () => {
  it('does not read the cloth name as vicuña', async () => {
    const { extractMaterials } = await import('../src/worker/utils/parse');
    expect(extractMaterials('Cappotto Valstar in super vigogna').vicuna).toBeUndefined();
    expect(extractMaterials('laniero Super Vigugna pura lana').vicuna).toBeUndefined();
    expect(extractMaterials('Raro cappotto in 100% Vigogna Montagnac').vicuna).toBe(100);
  });
});

describe('detectFur', () => {
  it.each([
    ['Kiton cashmere coat with mink collar', true, false, 'mink'],
    ['Manteau croisé col en fourrure de renard', true, false, 'fox'],
    ['Herrenmantel mit Nerzkragen', true, false, 'mink'],
    ['Loro Piana traveller mink lined', false, true, 'mink'],
    ['Cappotto foderato in pelliccia di castoro', false, true, 'beaver'],
    ['Cappotto collo astrakan', true, false, 'astrakhan'],
    ['Coat with faux fur collar', true, false, 'faux'],
    ['Fox Brothers flannel overcoat, velvet collar', false, false, null],
    ['Cashmere overcoat', false, false, null],
  ])('%s', async (text, collar, lining, kind) => {
    const { detectFur } = await import('../src/worker/utils/parse');
    expect(detectFur(text)).toEqual({ collar, lining, kind });
  });
});

describe('rare fibres', () => {
  it('reads yak, guanaco, qiviut and llama with word bounds', async () => {
    const { extractMaterials } = await import('../src/worker/utils/parse');
    expect(extractMaterials('Manteau 100% yak').yak).toBe(100);
    expect(extractMaterials('Guanaco overcoat').guanaco).toBe(-1);
    expect(extractMaterials('Qiviut muskox coat').qiviut).toBe(-1);
    expect(extractMaterials('Herrenmantel aus Lama Alpaka').llama).toBe(-1);
    expect(extractMaterials('Lamarthe wool coat').llama).toBeUndefined();
    expect(extractMaterials('Yakuza bomber').yak).toBeUndefined();
  });
});
