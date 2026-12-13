import { describe, expect, it } from 'vitest';
import { matchesPreferences } from '../src/worker/services/alerts';
import type { Preferences } from '../src/worker/types';

const prefs: Preferences = {
  targetMaterials: ['mohair'],
  excludedColors: ['black'],
  targetSizeEu: '52',
  minLengthCm: 120,
  maxPriceCents: null,
  preferredBrands: [],
  preferredConditions: [],
  notificationsEnabled: true,
};

const row = {
  id: 'vinted:1',
  title: 'Vintage Armani coat',
  brand: 'Giorgio Armani',
  is_coat: 1,
  is_active: 1,
  is_sold: 0,
  gender: 'men',
  cut: 'long',
  is_black: 0,
  color_primary: 'Grey',
  size_eu: '52',
  length_cm: 120,
  price_chf_cents: 10_000,
  material_mohair_pct: 0,
  milano_vice: 0,
};

describe('matchesPreferences with the Milano Vice flag', () => {
  it('matches on the label flag alone, whatever the fibre', () => {
    expect(matchesPreferences({ ...row, milano_vice: 1 }, prefs)).toBe(true);
  });

  it('does not match without a target fibre or the flag', () => {
    expect(matchesPreferences(row, prefs)).toBe(false);
  });

  it('still matches on a target fibre without the flag', () => {
    expect(matchesPreferences({ ...row, material_mohair_pct: 35 }, prefs)).toBe(true);
  });

  it('still requires the target size', () => {
    expect(matchesPreferences({ ...row, milano_vice: 1, size_eu: '46' }, prefs)).toBe(false);
  });
});
