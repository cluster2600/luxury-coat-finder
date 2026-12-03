import { describe, expect, it } from 'vitest';
import { detectBelted, detectClosure } from '../src/worker/utils/parse';
import { buildSearchQuery } from '../src/worker/utils/search';
import { parseStyleAnswer } from '../src/worker/services/style';

describe('detectClosure', () => {
  it.each([
    ['Double-breasted cashmere overcoat', 'double'],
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
});

describe('parseStyleAnswer', () => {
  it('reads the model JSON', () => {
    expect(parseStyleAnswer('{"closure":"double","belted":false,"confidence":0.9}')).toEqual({ closure: 'double', belted: false, confidence: 0.9 });
    expect(parseStyleAnswer('nonsense')).toBeNull();
  });
});
