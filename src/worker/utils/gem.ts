/**
 * Hidden-gem scoring: how much more valuable is this listing than its ad
 * claims? The label photos are the truth source — a premium house label
 * and/or fine fibre (vicuña, cashmere…) under a generic, missing or wrong
 * seller brand is the classic mislabeled-ad arbitrage. Pure functions so
 * the label reader, the maintenance backfill and tests share one rule set.
 */

const GENERIC_BRANDS = new Set([
  'vintage', 'other', 'unknown', 'unbranded', 'no brand', 'custom', 'bespoke', 'handmade', 'n/a', 'none',
]);

export function isGenericBrand(brand: string | null | undefined): boolean {
  if (!brand) return true;
  return GENERIC_BRANDS.has(brand.trim().toLowerCase());
}

/** House family for brand comparisons: line variants of one house share a family. */
export function brandFamily(brand: string | null | undefined): string | null {
  if (!brand || isGenericBrand(brand)) return null;
  const value = brand.toLowerCase();
  if (value.includes('armani') || value.includes('borgonuovo')) return 'armani';
  if (value.includes('zegna')) return 'zegna';
  if (value.includes('loro piana')) return 'loro piana';
  if (value.includes('kiton')) return 'kiton';
  if (value.includes('brioni')) return 'brioni';
  if (value.includes('attolini')) return 'attolini';
  if (value.includes('cucinelli')) return 'cucinelli';
  if (value.includes('isaia')) return 'isaia';
  if (value.includes('belvest')) return 'belvest';
  if (value.includes('canali')) return 'canali';
  if (value.includes('saint laurent') || /\byves saint laurent\b|\bysl\b/.test(value)) return 'saint laurent';
  if (value.includes('tom ford')) return 'tom ford';
  if (value.includes('gucci')) return 'gucci';
  if (value.includes('prada')) return 'prada';
  if (value.includes('hermès') || value.includes('hermes')) return 'hermes';
  if (value.includes('burberry')) return 'burberry';
  if (value.includes('ralph lauren')) return 'ralph lauren';
  if (value.includes('hugo boss') || value === 'boss') return 'hugo boss';
  if (value.includes('corneliani')) return 'corneliani';
  return value;
}

/** Premium-tier points for the TRUE brand (from the label, or the seller's when no label). */
function brandTierPoints(brand: string | null | undefined): { points: number; label: string | null } {
  if (!brand || isGenericBrand(brand)) return { points: 0, label: null };
  const value = brand.toLowerCase();
  const tier = (points: number, label: string) => ({ points, label });
  if (value.includes('kiton')) return tier(30, 'Kiton label');
  if (value.includes('brioni')) return tier(30, 'Brioni label');
  if (value.includes('loro piana')) return tier(30, 'Loro Piana label');
  if (value.includes('hermès') || value.includes('hermes')) return tier(30, 'Hermès label');
  if (value.includes('borgonuovo')) return tier(25, 'Borgonuovo 21 (mainline) label');
  if (value.includes('attolini')) return tier(25, 'Cesare Attolini label');
  if (value.includes('tom ford')) return tier(20, 'Tom Ford label');
  if (value.includes('giorgio armani')) return tier(25, 'Giorgio Armani label');
  if (value.includes('zegna')) return tier(20, 'Zegna label');
  if (value.includes('cucinelli')) return tier(20, 'Brunello Cucinelli label');
  if (value.includes('purple label')) return tier(20, 'Ralph Lauren Purple Label');
  if (value.includes('isaia')) return tier(20, 'Isaia label');
  if (value.includes('belvest')) return tier(20, 'Belvest label');
  if (value.includes('canali')) return tier(15, 'Canali label');
  if (value.includes('armani')) return tier(15, 'Armani label');
  if (value.includes('saint laurent')) return tier(15, 'Saint Laurent label');
  if (value.includes('gucci')) return tier(15, 'Gucci label');
  if (value.includes('prada')) return tier(15, 'Prada label');
  if (value.includes('corneliani')) return tier(15, 'Corneliani label');
  if (value.includes('burberry')) return tier(10, 'Burberry label');
  if (value.includes('ralph lauren')) return tier(8, 'Ralph Lauren label');
  if (value.includes('hugo boss')) return tier(5, 'Hugo Boss label');
  return { points: 0, label: null };
}

const FIBRE_POINTS: Array<[string, number, string]> = [
  ['vicuna', 40, 'vicuña'],
  ['cashmere', 25, 'cashmere'],
  ['alpaca', 20, 'alpaca'],
  ['guanaco', 20, 'guanaco'],
  ['qiviut', 20, 'qiviut'],
  ['yak', 20, 'yak'],
  ['camel_hair', 15, 'camel hair'],
  ['mohair', 10, 'mohair'],
];

/** Score at/above which a listing surfaces under the hidden_gem style filter. */
export const HIDDEN_GEM_MIN = 50;

export interface HiddenGemInput {
  /** Brand as the seller/platform stated it (before label correction). */
  sellerBrand: string | null;
  /** Brand transcribed from a photographed label only. */
  trueBrand: string | null;
  hiddenFibre?: boolean;
  /** Material percentages by key (vicuna, cashmere, …); >0 present, -1 mentioned. */
  materials: Record<string, number>;
  sizeEu?: string | null;
}

export function scoreHiddenGem(input: HiddenGemInput): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;

  if (!input.trueBrand && !input.hiddenFibre) return { score: 0, reasons };
  const tier = brandTierPoints(input.trueBrand);
  score += tier.points;
  if (tier.label) reasons.push(tier.label);

  // The arbitrage itself: premium truth under a generic/missing/wrong claim.
  const sellerGeneric = isGenericBrand(input.sellerBrand);
  const sellerFamily = brandFamily(input.sellerBrand);
  const trueFamily = brandFamily(input.trueBrand);
  if (tier.points >= 15 && sellerGeneric && input.trueBrand) {
    score += 30;
    reasons.push('seller brand generic/missing — label reveals the house');
  } else if (tier.points >= 15 && sellerFamily && trueFamily && sellerFamily !== trueFamily) {
    score += 20;
    reasons.push('seller brand contradicts the label');
  }

  // Fine fibres count by their best one (a vicuña coat is the gem; stacks don't compound).
  let fibreBest = 0;
  for (const [key, points, label] of FIBRE_POINTS) {
    if (Number(input.materials[key] ?? 0) !== 0) {
      reasons.push(`${label} fibre`);
      fibreBest = Math.max(fibreBest, points);
    }
  }
  score += fibreBest;

  if (input.sizeEu) score += 5;

  const discrepancy = input.hiddenFibre || (tier.points >= 15 && (sellerGeneric || sellerFamily !== trueFamily));
  if (input.hiddenFibre) {
    score = Math.max(score, HIDDEN_GEM_MIN);
    reasons.push('photographed fibre missing from the listing');
  }
  return { score: Math.min(score, discrepancy ? 100 : HIDDEN_GEM_MIN - 1), reasons };
}
