import { describe, expect, it, vi } from 'vitest';
import { BlockedError, ENGINE_ORDER, isTransientBrowserError, withEngines } from '../src/worker/services/scraper';

describe('withEngines', () => {
  it('tries Vinted on the default engine first', async () => {
    expect(ENGINE_ORDER.vinted[0]).toBe('default');
    const visit = vi.fn(async (engine: string) => engine);
    expect(await withEngines('vinted', visit)).toBe('default');
    expect(visit).toHaveBeenCalledTimes(1);
  });

  it('falls back to the other engine on a block page', async () => {
    const visit = vi.fn(async (engine: string) => {
      if (engine === 'kitesurf') throw new BlockedError('You are rate limited');
      return 'ok';
    });
    expect(await withEngines('grailed', visit)).toBe('ok');
    expect(visit.mock.calls.map(call => call[0])).toEqual(['kitesurf', 'default']);
  });

  it('falls back on a crashed browser page', async () => {
    const visit = vi.fn(async (engine: string) => {
      if (engine === 'kitesurf') throw new Error('Browser Rendering HTTP 500: scrape failed: cdp-client: page target crashed');
      return 'ok';
    });
    expect(await withEngines('vestiaire', visit)).toBe('ok');
  });

  it('reports a block only when every engine was blocked', async () => {
    await expect(withEngines('grailed', async () => { throw new BlockedError('blocked'); })).rejects.toBeInstanceOf(BlockedError);
    const mixed = withEngines('grailed', async engine => {
      if (engine === 'kitesurf') throw new BlockedError('blocked');
      throw new Error('Detail page HTTP 502: bad gateway');
    });
    await expect(mixed).rejects.not.toBeInstanceOf(BlockedError);
  });

  it('does not retry real errors (e.g. a bad selector config)', async () => {
    const visit = vi.fn(async () => { throw new Error('Platform x has no product-card selector'); });
    await expect(withEngines('grailed', visit)).rejects.toThrow('no product-card selector');
    expect(visit).toHaveBeenCalledTimes(1);
  });
});

describe('isTransientBrowserError', () => {
  it.each([
    ['Browser Rendering HTTP 500: {"errors":[{"message":"scrape failed"}]}', true],
    ['Detail page HTTP 503: unavailable', true],
    ['Browser returned no detail-page text', true],
    ['Detail page HTTP 404: not found', false],
    ['D1_ERROR: constraint failed', false],
  ])('%s → %s', (message, expected) => {
    expect(isTransientBrowserError(new Error(message))).toBe(expected);
  });
});
