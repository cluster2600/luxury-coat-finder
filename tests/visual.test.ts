import { describe, expect, it } from 'vitest';
import { cutFromVisual, smallImageUrl, type VisualFacts } from '../src/worker/services/visual-check';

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

describe('smallImageUrl', () => {
  it('requests smaller renditions from known CDNs', () => {
    expect(smallImageUrl('https://images.vestiairecollective.com/images/resized/w=1024,q=75,f=auto,/produit/coat-1.jpg'))
      .toBe('https://images.vestiairecollective.com/images/resized/w=512,q=75,f=auto,/produit/coat-1.jpg');
    expect(smallImageUrl('https://media-assets.grailed.com/prd/listing/temp/abc?')).toBe('https://media-assets.grailed.com/prd/listing/temp/abc?w=512');
  });
});
