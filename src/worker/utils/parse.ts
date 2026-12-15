/**
 * Pure text-parsing helpers used by the scraper. No I/O here, so everything is
 * unit-tested in tests/parse.test.ts.
 */

export const MATERIAL_KEYS = ['cashmere', 'alpaca', 'camel_hair', 'vicuna', 'yak', 'guanaco', 'qiviut', 'llama', 'mohair', 'wool', 'silk'] as const;
export type MaterialKey = typeof MATERIAL_KEYS[number];
/** Fine and rare fibres the owner hunts for (wool and silk are only context). */
export const TARGET_MATERIALS: MaterialKey[] = ['cashmere', 'alpaca', 'camel_hair', 'vicuna', 'yak', 'guanaco', 'qiviut', 'llama', 'mohair'];

/**
 * Material percentage stored when a fibre is mentioned without a percentage
 * ("Wool & Cashmere coat"). It means "present, share unknown": filters treat it
 * as present (<> 0) and the UI shows the fibre without a number.
 */
export const MATERIAL_PRESENT_UNKNOWN = -1;

// ---------------------------------------------------------------------------
// Price
// ---------------------------------------------------------------------------

const CURRENCY_SYMBOLS: Array<[RegExp, string]> = [
  [/\bCHF\b|\bFr\.\s|SFr/i, 'CHF'],
  [/\bEUR\b|€/i, 'EUR'],
  [/\bGBP\b|£/i, 'GBP'],
  [/\bJPY\b|¥|円/i, 'JPY'],
  [/\bSEK\b/i, 'SEK'],
  [/\bNOK\b/i, 'NOK'],
  [/\bDKK\b/i, 'DKK'],
  [/\bPLN\b|zł/i, 'PLN'],
  [/\bCZK\b|Kč/i, 'CZK'],
  [/\bCAD\b|C\$/i, 'CAD'],
  [/\bAUD\b|A\$/i, 'AUD'],
  [/\bUSD\b|US\$|\$/i, 'USD'],
];

/**
 * Parses "€1,295", "1.295,00 €", "CHF 1'295.–", "$1,295.00", "1 295 €".
 * Returns integer cents in the listed currency, or null.
 */
export const MAX_PLAUSIBLE_PRICE = 100_000;

export function parsePrice(text: string): { current: number; currency: string } | null {
  if (!text) return null;
  const numberMatch = text.match(/\d[\d\s'’.,\u00a0\u202f]*/);
  if (!numberMatch) return null;

  let raw = numberMatch[0].replace(/[\s'’\u00a0\u202f]/g, '').replace(/[.,]+$/, '');
  const lastDot = raw.lastIndexOf('.');
  const lastComma = raw.lastIndexOf(',');
  let amount: number;

  if (lastDot >= 0 && lastComma >= 0) {
    // Both separators: whichever comes last is the decimal separator.
    const decimal = lastDot > lastComma ? '.' : ',';
    const thousands = decimal === '.' ? ',' : '.';
    raw = raw.split(thousands).join('').replace(decimal, '.');
    amount = Number(raw);
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? '.' : ',';
    const parts = raw.split(sep);
    const tail = parts[parts.length - 1];
    // A single separator followed by 1–2 digits is a decimal mark ("12,50").
    // Otherwise it groups thousands ("1.295", "1,295,000").
    amount = parts.length === 2 && tail.length <= 2 ? Number(`${parts[0]}.${tail}`) : Number(parts.join(''));
  } else {
    amount = Number(raw);
  }

  if (!Number.isFinite(amount) || amount <= 0) return null;
  // No second-hand coat costs this much (the dearest vicuña seen: ~45,000).
  // Beyond it the text glued other numbers onto the price; better no price.
  if (amount > MAX_PLAUSIBLE_PRICE) return null;
  const currency = CURRENCY_SYMBOLS.find(([pattern]) => pattern.test(text))?.[1] ?? 'EUR';
  return { current: Math.round(amount * 100), currency };
}

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------

const COLOURS: Array<{ primary: string; hex: string; words: string[] }> = [
  { primary: 'Black', hex: '#000000', words: ['black', 'noir', 'noire', 'schwarz', 'nero', 'nera', 'negro', 'negra'] },
  // Brand-prone words are left out on purpose: "Marine Serre", "Stone Island".
  { primary: 'Navy', hex: '#000080', words: ['navy', 'bleu marine', 'midnight blue', 'dunkelblau', 'blu navy'] },
  { primary: 'Charcoal', hex: '#36454F', words: ['charcoal', 'anthracite', 'anthrazit', 'antracite'] },
  { primary: 'Grey', hex: '#808080', words: ['grey', 'gray', 'gris', 'grau', 'grigio', 'grigia', 'melange'] },
  { primary: 'Camel', hex: '#C19A6B', words: ['camel', 'cammello', 'kamel'] },
  { primary: 'Brown', hex: '#8B5A2B', words: ['brown', 'chocolate', 'marron', 'braun', 'marrone', 'marrón', 'cognac', 'tobacco', 'chestnut', 'mocha', 'espresso'] },
  { primary: 'Tan', hex: '#D2B48C', words: ['tan'] },
  { primary: 'Beige', hex: '#F5F5DC', words: ['beige', 'sand', 'oatmeal', 'taupe', 'ecru'] },
  { primary: 'Cream', hex: '#FFFDD0', words: ['cream', 'ivory', 'off-white', 'off white', 'crème', 'creme', 'avorio'] },
  { primary: 'White', hex: '#FFFFFF', words: ['white', 'blanc', 'blanche', 'weiss', 'weiß', 'bianco', 'blanco'] },
  { primary: 'Blue', hex: '#1F4E9E', words: ['blue', 'bleu', 'blau', 'blu', 'azul', 'indigo'] },
  { primary: 'Green', hex: '#2E6B30', words: ['green', 'olive', 'khaki', 'loden', 'forest green', 'vert', 'grün', 'verde'] },
  { primary: 'Burgundy', hex: '#800020', words: ['burgundy', 'bordeaux', 'maroon', 'oxblood'] },
  { primary: 'Red', hex: '#B22222', words: ['red', 'rouge', 'rot', 'rosso', 'rojo'] },
  { primary: 'Pink', hex: '#FFC0CB', words: ['pink', 'rosa'] },
  { primary: 'Purple', hex: '#6A0DAD', words: ['purple', 'violet', 'lilac', 'lavender'] },
  { primary: 'Orange', hex: '#E07B00', words: ['orange', 'rust'] },
  { primary: 'Yellow', hex: '#E5C100', words: ['yellow', 'mustard', 'gelb', 'giallo'] },
];

function wordPattern(word: string): RegExp {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s-]+');
  return new RegExp(`(?<![\\p{L}\\d])${escaped}(?![\\p{L}\\d])`, 'iu');
}
const COLOUR_PATTERNS = COLOURS.map(colour => ({ ...colour, patterns: colour.words.map(wordPattern) }));

/**
 * Finds the first colour word (whole words only, so "hooded" is not red and
 * "Golden Goose" is not gold). "camel hair" is a fibre, not a colour.
 */
export function detectColor(text: string): { primary: string | null; hex: string | null; isBlack: boolean } {
  if (!text) return { primary: null, hex: null, isBlack: false };
  const cleaned = text.replace(/camel[\s-]*hair|poil de chameau|pelo di cammello|kamelhaar/gi, ' ');
  let best: { index: number; primary: string; hex: string } | null = null;
  for (const colour of COLOUR_PATTERNS) {
    for (const pattern of colour.patterns) {
      const match = pattern.exec(cleaned);
      if (match && (best === null || match.index < best.index)) {
        best = { index: match.index, primary: colour.primary, hex: colour.hex };
      }
    }
  }
  if (!best) return { primary: null, hex: null, isBlack: false };
  return { primary: best.primary, hex: best.hex, isBlack: best.primary === 'Black' };
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

const MATERIAL_WORDS: Record<MaterialKey, string[]> = {
  cashmere: ['cashmere', 'cachemire', 'kaschmir', 'cachemira', 'cashemere', 'kashmir', 'カシミヤ', 'カシミア', '羊绒', '캐시미어'],
  alpaca: ['alpaca', 'alpaga', 'alpaka', 'アルパカ', '羊驼毛', '알파카'],
  camel_hair: ['camel hair', 'camelhair', 'camel-hair', 'poil de chameau', 'kamelhaar', 'pelo di cammello', 'pelo de camello', 'ラクダ毛', '骆驼毛', '낙타털'],
  vicuna: ['vicuna', 'vicuña', 'vigogne', 'vikunja', 'vigogna', 'vicugna', 'vikuna','ビクーニャ', '维库纳', '비쿠냐'],
  yak: ['yak', 'yack', 'yakwolle', 'yak wool', 'ヤク', '牦牛绒', '야크'],
  guanaco: ['guanaco', 'guanako', 'guanaque', 'グアナコ', '原驼'],
  qiviut: ['qiviut', 'qiviuk', 'muskox', 'musk ox', 'boeuf musqué', 'bœuf musqué', 'moschusochse', 'bue muschiato'],
  llama: ['llama', 'lama', 'lamawolle', 'lana di lama', 'laine de lama', 'ラマ', '美洲驼'],
  // One word in most languages ("35% Mohair 65% pura lana" on a Moessmer mill label).
  mohair: ['kid mohair', 'mohair', 'モヘア', '马海毛', '安哥拉山羊毛', '모헤어'],
  wool: ['wool', 'laine', 'wolle', 'lana', 'merino', 'ウール', '羊毛', '울'],
  silk: ['silk', 'soie', 'seide', 'seta', 'シルク', '丝绸', '실크'],
};

const MATERIAL_PATTERNS = Object.fromEntries(
  Object.entries(MATERIAL_WORDS).map(([key, words]) => {
    const alternatives = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]*')).join('|');
    // Latin words must start at a word boundary ("Atlanta" is not "lana").
    // Short words also need an end boundary ("Lamarthe" is not lama, "Yakuza" not yak).
    const end = key === 'yak' || key === 'llama' ? '(?![\\p{Script=Latin}])' : '';
    const bounded = `(?<![\\p{Script=Latin}])(?:${alternatives})${end}`;
    return [key, {
      // "70% cashmere", "70 % virgin wool"
      prefix: new RegExp(`(\\d{1,3})\\s*%\\s*(?:[\\p{L}-]+\\s+){0,2}?${bounded}`, 'giu'),
      // "cashmere 70%", "Cashmere: 70 %"
      suffix: new RegExp(`${bounded}[\\s:]*(\\d{1,3})\\s*%`, 'giu'),
      mention: new RegExp(bounded, 'iu'),
    }];
  }),
) as Record<MaterialKey, { prefix: RegExp; suffix: RegExp; mention: RegExp }>;

/**
 * Returns explicit percentages where stated, MATERIAL_PRESENT_UNKNOWN (-1) when
 * the fibre is only mentioned, and omits fibres that are not mentioned.
 * A text uses one composition style; mixing "70% wool" and "wool 30%" parsers
 * on "70% wool 30% cashmere" would read wool as 30, so pick the style first.
 */
export function extractMaterials(text: string): Partial<Record<MaterialKey, number>> {
  if (!text) return {};
  // "Super Vigugna" (also written "super vigogna") is a classic Italian WOOL
  // cloth name, not vicuña: dozens of 150 € Valstar/Dolphin coats carry it.
  text = text.replace(/super[\s-]*vig[uo]g?n[ay]|vigugna/giu, 'wool');
  // Prefix style ("70% wool") when the first percentage comes before the first fibre word.
  const firstPct = text.search(/\d{1,3}\s*%/);
  const fibreIndexes = MATERIAL_KEYS.map(key => text.search(MATERIAL_PATTERNS[key].mention)).filter(index => index >= 0);
  const prefixStyle = firstPct >= 0 && (fibreIndexes.length === 0 || firstPct < Math.min(...fibreIndexes));
  const result: Partial<Record<MaterialKey, number>> = {};
  for (const key of MATERIAL_KEYS) {
    const { prefix, suffix, mention } = MATERIAL_PATTERNS[key];
    const percentages = [...text.matchAll(prefixStyle ? prefix : suffix)]
      .map(match => Number(match[1]))
      .filter(value => value > 0 && value <= 100);
    if (percentages.length > 0) result[key] = Math.max(...percentages);
    else if (mention.test(text)) result[key] = MATERIAL_PRESENT_UNKNOWN;
  }
  return result;
}

export function hasTargetMaterial(materials: Partial<Record<MaterialKey, number>>): boolean {
  return TARGET_MATERIALS.some(key => (materials[key] ?? 0) !== 0);
}

// ---------------------------------------------------------------------------
// Brand
// ---------------------------------------------------------------------------

/** "MAX MARA" and "Max Mara" are the same brand; all-caps names get title case. */
export function normaliseBrand(brand: string | null | undefined): string | null {
  const value = (brand || '').replace(/\s+/g, ' ').trim();
  if (value.length < 2) return null;
  if (value === value.toUpperCase() && /[A-Z]{3,}/.test(value)) {
    return value.toLowerCase().replace(/(^|[\s\-'&.])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase());
  }
  return value;
}

// ---------------------------------------------------------------------------
// Garment type
// ---------------------------------------------------------------------------

const COAT_WORDS = /(?<![\p{L}])(?:over)?coats?(?![\p{L}])|topcoat|overcoat|greatcoat|chesterfield|ulster|polo coat|pea ?coat|peacoat|duffle|duffel|trench|parka|cape(?![\p{L}])|loden|manteau|mantel|cappotto|cappottino|abrigo|paletot|pardessus|caban|redingote|cabanjacke/iu;
const NOT_COAT_WORDS = /sneakers?|shoes?|boots?|loafers?|chuck taylor|bapesta|(?<![\p{L}])pins?(?![\p{L}])|matches|(?<![\p{L}])caps?(?![\p{L}])|gift set|keychain|key ?ring|scarf|scarves|stole|shawl|beanie|hat(?![\p{L}])|gloves?|sweaters?|jumper|pullover|cardigan|knit(?:wear)?(?![\p{L}])|hoodie|sweatshirt|sweatpants|trousers|pants|jeans|shorts|skirt|dress(?![\p{L}])|shirt|t-shirt|tee(?![\p{L}])|polo shirt|blazer|suit(?![\p{L}])|waistcoat|vest(?![\p{L}])|gilet|bag(?![\p{L}])|wallet|belt(?![\p{L}])|blanket|throw|socks|poncho|bracelet|necklace|ring(?![\p{L}])|sunglasses|watch(?![\p{L}])|crew ?neck|turtleneck|(?<![\p{L}])pull(?![\p{L}])|maglione|maglia|écharpe|echarpe|sciarpa|foulard|bonnet|chapeau|gants|handschuhe|mütze|figur(?:ine)?|edelstein|amethy?st|schmuck|bijou|stoffe?(?![\p{L}])|coupon|tissu|fabric|yarn|wolle zum|garn(?![\p{L}])/iu;

/**
 * true = clearly a coat, false = clearly something else, null = can't tell
 * from the title (the AI pass on the detail page decides later).
 * "Coat" wins over accessory words ("coat with detachable scarf").
 * A plain "jacket" is not a long coat, but "car coat jacket" is.
 */
// ---------------------------------------------------------------------------
// Fur collar / fur lining
// ---------------------------------------------------------------------------

/** Most specific first; 'fur' is the generic fallback. "Fox Brothers" is a cloth mill. */
const FUR_KINDS: [string, string][] = [
  ['mink', 'mink|vison|nerz|visone|visón'],
  ['sable', 'zibeline|zobel|zibellino|sable(?=\\s*(?:fur|collar|lined|lining))|russian sable'],
  ['fox', 'fox(?!\\s*bro)|renard|fuchs|volpe'],
  ['beaver', 'beaver|castor(?!\\p{L})|biber|castoro'],
  ['astrakhan', 'astra[ck]h?an|persianer|karakul|breitschwanz|persian lamb|agnello persiano'],
  ['chinchilla', 'chinchilla'],
  ['otter', 'otter|loutre|lontra'],
  ['nutria', 'nutria|ragondin'],
  ['marten', 'marten|martre|marder|faina'],
  ['lynx', 'lynx|luchs|lince'],
  ['raccoon', 'raccoon|raton laveur|waschbär|procione'],
  ['coyote', 'coyote'],
  ['muskrat', 'muskrat|musquash|rat musqué|bisam'],
  ['rabbit', 'rabbit|lapin|kaninchen|coniglio'],
  ['shearling', 'shearling|sheepskin|lammfell|montone|peau de mouton|mouton(?!\\p{L})'],
  ['fur', 'fur(?:red)?(?!\\p{L})|fourrure|pelz|pelliccia|fell(?=kragen|futter)'],
];
const FUR_ANY = FUR_KINDS.map(([, words]) => words).join('|');
const COLLAR = 'collars?|(?<!\\p{L})col(?!\\p{L})|kragen|collo|cuello|colletto';
const LINING = 'lin(?:ed|ing)|doubl[ée]e?|doublure|gefüttert|futter|foderat[oa]|fodera|forrad[oa]|inside|intérieur|interieur|innen|interno';
const near = (a: string, b: string) => new RegExp(`(?:${a})[^.,;!\\n]{0,25}?(?:${b})|(?:${b})[^.,;!\\n]{0,25}?(?:${a})`, 'iu');
const FUR_COLLAR = near(FUR_ANY, COLLAR);
const FUR_LINING = near(FUR_ANY, LINING);
const FAUX_FUR = /faux|fausse|fake|synth|kunstpelz|kunstfell|ecopelliccia|eco[\s-]?fur|imitation|vegan/iu;

export interface FurFacts {
  collar: boolean;
  lining: boolean;
  /** mink, fox, astrakhan…; 'faux' for imitation; 'fur' when the kind isn't named. */
  kind: string | null;
}

/** Fur on the collar or inside the coat, from the listing text. */
export function detectFur(text: string): FurFacts {
  if (!text) return { collar: false, lining: false, kind: null };
  const collar = FUR_COLLAR.test(text);
  const lining = FUR_LINING.test(text);
  if (!collar && !lining) return { collar, lining, kind: null };
  const kind = FAUX_FUR.test(text)
    ? 'faux'
    : FUR_KINDS.find(([, words]) => new RegExp(`(?:${words})`, 'iu').test(text))?.[0] ?? 'fur';
  return { collar, lining, kind };
}

const FABRIC_WORDS =/(?<![\p{L}])(?:\p{L}*stoffe?|tissus?|coupons?|fabrics?|cloth|yardage|tessut[oi]|stoffa|scampol[oi]|métrage|metraggio)(?![\p{L}])|\d+(?:[.,]\d+)?\s*(?:mètres?|metres?|meters?|meter|yards?|yds?)(?![\p{L}])/iu;
const GARMENT_WORDS = /(?<![\p{L}])(?:over)?coats?(?![\p{L}])|topcoat|manteau(?![\p{L}])|mantel(?![\p{L}])|cappotto(?![\p{L}])|jacket|veste|sakko|jacke(?![\p{L}])|blazer|anzug(?![\p{L}])|suit(?![\p{L}])/iu;

/**
 * A cloth length for a tailor ("Vikunja Stoff 3 m", "coupon tissu vigogne"),
 * not a made garment. "Mantelstoff" (coat cloth) is cloth; "manteau en
 * tissu" is a coat.
 */
export function isFabric(title: string): boolean {
  if (!title || !FABRIC_WORDS.test(title)) return false;
  const rest = title.replace(/coat(?:ing)?\s+(?:fabric|cloth)|(?:fabric|cloth)\s+for\s+(?:a\s+)?(?:coat|suit|jacket)s?|cloth\s+coat/giu, m => (/^cloth\s+coat$/i.test(m) ? 'coat' : ''));
  return !GARMENT_WORDS.test(rest);
}

const BOOK_TOKENS = new Set([
  'buch', 'bücher', 'buecher', 'book', 'books', 'ebook', 'roman', 'romane', 'novel', 'novels',
  'novelle', 'hardcover', 'softcover', 'hörbuch', 'hoerbuch', 'audiobuch', 'bestseller', 'isbn',
]);

/**
 * A book (or other media) whose title merely talks about coats —
 * "Männer in Kamelhaar-Mänteln – Elke Heidenreich – Hardcover" is a book
 * about camel-hair coats, not a coat. German compounds with "-buch" inside
 * count (Taschenbuch, Pixibuch, Taschenbuchsammlung); words merely starting
 * with "buch" do not ("Bucherer" watches, "Buchse" socket, "Romania").
 */
export function isBookTitle(title: string): boolean {
  if (!title) return false;
  const tokens = title.toLowerCase().split(/[^\p{L}]+/iu).filter(Boolean);
  return tokens.some(token =>
    BOOK_TOKENS.has(token) || token.startsWith('isbn') || (token.includes('buch') && !token.startsWith('buch')));
}

const SUIT_WORDS = /(?<![\p{L}])(?:suits?(?![\p{L}])|anzug|completo|traje|set[-\s]?up|two[-\s]?piece|three[-\s]?piece|smoking|tuxedo)(?![\p{L}])|(?<![\p{L}])costume(?![\p{L}])/iu;

/**
 * A (men's) suit listing: a suit/tuxedo title, not a lone shirt, trousers,
 * jacket-only accessory or tie. Jacket-only titles that say "suit jacket"
 * count as suits for now (sellers file separates under suits); trousers-only
 * and shirt-only titles do not.
 */
export function classifySuit(title: string): boolean | null {
  if (!title) return null;
  if (isBookTitle(title)) return false;
  if (!SUIT_WORDS.test(title)) return null;
  // Lone trousers ("suit trousers") are not a suit, even though they say suit.
  if (/(?<![\p{L}])(?:trousers|pants|hose|pantaloni|pantalon)(?![\p{L}])/iu.test(title)
    && !/(?:suit|anzug|completo|traje)[\s-]*(?:jacket|coat|sakko|giacca|veste|chaqueta)|two[-\s]?piece|three[-\s]?piece|set[-\s]?up|completo|anzug|traje/iu.test(title)) return false;
  return true;
}

/**
 * The L/R/S length suffix of a tailoring size, when stated adjacent to a
 * number: "42L", "52 Long", "Gr. 52 lang", "44R". Letter sizes alone
 * ("Size L") are NOT a length suffix.
 */
export function parseLengthSuffix(text: string): 'L' | 'R' | 'S' | null {
  if (!text) return null;
  const numeric = text.match(/(?<![\d.])(?:3[6-9]|4[0-9]|5[0-9]|6[0-4])\s?(long|lang|longitud|l|r|s)(?![\p{L}\d])/iu);
  if (!numeric) return null;
  const suffix = numeric[1].toLowerCase();
  return suffix === 'l' || suffix === 'long' || suffix === 'lang' || suffix === 'longitud' ? 'L' : suffix === 'r' ? 'R' : 'S';
}

export function classifyCoat(title: string): boolean | null {
  if (!title) return null;
  if (isBookTitle(title)) return false;
  // "Sport coat" and "suit coat" are tailored jackets, not overcoats.
  if (/sport[\s-]*coat|suit[\s-]*coat|coatigan|coat[\s-]*hanger/iu.test(title) && !/overcoat|topcoat/iu.test(title)) return false;
  if (COAT_WORDS.test(title)) return true;
  if (NOT_COAT_WORDS.test(title) || /(?<![\p{L}])jackets?(?![\p{L}])/iu.test(title)) return false;
  // German / French / Italian non-coats ("Strickjacke", "Weste", "Sakko", "veste", "giacca").
  if (/jacke(?![\p{L}])|(?<![\p{L}])(?:weste|gilet|gillet|sakko|anzug|pullover|schal|hose|veste|blouson|giacca|gilè)(?![\p{L}])/iu.test(title)) return false;
  return null;
}

// ---------------------------------------------------------------------------
// Gender and cut
// ---------------------------------------------------------------------------

export type Gender = 'men' | 'women' | 'unisex';
export type Cut = 'short' | 'long';

/** Brands that only make womenswear (as far as resale listings go). */
const WOMEN_ONLY_BRANDS = [
  'max mara', 'maxmara', "'s max mara", 's max mara', 'weekend max mara', 'max mara atelier', 'max mara studio', 'sportmax',
  'marina rinaldi', 'marella', 'max & co', 'max&co', 'pennyblack', 'chloé', 'chloe', 'see by chloé', 'isabel marant étoile',
  'isabel marant etoile', 'sézane', 'sezane', 'ganni', 'toteme', 'totême', 'khaite', 'escada', 'reformation', 'self-portrait',
  'zimmermann', 'ulla johnson', 'lisa yang', 'lafayette 148', 'st. john', 'st john', 'akris', 'fabiana filippi', 'aritzia',
  'cinzia rocca', 'eileen fisher', 'talbots', 'ann taylor', 'j.jill', 'chico\'s', 'white house black market', 'anne klein',
  'kate spade', 'diane von furstenberg', 'dvf', 'tory burch', 'by malene birger', 'samsøe & samsøe women', 'agnona donna',
  'ted baker london women', 'lac demure', 'loulou studio', 'joseph women', 'the frankie shop', 'mango woman',
  'gerard darel', 'gérard darel', 'maje', 'ba&sh', 'bash paris', 'claudie pierlot', 'comptoir des cotonniers', 'vanessa bruno',
  'paule ka', 'kookai', 'kookaï', 'hobbs', 'karen millen', 'l.k. bennett', 'lk bennett', 'me+em', '& other stories',
  'des petits hauts', 'ines de la fressange', 'rouje', 'sessùn', 'sessun', 'twinset', 'twin-set', 'liu jo', 'pinko',
  'elisabetta franchi', 'patrizia pepe', 'alberta ferretti', 'blumarine', 'marc cain', 'gerry weber', 'betty barclay',
  'basler', 'windsor women', 'luisa cerano', 'riani', 'taifun', 'dorothee schumacher',
];

const WOMEN_WORDS = /(?<![\p{L}])(?:women'?s?|womens|woman'?s?|wmns|ladies|lady'?s|female|femme|donna|damen|mujer|her(?![\p{L}]))(?![\p{L}])/iu;
const MEN_WORDS = /(?<![\p{L}])(?:men'?s?|mens|man'?s|male|homme|uomo|herren|hombre|gentlemen'?s?)(?![\p{L}])/iu;

/**
 * Who the listing is for. The platform URL is the strongest signal
 * (Vestiaire: /men-clothing/ vs /women-clothing/), then words in the title,
 * then women-only brands. null = unknown.
 */
// ---------------------------------------------------------------------------
// Style: closure and belt
// ---------------------------------------------------------------------------

export type Closure = 'double' | 'single';

const DOUBLE_BREASTED = /double[\s-]?breasted|(?<![\p{L}])DB(?![\p{L}])|zweireihig|doppelreihig|doppio[\s-]?petto|doppiopetto|cruzad[oa]|crois[ée]e?(?![\p{L}])|dubbelknäppt|(?<![\p{L}])(?:6|six)[\s-]?(?:x|by)[\s-]?(?:2|3|two|three)(?![\p{L}])|polo[\s-]?coat|ulster|british[\s-]?warm|reefer/iu;
const SINGLE_BREASTED = /single[\s-]?breasted|(?<![\p{L}])SB(?![\p{L}])|einreihig|mono[\s-]?petto|monopetto|simple[\s-]?boutonnage|fly[\s-]?front|covered[\s-]?(?:placket|buttons)|verdeckte[\s-]?knopfleiste|balmacaan|raglan[\s-]?coat/iu;
const BELTED = /belted|(?<![\p{L}])belt(?![\p{L}])|with[\s-]?(?:a[\s-]?)?belt|ceintur(?:e|é)|gürtel|guertel|gegürtet|con[\s-]cintura|cinturato|cinturón|wrap[\s-]?coat|robe[\s-]?coat|trench/iu;
const BELT_MISSING = /(?:no|without|missing|sans|ohne|senza|sin)\s+(?:the\s+|la\s+|den\s+)?(?:belt|ceinture|gürtel|cintura|cinturón)|belt\s+(?:missing|not\s+included)/iu;

/** Double- or single-breasted from the listing text, null if it doesn't say (or says both). */
export function detectClosure(text: string): Closure | null {
  const double = DOUBLE_BREASTED.test(text);
  const single = SINGLE_BREASTED.test(text);
  if (double === single) return null;
  return double ? 'double' : 'single';
}

/** true when the text says the coat has a belt; null when it doesn't say. */
export function detectBelted(text: string): boolean | null {
  if (BELT_MISSING.test(text)) return false;
  return BELTED.test(text) ? true : null;
}

/** True when the brand only makes womenswear (Max Mara, Sportmax, Akris…). */
export function isWomenOnlyBrand(brand: string | null | undefined): boolean {
  const value = ` ${(brand || '').toLowerCase().replace(/\s+/g, ' ').trim()} `;
  return value.trim().length > 1 && WOMEN_ONLY_BRANDS.some(name => value === ` ${name} ` || value.startsWith(` ${name} `));
}

export function detectGender(title: string, url = '', brand: string | null = null): Gender | null {
  // A women-only brand wins over everything, including a seller's "men's" or a
  // men's section: those brands make no menswear, so the listing is mislabelled.
  if (isWomenOnlyBrand(brand)) return 'women';
  if (/\/women[-_]?(?:clothing|swear)?\b|\/womenswear\//i.test(url)) return 'women';
  if (/\/men-clothing\/|\/menswear\//i.test(url)) return 'men';
  const text = `${title} ${brand || ''}`;
  // German compounds: "Herrenmantel" / "Damenmantel", "Herren-Kaschmirmantel".
  const women = WOMEN_WORDS.test(text) || /(?<![\p{L}])damen[\p{L}-]/iu.test(text);
  const men = MEN_WORDS.test(text) || /(?<![\p{L}])herren[\p{L}-]/iu.test(text);
  if (women && !men) return 'women';
  if (men && !women) return 'men';
  if (men && women) return 'unisex';
  const brandText = ` ${(brand || '').toLowerCase()} ${title.toLowerCase()} `;
  if (WOMEN_ONLY_BRANDS.some(name => brandText.includes(` ${name} `) || brandText.startsWith(` ${name}`))) return 'women';
  return null;
}

const SHORT_CUT = /pea[\s-]?coat|peacoat|caban(?:jacke)?|car[\s-]?coat|bomber|puffer|down jacket|blouson|cropped|(?<![\p{L}])short(?![\p{L}])|hip[\s-]length|waist[\s-]length|thigh[\s-]length|duffle|duffel|field coat|barn coat|shacket|shirt[\s-]?jacket|kurz|corto|courte?(?![\p{L}])/iu;
const LONG_CUT = /longline|long[\s-]?line|(?<![\p{L}])long(?![\p{L}])|maxi|full[\s-]length|ankle[\s-]length|floor[\s-]length|calf[\s-]length|lungo|lunga|longue|(?<![\p{L}])lang(?![\p{L}])|greatcoat|great coat|ulster/iu;

/**
 * Original 1990s Polo Sport grails (Stadium / P-Wing / Snow Beach) measure
 * ~93 cm — under the 95 cm short hide — but are among the most sought-after
 * resale pieces in the category (docs/ralph-lauren-mens-identification.md
 * §7.3). Title words alone must never file them as "short". Mirrored by the
 * title exception in the short-cut condition in utils/search.ts.
 */
export const GRAIL_SHORT_EXCEPTION = /\bstadium\b|p[\s-]?wing|snow[\s-]?beach/iu;

export function isGrailShortException(title: string | null | undefined): boolean {
  return Boolean(title && GRAIL_SHORT_EXCEPTION.test(title));
}

/**
 * Coat length class from words in the title. A coat you want at 120 cm is
 * never a pea coat, bomber or puffer. "short" wins over "long" ("short
 * puffer with long sleeves"), except when the title explicitly says long-line.
 */
export function detectCut(title: string): Cut | null {
  if (!title) return null;
  const long = LONG_CUT.test(title);
  const short = SHORT_CUT.test(title);
  if (isGrailShortException(title)) return long ? 'long' : null;
  if (short && !/longline|long[\s-]?line|full[\s-]length|maxi/iu.test(title)) return 'short';
  if (long) return 'long';
  return null;
}

/** Maps a measured length to a cut, given the minimum the owner wants. */
export function cutFromLength(lengthCm: number | null, minLengthCm = 120): Cut | null {
  if (lengthCm === null || !Number.isFinite(lengthCm)) return null;
  if (lengthCm < 95) return 'short';
  if (lengthCm >= minLengthCm - 5) return 'long';
  return null;
}

// ---------------------------------------------------------------------------
// Size and length
// ---------------------------------------------------------------------------

/** "42L", "44R", "Sz 40 L" → EU "52", "54", "50". */
export function parseUsSuitSize(text: string): string | null {
  const match = text.match(/(?<![\d.])(3[6-9]|4[0-8])\s?(S|R|L|XL|T)(?![\p{L}\d])/u);
  return match ? validEuSize(String(Number(match[1]) + 10)) : null;
}

export function validEuSize(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const text = String(value).trim();
  const range = text.match(/\b(\d{2})\s*[-–/]\s*(\d{2})\b/);
  if (range) {
    const lower = Number(range[1]);
    const upper = Number(range[2]);
    return lower >= 44 && upper <= 64 && lower <= upper && upper - lower <= 4 ? `${lower}-${upper}` : null;
  }
  const single = text.match(/\b(\d{2})\b/);
  if (!single) return null;
  const size = Number(single[1]);
  return size >= 44 && size <= 64 ? String(size) : null;
}

const LETTER_TO_EU: Record<string, string> = { XS: '44', S: '46', M: '48', L: '50', XL: '52', XXL: '54', '2XL': '54', XXXL: '56', '3XL': '56' };

/**
 * Explicit EU/IT/FR/DE sizes only ("Size 52", "IT 52", "52 EU", "EU 50-52").
 * Bare numbers are ignored because they are often US chest sizes (42) or
 * model years. Letter sizes map to the usual menswear EU equivalent.
 */
export function parseExplicitEuSize(text: string): string | null {
  if (!text) return null;
  // US/UK tailoring sizes ("42L", "Sz 44R"): chest inches + 10 = EU size. Checked
  // first so "Size 44L" is not read as EU 44.
  const suit = parseUsSuitSize(text);
  if (suit) return suit;
  const labelled = text.match(/\b(?:size|taille|taglia|gr(?:ö|oe?)(?:ss|ß)e|gr\.?|eu|it|fr|de)\s*[:.#-]?\s*(?:eu\s*|it\s*)?(\d{2}(?:\s*[-–/]\s*\d{2})?)\b/i)
    || text.match(/\b(\d{2}(?:\s*[-–/]\s*\d{2})?)\s*(?:eu|it|fr|de)\b/i);
  const fromNumber = validEuSize(labelled?.[1]);
  if (fromNumber) return fromNumber;
  // Vinted-style "XL / 52"
  const slashed = validEuSize(text.match(/\b(?:XXXL|3XL|XXL|2XL|XL|XS|S|M|L)\s*\/\s*(\d{2})\b/i)?.[1]);
  if (slashed) return slashed;
  const letter = text.match(/(?<![\p{L}])(?:size|taille|taglia|gr(?:ö|oe?)(?:ss|ß)e|gr\.)\s*[:.]?\s*(XXXL|3XL|XXL|2XL|XL|XS|S|M|L)(?![\p{L}\d])/iu)?.[1]?.toUpperCase();
  return letter ? LETTER_TO_EU[letter] ?? null : null;
}

/**
 * Parses a dedicated size field from a listing card ("52", "XL", "IT 52",
 * "L / 50 · Very good"). Unlike titles, a bare number here is a size.
 */
export function parseSizeField(text: string | null | undefined): string | null {
  if (!text) return null;
  const head = text.split('·')[0].trim();
  const explicit = parseExplicitEuSize(head);
  if (explicit) return explicit;
  const bare = validEuSize(head.match(/^(?:eu|it|fr)?\s*(\d{2}(?:\s*[-–/]\s*\d{2})?)\b/i)?.[1]);
  if (bare) return bare;
  const letter = head.match(/^(XXXL|3XL|XXL|2XL|XL|XS|S|M|L)\b/i)?.[1]?.toUpperCase();
  return letter ? LETTER_TO_EU[letter] ?? null : null;
}

export function validLength(value: unknown): number | null {
  const length = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(length) && length >= 60 && length <= 200 ? Math.round(length * 10) / 10 : null;
}

/** Explicit garment length only ("Length: 118 cm", "back length 46 in"). */
export function parseExplicitLength(text: string): number | null {
  if (!text) return null;
  const match = text.match(/(?:back\s*length|body\s*length|total\s*length|length|länge|gesamtlänge|longueur|lunghezza|largo)\s*[:.-]?\s*(?:approx\.?\s*|ca\.?\s*)?(\d{2,3}(?:[.,]\d+)?)\s*(cm|centimetres?|centimeters?|inches|inch|in\.?|")/i)
    || text.match(/\b(\d{2,3}(?:[.,]\d+)?)\s*(cm|centimetres?|centimeters?)\s*(?:back\s*)?(?:length|long|lang)\b/i);
  if (!match) return null;
  const value = Number(match[1].replace(',', '.'));
  const unit = match[2].toLowerCase();
  return validLength(/^(?:in|inch|inches|")/.test(unit) ? value * 2.54 : value);
}

/** Does an EU size (single "52" or range "50-52") include the target size? */
export function sizeIncludes(sizeEu: string | null | undefined, target: number): boolean {
  if (!sizeEu || !Number.isFinite(target)) return false;
  const range = sizeEu.match(/^(\d{2})-(\d{2})$/);
  if (range) return Number(range[1]) <= target && target <= Number(range[2]);
  return Number(sizeEu) === target;
}
