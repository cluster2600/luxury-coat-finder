import { describe, expect, it } from 'vitest';
import {
  classifyCoat,
  classifySuit,
  parseLengthSuffix,
  isBookTitle,
  cutFromLength,
  detectColor,
  detectCut,
  detectGender,
  extractMaterials,
  MATERIAL_PRESENT_UNKNOWN,
  normaliseBrand,
  parseExplicitEuSize,
  parseExplicitLength,
  parsePrice,
  parseSizeField,
  sizeIncludes,
} from '../src/worker/utils/parse';

describe('parsePrice guard', () => {
  it('rejects implausible prices (glued numbers)', () => {
    expect(parsePrice('CHF 34001600')).toBeNull();
    expect(parsePrice('$ 45,242')?.current).toBe(4524200);
  });
});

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
    ['1.217 SEK', 121700, 'SEK'],
    ['985 kr DKK', 98500, 'DKK'],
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

  it('reads mohair, including the Moessmer mill label composition', () => {
    expect(extractMaterials('35% Mohair, 65% pura lana')).toEqual({ mohair: 35, wool: 65 });
    expect(extractMaterials('100% Mohair')).toEqual({ mohair: 100 });
    expect(extractMaterials('Armani mohair vintage overcoat')).toEqual({ mohair: MATERIAL_PRESENT_UNKNOWN });
    expect(extractMaterials('Kid mohair coat')).toEqual({ mohair: MATERIAL_PRESENT_UNKNOWN });
    expect(extractMaterials('Mantel aus Mohair')).toEqual({ mohair: MATERIAL_PRESENT_UNKNOWN });
    expect(extractMaterials('Cappotto Giorgio Armani vintage mohair Made in Italy')).toEqual({ mohair: MATERIAL_PRESENT_UNKNOWN });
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
    ['Weste Gillet Gr 50 Kaschmir MAURIZIO BALDASSARI Navy', false],
    ['Strickjacke aus Kaschmir', false],
    ['Herren Sakko Kaschmir', false],
    ['Herren Kaschmirmantel', true],
    ['Lodenmantel Herren', true],
    // Books about coats are not coats, even when the title says "camel-hair coats".
    ['Männer in Kamelhaar-Mänteln – Elke Heidenreich – Hardcover', false],
    ['Männer in Kamelhaar-Mänteln (Buch) neu', false],
    ['Carl F. Bucherer coat', true],
    ['LEMAIRE Alpaca Wool Long Overcoat Romania', true],
    ['Neuer Kamelhaar-Mantel', true],
  ])('%s → %s', (title, expected) => {
    expect(classifyCoat(title)).toBe(expected);
  });
});

describe('isBookTitle', () => {
  it.each([
    'Männer in Kamelhaar-Mänteln – Hardcover',
    'Das grosse Pfadfinderbuch',
    'Tiptoi Buch - Erste Zahlen',
    'Verschiedene Bücher (Romance, BookTok etc.)',
    'Karl May komplette Ueberreuter-Taschenbuchsammlung (56)',
    'No country for old men, 4 Oscar Bestseller',
    'Pixibuch Hülle gestreift',
    'Lehrbuch für Krankenpflegeberufe',
    'Some novel about a coat',
  ])('detects %s', title => {
    expect(isBookTitle(title)).toBe(true);
  });

  it.each([
    'Carl F. Bucherer Adamavi 39mm',
    'LEMAIRE Alpaca Wool Long Overcoat Romania',
    'Max Mara Kamelhaar-Mantel',
    'Neuer Kamelhaar-Mantel',
    'XT 90 Kabel mit Buchse',
    'Anciennes scies de bucheron',
    'Männer in Kamelhaar-Mänteln – Elke Heidenreich – Top',
  ])('does not flag %s', title => {
    expect(isBookTitle(title)).toBe(false);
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
    ['Coat 42R', '52'],
    ['Coat 42', null],
    ['Size XL', '52'],
    ['XL / 52', '52'],
    ['Herren Kaschmirmantel Grösse 52', '52'],
    ['Loro Piana Kaschmir-Mantel Größe M', '48'],
    ['Zara Man Herren Caban Gr. L', '50'],
    ['NEU Herren Mantel 2x Gr 52 Kaschmir', '52'],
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

describe('detectGender', () => {
  it.each([
    ['Cashmere coat Max Mara', 'https://www.vestiairecollective.com/women-clothing/coats/max-mara/x-1.shtml', null, 'women'],
    ['Cashmere coat Loro Piana', 'https://www.vestiairecollective.com/men-clothing/coats/loro-piana/x-2.shtml', null, 'men'],
    ["Burberry Women's Funnel Neck Wool Coat", '', null, 'women'],
    ["Lauren Ralph Lauren Men's Cashmere Blend Overcoat", '', null, 'men'],
    ['101801 cashmere coat', '', 'Max Mara', 'women'],
    ['Cashmere coat', '', 'Isabel Marant Étoile', 'women'],
    ['Hermès cashmere coat', '', 'Hermès', null],
    ['Kiton overcoat', '', 'Kiton', null],
    ['beige savoy taylors guild pure cashmere coat men', '', null, 'men'],
    ['Burberry trench for women', '', null, 'women'],
    ['Cacharel Herrenmantel aus Wolle und Kaschmir', '', null, 'men'],
    ['Eleganter Damenmantel Kaschmir', '', null, 'women'],
    ['Atelier Torino Herren-Kaschmirmantel', '', null, 'men'],
    ["Men's camel cashmere coat", 'https://www.vestiairecollective.com/men-clothing/coats/x-3.shtml', 'Max Mara', 'women'],
    ['Herren Mantel Kaschmir', '', 'SPORTMAX', 'women'],
    ['Overcoat', '', 'Maximilian', null],
  ])('%s', (title, url, brand, expected) => {
    expect(detectGender(title, url, brand)).toBe(expected);
  });
});

describe('detectCut', () => {
  it.each([
    ['Camel wool cashmere pea coat', 'short'],
    ['Moncler puffer jacket', 'short'],
    ['Cropped alpaca coat', 'short'],
    ['Cashmere car coat', 'short'],
    ['Long cashmere overcoat', 'long'],
    ['Longline camel coat', 'long'],
    ['Cappotto lungo in alpaca', 'long'],
    ['Loro Piana cashmere overcoat', null],
    ['Short-sleeve logo tee', 'short'],
  ])('%s → %s', (title, expected) => {
    expect(detectCut(title)).toBe(expected);
  });

  it('never files a Stadium/P-Wing/Snow Beach grail as short from its title', () => {
    // The reissue Winter Stadium Parka measures 93.3 cm but is a grail.
    expect(detectCut('Polo Ralph Lauren Winter Stadium Down Parka')).toBeNull();
    expect(detectCut('Polo Stadium P-Wing anorak')).toBeNull();
    expect(detectCut('Vintage Polo Snow Beach jacket')).toBeNull();
    expect(detectCut('Stadium long coat')).toBe('long');
  });

  it('cutFromLength', () => {
    expect(cutFromLength(80)).toBe('short');
    expect(cutFromLength(118)).toBe('long');
    expect(cutFromLength(105)).toBeNull();
    expect(cutFromLength(null)).toBeNull();
  });
});

describe('US suit sizes', () => {
  it.each([
    ['Loro Piana Overcoat Size 44L', '54'],
    ["Men's Barneys NYC overcoat 42R", '52'],
    ['Sz 40 L', '50'],
    ['Overcoat 42 long', '52'],
    ['US 42 Long', '52'], ['42REG', '52'], ['IT 48R', '48'], ['IT 52L', '52'], ['US 44L', '54'],
  ])('%s → %s', (text, expected) => {
    expect(parseExplicitEuSize(text)).toBe(expected);
  });
});

describe('classifySuit', () => {
  it.each([
    ['Giorgio Armani Collezioni Suit Mens 42L', true],
    ['Armani Anzug Gr. 52', true],
    ['Completo Armani uomo 52', true],
    ['Costume Armani homme taille 52', true],
    ['Armani smoking taille 52', true],
    ['Cashmere coat Armani', null],
    ['Armani suit trousers 52', false],
    ['Armani suit jacket only 42L', false],
    ['Armani suit with matching trousers 42L', true],
    ['Emporio Armani Trainings Anzug', false],
    ['Vintage Double Breasted Suit Buttons Navy Size M', false],
    ['Armani Herrenhemd', null],
  ])('%s → %s', (title, expected) => {
    expect(classifySuit(title)).toBe(expected);
  });

  it('keeps suits out of coats and coats out of suits', () => {
    expect(classifyCoat('Giorgio Armani Suit 52')).toBe(false);
    expect(classifySuit('Giorgio Armani Cashmere Coat 52')).toBeNull();
  });
});

describe('parseLengthSuffix', () => {
  it.each([
    ['Suit Mens 42L', 'L'],
    ['Armani suit 52 Long', 'L'],
    ['Anzug Gr. 52 lang', 'L'],
    ['Giorgio Armani 44R', 'R'],
    ['Suit 40S', 'S'],
    ['Size L', null],
    ['Overcoat size XL', null],
    ['Cashmere coat 52', null],
    ['Armani suit 52 / L', null],
    ['Abito IT 52/L', null],
  ])('%s → %s', (text, expected) => {
    expect(parseLengthSuffix(text)).toBe(expected);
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
    ['Sleeve length 65 cm, trousers length 100 cm, jacket length 81 cm', 81],
    ['Sleeve length 65 cm', null],
  ])('%s → %s', (text, expected) => {
    expect(parseExplicitLength(text)).toBe(expected);
  });
});
