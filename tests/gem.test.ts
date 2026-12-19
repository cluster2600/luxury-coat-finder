import { describe, expect, it } from 'vitest';
import { brandFamily, isGenericBrand, scoreHiddenGem } from '../src/worker/utils/gem';

describe('brandFamily', () => {
  it('groups line variants of one house', () => {
    expect(brandFamily('Giorgio Armani')).toBe('armani');
    expect(brandFamily('Armani Collezioni')).toBe('armani');
    expect(brandFamily('Emporio Armani')).toBe('armani');
    expect(brandFamily('Giorgio Armani/A Milano Borgonuovo 21')).toBe('armani');
    expect(brandFamily('Mani by Giorgio Armani')).toBe('armani');
    expect(brandFamily('Ermenegildo Zegna')).toBe('zegna');
    expect(brandFamily('Zegna')).toBe('zegna');
  });

  it('treats generic seller brands as no claim', () => {
    expect(isGenericBrand(null)).toBe(true);
    expect(isGenericBrand('Vintage')).toBe(true);
    expect(isGenericBrand('Other')).toBe(true);
    expect(isGenericBrand('Kiton')).toBe(false);
    expect(brandFamily('Vintage')).toBeNull();
  });
});

describe('scoreHiddenGem', () => {
  it('scores a premium label under a generic seller brand as a hidden gem', () => {
    const gem = scoreHiddenGem({
      sellerBrand: 'Vintage',
      trueBrand: 'Kiton',
      materials: { cashmere: 100 },
      sizeEu: '52',
    });
    expect(gem.score).toBe(90); // 30 tier + 30 generic bonus + 25 cashmere + 5 size
  });

  it('scores a wrong specific brand below a generic miss but still flags it', () => {
    const gem = scoreHiddenGem({
      sellerBrand: 'Hugo Boss',
      trueBrand: 'Giorgio Armani',
      materials: { wool: 100 },
      sizeEu: '52',
    });
    expect(gem.score).toBe(50); // 25 tier + 20 contradiction + 5 size
    expect(gem.reasons).toContain('seller brand contradicts the label');
  });

  it('does not inflate same-house refinements', () => {
    const gem = scoreHiddenGem({
      sellerBrand: 'Armani',
      trueBrand: 'Armani Collezioni',
      materials: { wool: 100 },
      sizeEu: '52',
    });
    expect(gem.score).toBe(20); // 15 tier + 5 size, no contradiction bonus
  });

  it('counts only the best fine fibre and caps honestly advertised pieces below the badge', () => {
    const piece = {
      sellerBrand: 'Brioni',
      trueBrand: 'Brioni',
      materials: { vicuna: 100, cashmere: -1 },
      sizeEu: null,
    };
    expect(scoreHiddenGem(piece).score).toBe(49);
    expect(scoreHiddenGem({ ...piece, hiddenFibre: true }).score).toBe(70); // 30 tier + 40 vicuña, no stack
  });

  it('gives near-zero to an honestly labeled mid-market piece', () => {
    const gem = scoreHiddenGem({
      sellerBrand: 'Hugo Boss',
      trueBrand: 'Hugo Boss',
      materials: { wool: 100 },
      sizeEu: '52',
    });
    expect(gem.score).toBe(10); // 5 tier + 5 size
  });
});
