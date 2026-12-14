import { describe, expect, it } from 'vitest';
import { cutFromVisual, isBookPhoto, smallImageUrl, type VisualFacts } from '../src/worker/services/visual-check';

const base: VisualFacts = {
  is_coat: true,
  garment_type: 'overcoat',
  length_class: 'below_knee',
  presentation: 'hanger',
  color: 'camel',
  cut_gender: 'men',
  confidence: 0.9,
};

describe('cutFromVisual', () => {
  it('marks hip/thigh-length garments short', () => {
    expect(cutFromVisual({ ...base, length_class: 'hip' })).toBe('short');
    expect(cutFromVisual({ ...base, length_class: 'thigh' })).toBe('short');
  });

  it('treats a confident "not a coat" verdict as short (it was always a jacket)', () => {
    expect(cutFromVisual({ ...base, is_coat: false })).toBe('short');
  });

  it('never marks a coat long: below-knee verdicts were unreliable', () => {
    expect(cutFromVisual({ ...base, length_class: 'below_knee' })).toBeNull();
    expect(cutFromVisual({ ...base, length_class: 'ankle' })).toBeNull();
  });

  it('ignores low-confidence answers and missing facts', () => {
    expect(cutFromVisual({ ...base, length_class: 'hip', confidence: 0.5 })).toBeNull();
    expect(cutFromVisual(null)).toBeNull();
  });
});

describe('isBookPhoto', () => {
  it('detects book and media photos regardless of length confidence', () => {
    // Real verdicts stored for "Männer in Kamelhaar-Mänteln" listings: the
    // model saw the book cover (a man in a camel-hair coat) and returned
    // confidence 0, so the length gate alone let them through.
    expect(isBookPhoto({ ...base, is_coat: false, garment_type: 'book', length_class: null, presentation: 'other', confidence: 0 })).toBe(true);
    expect(isBookPhoto({ ...base, is_coat: false, garment_type: 'book cover', length_class: null, presentation: 'other', confidence: 0 })).toBe(true);
    expect(isBookPhoto({ ...base, garment_type: 'magazine' })).toBe(true);
    expect(isBookPhoto({ ...base, garment_type: 'Buch' })).toBe(true);
  });

  it('does not flag garments', () => {
    expect(isBookPhoto(base)).toBe(false);
    expect(isBookPhoto({ ...base, garment_type: 'trench coat' })).toBe(false);
    expect(isBookPhoto({ ...base, garment_type: null })).toBe(false);
    expect(isBookPhoto(null)).toBe(false);
  });
});

describe('smallImageUrl', () => {
  it('requests smaller renditions from known CDNs', () => {
    expect(smallImageUrl('https://images.vestiairecollective.com/images/resized/w=1024,q=75,f=auto,/produit/coat-1.jpg'))
      .toBe('https://images.vestiairecollective.com/images/resized/w=512,q=75,f=auto,/produit/coat-1.jpg');
    expect(smallImageUrl('https://media-assets.grailed.com/prd/listing/temp/abc?')).toBe('https://media-assets.grailed.com/prd/listing/temp/abc?w=512');
  });
});
