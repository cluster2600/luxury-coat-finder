import { describe, expect, it } from 'vitest';
import {
  classifyCoat,
  detectColor,
  extractMaterials,
  MATERIAL_PRESENT_UNKNOWN,
  normaliseBrand,
  parseExplicitEuSize,
  parseExplicitLength,
  parsePrice,
  parseSizeField,
  sizeIncludes,
} from '../src/worker/utils/parse';

describe('parsePrice', () => {
  it.each([
    ['€1,295', 129500, 'EUR'],
    ['1.295,00 €', 129500, 'EUR'],
    ['1 295 €', 129500, 'EUR'],
    ['$1,295.00', 129500, 'USD'],
    ["CHF 1'295.–", 129500, 'CHF'],
    ['£89.50', 8950, 'GBP'],
    ['12,50 €', 1250, 'EUR'],
    ['US$ 2,400', 240000, 'USD'],
    ['€1.295', 129500, 'EUR'],
  ])('%s', (text, cents, currency) => {
    expect(parsePrice(text)).toEqual({ current: cents, currency });
  });

  it('returns null without a number', () => {
    expect(parsePrice('Price on request')).toBeNull();
  });
});

describe('detectColor', () => {
  it('ignores colour words inside other words', () => {
    expect(detectColor('Red Hooded Wrap Coat').primary).toBe('Red');
    expect(detectColor('Liliana Castellanos Hooded Wrap Coat').primary).toBeNull();
    expect(detectColor('GV Gallery Flared Sweatpants').primary).toBeNull();
    expect(detectColor('Tailored overcoat').primary).toBeNull();
  });

  it('takes the first colour mentioned', () => {
    expect(detectColor('Navy cashmere coat with black buttons')).toMatchObject({ primary: 'Navy', isBlack: false });
    expect(detectColor('Manteau noir en cachemire')).toMatchObject({ primary: 'Black', isBlack: true });
  });

  it('does not read camel hair as a colour', () => {
    expect(detectColor('Camel hair overcoat, grey').primary).toBe('Grey');
    expect(detectColor('Camel polo coat').primary).toBe('Camel');
  });

  it('does not read brands as colours', () => {
    expect(detectColor('Stone Island parka').primary).toBeNull();
  });
});

describe('extractMaterials', () => {
  it('reads explicit percentages', () => {
    expect(extractMaterials('70% virgin wool, 30% cashmere')).toEqual({ wool: 70, cashmere: 30 });
    expect(extractMaterials('Wool 90% Cashmere 10%')).toEqual({ wool: 90, cashmere: 10 });
  });

  it('does not mix prefix and suffix styles', () => {
    expect(extractMaterials('30% wool 70% cashmere')).toEqual({ wool: 30, cashmere: 70 });
  });

  it('marks fibres mentioned without percentage as unknown share', () => {
    expect(extractMaterials('Wool & Cashmere coat')).toEqual({ wool: MATERIAL_PRESENT_UNKNOWN, cashmere: MATERIAL_PRESENT_UNKNOWN });
  });

  it('matches whole words', () => {
    expect(extractMaterials('Atlanta Braves jacket')).toEqual({});
    expect(extractMaterials('Kiton camel hair coat')).toEqual({ camel_hair: MATERIAL_PRESENT_UNKNOWN });
    expect(extractMaterials('Camel overcoat')).toEqual({});
  });

  it('handles other languages', () => {
    expect(extractMaterials('Cappotto 100% cachemire')).toEqual({ cashmere: 100 });
    expect(extractMaterials('Mantel aus Kaschmir')).toEqual({ cashmere: MATERIAL_PRESENT_UNKNOWN });
  });
});

describe('classifyCoat', () => {
  it.each([
    ['Loro Piana cashmere overcoat', true],
    ['Max Mara 101801 coat', true],
    ['Cappotto lungo in alpaca', true],
    ['Supreme Beaded Keychain', false],
    ['Balenciaga High-Top Sneakers', false],
    ['Cashmere scarf with fringe', false],
    ['Wool blazer', false],
    ['Leather jacket', false],
    ['Coat with detachable scarf', true],
    ['Calvin Klein Navy Wool Cashmere Sport Coat Blazer 42R', false],
    ['Brioni sportcoat', false],
    ['Jos A Bank Reserve Men', null],
  ])('%s → %s', (title, expected) => {
    expect(classifyCoat(title)).toBe(expected);
  });
});

describe('sizes', () => {
  it.each([
    ['Cashmere coat size 52', '52'],
    ['Coat IT 52', '52'],
    ['Coat 52 EU', '52'],
    ['Overcoat EU 50-52', '50-52'],
    ['US 6 IT 40', null],
    ['Vintage 1952 coat', null],
    ['Coat 42R', null],
    ['Size XL', '52'],
    ['XL / 52', '52'],
  ])('parseExplicitEuSize(%s) = %s', (text, expected) => {
    expect(parseExplicitEuSize(text)).toBe(expected);
  });

  it.each([
    ['52', '52'],
    ['XL', '52'],
    ['L / 50 · Very good', '50'],
    ['IT 54', '54'],
    ['One size', null],
  ])('parseSizeField(%s) = %s', (text, expected) => {
    expect(parseSizeField(text)).toBe(expected);
  });

  it('sizeIncludes handles ranges', () => {
    expect(sizeIncludes('50-52', 52)).toBe(true);
    expect(sizeIncludes('52', 52)).toBe(true);
    expect(sizeIncludes('54', 52)).toBe(false);
    expect(sizeIncludes(null, 52)).toBe(false);
  });
});

describe('normaliseBrand', () => {
  it.each([
    ['MAX MARA', 'Max Mara'],
    ['Max Mara', 'Max Mara'],
    ['LORO PIANA', 'Loro Piana'],
    ['A.P.C.', 'A.P.C.'],
    ['  Saint   Laurent ', 'Saint Laurent'],
    ['', null],
  ])('%s → %s', (input, expected) => {
    expect(normaliseBrand(input)).toBe(expected);
  });
});

describe('parseExplicitLength', () => {
  it.each([
    ['Length: 118 cm', 118],
    ['Back length 46 in', 116.8],
    ['Longueur 121,5 cm', 121.5],
    ['120 cm long', 120],
    ['Chest 60 cm', null],
    ['Length 5 cm', null],
  ])('%s → %s', (text, expected) => {
    expect(parseExplicitLength(text)).toBe(expected);
  });
});
