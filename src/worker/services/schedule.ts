import { priorityNames, tailors } from '../../tailors';

/** Vinted men's Coats section (Men > Clothing > Outerwear > Coats). */
export const VINTED_COATS_CATEGORY_TEMPLATE = 'https://www.vinted.com/catalog/2051-coats?search_text={query}';
/** Category pages walked by every scheduled run (newest listings refresh). */
export const VINTED_CATEGORY_INCREMENTAL_PAGES = 3;

/** Platforms whose search pages the scheduled run covers (working card selectors). */
export const SCHEDULED_PLATFORMS = ['vestiaire', 'grailed', 'vinted', 'ricardo', 'tutti'];

/** Swiss marketplaces are searched in German and French, the languages sellers write in. */
export const PLATFORM_QUERIES: Record<string, string[]> = {
  ricardo: ['kaschmir mantel herren', 'kamelhaar mantel', 'alpaka mantel herren', 'manteau cachemire homme', 'vikunja mantel', 'manteau vigogne', 'vicuna mantel'],
  tutti: ['kaschmir mantel herren', 'kamelhaar mantel', 'alpaka mantel', 'manteau cachemire homme', 'vikunja mantel', 'manteau vigogne', 'vicuna mantel'],
};

/**
 * Vicuña is rare: besides the material searches, the houses that cut vicuña
 * coats are searched by name on every platform without a per-platform list.
 */
export const VICUNA_QUERIES = ['vicuna', 'vicuna overcoat', 'loro piana vicuna', 'kiton vicuna', 'zegna vicuna', 'brioni vicuna', 'cesare attolini vicuna'];

/**
 * Hidden vicuña: sellers who don't know what they have list it as a plain
 * wool or vintage coat. These searches bring such coats in so their labels
 * get read; the label check then flags the vicuña.
 */
/**
 * More listings: sellers often name the house and the cut, not the fibre.
 * The coat section and the parsers then sort out size, length and material.
 */
export const HOUSE_QUERIES = ['loro piana coat', 'kiton coat', 'brioni coat', 'zegna coat', 'brunello cucinelli coat', 'cesare attolini coat', 'isaia coat', 'belvest coat', 'canali coat', 'agnona coat', 'chesterfield coat', 'camel overcoat', 'ulster coat'];

export const HIDDEN_VICUNA_QUERIES = ['vintage wool overcoat', 'bespoke overcoat', 'tailor made overcoat', 'vintage camel overcoat', 'vintage brown overcoat'];

/**
 * Mohair was invisible before: no material column, no queries. Vintage Italian
 * sellers name the cloth (often a Moessmer mill label: "35% Mohair 65% pura
 * lana"), not the fibre searches above.
 */
export const MOHAIR_QUERIES = ['mohair coat', 'mohair overcoat', 'long mohair coat'];

/**
 * Exact-first hunt after a sold "Giorgio Armani vintage mohair, Made in Italy"
 * coat with a "G. Armani exclusive for MILANO VICE" label: Armani + mohair
 * first, then the house and the mill by name, then same-style substitutes.
 */
export const ARMANI_QUERIES = [
  'giorgio armani mohair coat',
  'armani mohair coat',
  'armani vintage coat',
  'giorgio armani coat',
  'moessmer mohair coat',
  'milano vice armani coat',
  // Sub-lines × fibres × cuts that produced the 2026-12-14 hunt's finds
  // (docs/armani-hunt-2026-12-14.md): sellers name the line and cut, proxies
  // like "emporio armani coat" surface stock the house-name queries miss.
  'emporio armani coat',
  'emporio armani overcoat',
  'emporio armani long coat',
  'emporio armani trench coat',
  'armani collezioni coat',
  'armani collezioni overcoat',
  'armani cashmere coat',
  'armani cashmere overcoat',
  'armani camel coat',
  'armani alpaca coat',
  'armani wool coat',
  'armani overcoat',
  'armani long coat',
  'armani trench coat',
  'armani chesterfield coat',
  'giorgio armani long coat',
  'giorgio armani overcoat',
  'giorgio armani trench coat',
  'giorgio armani cashmere coat',
  'giorgio armani vintage 90s coat',
  'borgonuovo 21 coat',
  'borgonuovo armani',
  'mani coat',
];

/**
 * Ralph Lauren men's (docs/ralph-lauren-mens-identification.md §7.4, §8):
 * sub-line × fibre × cut phrases that surface the coats that realise money.
 * "polo coat" is always qualified — bare, it pulls polo shirts, women's
 * coats and any camel coat. Bare "vicuna" is never queried (it is a Lauren
 * colourway name in resale, not the fibre).
 */
export const RALPH_LAUREN_QUERIES = [
  'ralph lauren purple label coat',
  'ralph lauren purple label cashmere coat',
  'ralph lauren purple label overcoat',
  'purple label cashmere coat',
  'purple label coat men',
  'corneliani polo coat',
  'corneliani ralph lauren coat',
  'ralph lauren cashmere coat',
  'ralph lauren cashmere overcoat',
  'ralph lauren camel coat',
  'ralph lauren camel hair coat',
  'ralph lauren wool overcoat',
  'ralph lauren overcoat',
  'ralph lauren long coat',
  'ralph lauren trench coat',
  'ralph lauren chesterfield coat',
  'ralph lauren balmacaan coat',
  'ralph lauren duffle coat',
  'black label ralph lauren coat',
  'ralph lauren black label overcoat',
  'polo by ralph lauren coat',
  'polo by ralph lauren cashmere coat',
  'polo by ralph lauren overcoat',
  'polo ralph lauren coat',
  'polo ralph lauren overcoat',
  'polo coat ralph lauren men',
  'vintage polo ralph lauren coat',
  'polo ralph lauren made in usa coat',
  'ralph lauren made in italy coat',
  'rrl coat',
  'double rl coat',
  'ralph lauren peacoat',
];

/**
 * Searches run inside each platform's men's (coat) section. No size in the
 * query: platforms match "52" as text and drop listings that state the size
 * as "XL" or "42L"; size is filtered and ranked after the detail page is read.
 */
export const SCHEDULED_QUERIES = [
  'cashmere coat',
  'cashmere overcoat',
  'alpaca coat',
  'camel hair coat',
  'vicuna coat',
  'long cashmere coat',
  ...VICUNA_QUERIES,
  ...HIDDEN_VICUNA_QUERIES,
  ...HOUSE_QUERIES,
  ...MOHAIR_QUERIES,
  ...ARMANI_QUERIES,
  ...RALPH_LAUREN_QUERIES,
];

// Vinted sellers write in their own language; vicuña is searched in each,
// and so are the plain wool coats a hidden vicuña would be sold as.
PLATFORM_QUERIES.vinted = [...SCHEDULED_QUERIES, 'manteau vigogne', 'vikunja mantel', 'cappotto vigogna', 'manteau laine vintage homme', 'wollmantel vintage herren', 'cappotto lana vintage uomo', 'manteau sur mesure homme', 'cappotto mohair uomo', 'manteau mohair homme', 'cappotto armani vintage uomo',
  // Armani in each seller language (2026-12-14 hunt: 49 primaries, 334-listing
  // pool). 'giaccone' is Italian sellers' word for a long coat; NL/PL produced
  // primaries the EN/FR queries missed entirely.
  'manteau armani homme', 'manteau long armani', 'armani collezioni manteau',
  'armani mantel herren', 'armani wintermantel', 'armani collezioni mantel', 'armani mantel kaschmir',
  'cappotto lungo armani uomo', 'giaccone armani uomo',
  'abrigo armani hombre', 'armani collezioni abrigo',
  'armani jas heren', 'armani kasjmier jas heren',
  'armani overcoat men', 'emporio armani overcoat men',
  // The "G. Armani exclusive for MILANO VICE" mohair coat (vinted.fr, €103, XL,
  // sold Dec 2026): sellers title it with fibre + cut, never the label — these
  // exact phrases catch a relist, then the photo label read flags it.
  'armani mohair edizione limitata', 'cappotto armani mohair limitata', 'giorgio armani mohair edizione limitata',
  // Ralph Lauren in each seller language (identification guide §7.4: Vinted is
  // weak for Purple coats but surfaces mainline/vintage Polo at low prices).
  'manteau ralph lauren homme', 'ralph lauren manteau long', 'purple label manteau',
  'ralph lauren mantel herren', 'ralph lauren wintermantel',
  'cappotto ralph lauren uomo', 'cappotto lungo ralph lauren',
  'abrigo ralph lauren hombre',
  'ralph lauren jas heren',
  'ralph lauren overcoat men', 'purple label coat men'];
PLATFORM_QUERIES.ricardo.push('wollmantel herren vintage', 'massanfertigung mantel', 'manteau laine homme vintage');
// Vicuña cloth for a tailor (kept apart from coats).
PLATFORM_QUERIES.ricardo.push('loro piana mantel', 'kiton mantel', 'brioni mantel', 'zegna mantel', 'cucinelli mantel', 'herrenmantel kaschmir', 'manteau homme laine cachemire', 'mohair mantel herren');
PLATFORM_QUERIES.tutti.push('loro piana mantel', 'kiton mantel', 'brioni mantel', 'zegna mantel', 'cucinelli mantel', 'herrenmantel kaschmir', 'mohair mantel herren');
PLATFORM_QUERIES.ricardo.push('vikunja stoff', 'tissu vigogne', 'vicuna stoff');
PLATFORM_QUERIES.tutti.push('vikunja stoff', 'tissu vigogne', 'wollmantel herren vintage', 'manteau laine homme');
// Armani by name on the Swiss marketplaces (2026-12-14 hunt: ricardo has 76
// live "Armani Mantel" results but held 1 Armani row, because no Armani
// query ever ran there). "Herren" matters: it surfaces older in-size stock
// buried under page 1 of the plain brand query.
PLATFORM_QUERIES.ricardo.push('armani mantel', 'giorgio armani mantel', 'armani collezioni mantel', 'armani wollmantel', 'armani kaschmir mantel', 'armani herren mantel', 'armani trenchcoat herren', 'armani wintermantel', 'manteau armani', 'manteau armani cachemire', 'manteau long armani');
PLATFORM_QUERIES.tutti.push('armani mantel', 'giorgio armani mantel', 'armani jeans mantel', 'armani kaschmir mantel', 'armani herren mantel', 'manteau armani', 'manteau armani homme');
// Ralph Lauren by name on the Swiss marketplaces (the live DB already holds
// Purple Label cashmere coats on ricardo that no RL query ever ran for).
PLATFORM_QUERIES.ricardo.push('ralph lauren mantel', 'ralph lauren herrenmantel', 'purple label mantel', 'ralph lauren kaschmir mantel', 'ralph lauren trenchcoat herren', 'ralph lauren wintermantel', 'manteau ralph lauren', 'manteau ralph lauren cachemire', 'manteau long ralph lauren');
PLATFORM_QUERIES.tutti.push('ralph lauren mantel', 'ralph lauren herrenmantel', 'purple label mantel', 'ralph lauren kaschmir mantel', 'manteau ralph lauren', 'manteau ralph lauren homme');
/**
 * Suits: the American Gigolo addition (docs/american-gigolo-armani-suits.md).
 * No size in the query (platforms match "52" as text and drop other size
 * labels); the 52-Long filter comes from the parsed size + length suffix
 * after the detail page and label photos are read. Vestiaire and Vinted
 * search their suits sections; the other platforms' shop search is used.
 */
export const SUIT_QUERIES = [
  'giorgio armani suit',
  'emporio armani suit',
  'armani collezioni suit',
  'armani vintage suit',
  'borgonuovo 21 suit',
  'mani armani suit', 'mani suit', 'mani double breasted', 'le collezioni suit',
  'armani double breasted suit',
  'armani unstructured suit',
  // Deliberately brand-free or misspelt: inspect tickets before attributing.
  'vintage double breasted suit', 'italian wool suit', 'armany suit',
];

const swissSuits = ['mani anzug', 'costume mani', 'armani zweireiher', 'armani doppiopetto', 'costume armani croisé'];

// Vinted searches separate regional inventories. Keep these within the
// existing rotation and on the same governor as US searches and details.
const vintedMarkets = new Map([
  ['armani anzug', 'de'], ['completo armani', 'it'], ['costume armani', 'fr'],
  ['traje armani', 'es'], ['mani', 'com'], ['armani doppiopetto', 'it'],
  ['armani croisé', 'fr'], ['mani anzug', 'de'], ['mani giorgio armani', 'it'],
  ['double breasted armani', 'co.uk'],
]);
const vintedOrigins = new Set(Array.from(vintedMarkets.values(), market => `https://www.vinted.${market}`));

export function isVintedOrigin(origin: string) {
  return vintedOrigins.has(origin);
}

export const PLATFORM_SUIT_QUERIES: Record<string, string[]> = {
  ricardo: ['armani anzug', 'giorgio armani anzug', 'armani herrenanzug', 'costume armani', 'complet armani', 'zweireiher anzug', 'costume croisé homme', ...swissSuits],
  tutti: ['armani anzug', 'costume armani', 'complet armani', 'armani herrenanzug', 'zweireiher anzug', 'costume croisé homme', ...swissSuits],
  vinted: [...SUIT_QUERIES, ...vintedMarkets.keys()],
  vestiaire: [...SUIT_QUERIES, 'mani', 'armani doppiopetto', 'costume armani croisé'],
};

export const SUIT_TEMPLATES: Record<string, string> = {
  vestiaire: 'https://www.vestiairecollective.com/men-clothing/suits/?q={query}',
  vinted: 'https://www.vinted.com/catalog/1789-suit-sets?search_text={query}',
};

export function suitTemplate(platform: string, query: string): string | undefined {
  const template = SUIT_TEMPLATES[platform];
  if (platform !== 'vinted') return template;
  const market = vintedMarkets.get(query.trim().toLowerCase()) ?? 'com';
  return template.replace('www.vinted.com', `www.vinted.${market}`);
}

// One slot for priority names and one for other houses, inside the six
// suit searches. Stagger the starting names across the five marketplaces.
const priorityTerms = priorityNames.map(id => id === 'piombo' ? 'massimo piombo' : id);
const otherTerms = ['London House', 'Raffaele Caruso', ...tailors
  .filter(t => !priorityNames.includes(t.id) && t.kind !== 'Trousers')
  .map(t => t.name)];

function houseQuery(platform: string, term: string) {
  if (SUIT_TEMPLATES[platform]) return term.toLowerCase();
  return term.toLowerCase() + (platform === 'ricardo' || platform === 'tutti' ? ' anzug' : ' suit');
}

// Rotate without starving the long tail. Vinted reserves over half the
// 120 possible slots for detail reads, retries, pauses and category pages.
export function scheduledSearches(platform: string, timestamp: number, count = 6) {
  const tick = Math.floor(timestamp / (6 * 3600_000));
  const rotate = (all: string[], slots = count) => Array.from({ length: Math.min(slots, all.length) },
    (_, i) => all[(tick * slots + i) % all.length]);
  const suits = rotate(PLATFORM_SUIT_QUERIES[platform] ?? SUIT_QUERIES, count >= 3 ? count - 2 : count);
  if (count >= 3) {
    const offset = Math.max(0, SCHEDULED_PLATFORMS.indexOf(platform));
    suits.push(houseQuery(platform, priorityTerms[(tick + offset * 2) % priorityTerms.length]),
      houseQuery(platform, otherTerms[(tick + offset * 25) % otherTerms.length]));
  }
  const coats = rotate(PLATFORM_QUERIES[platform] ?? SCHEDULED_QUERIES);
  return suits.flatMap((q, i) => [{ query: q, suit: true }, ...(coats[i] ? [{ query: coats[i], suit: false }] : [])])
    .concat(coats.slice(suits.length).map(query => ({ query, suit: false })));
}
