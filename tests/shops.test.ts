import { expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { load } from 'cheerio';
import { Directory } from '../frontend/src/pages/Shops';
import { openLocal } from '../scripts/local/db.mjs';
import { priorityNames, tailors } from '../src/tailors';
import { shopsRoute } from '../src/worker/routes/shops';
import { inseamGroup } from '../frontend/src/utils/inseam';
import type { ShopDirectory } from '../frontend/src/types';

it('opens exactly the finds counted on shop and tailor cards, even when other notes mention their names', async () => {
  const env = openLocal(':memory:');
  try {
    const directory: ShopDirectory = (await (await shopsRoute.request('/', {}, env)).json()).data;
    const page = (location: string) => load(renderToStaticMarkup(
      createElement(StaticRouter, { location }, createElement(Directory, directory)),
    ));
    for (const source of ['Giorgio Armani Switzerland', 'Vinted Italia', 'Kiton']) {
      const shop = directory.shops.find(s => s.name === source);
      const maker = tailors.find(t => t.name === source);
      const expected = directory.finds.filter(f => shop ? f.shop_id === shop.id : f.maker_id === maker!.id);
      expect(expected.length).toBeGreaterThan(0);
      const $ = page(shop ? '/shops' : '/shops?view=tailors');
      const link = $('li').filter((_, li) => $(li).find('h2').text().trim() === source)
        .find('a').filter((_, a) => /finds?$/.test($(a).text()));
      expect(link.text()).toMatch(new RegExp('^' + expected.length + ' '));
      const results = page(link.attr('href')!);
      expect(results('li h2 a').map((_, a) => results(a).attr('href')).get()).toEqual(expected.map(f => f.url));
    }
  } finally {
    env.db.close();
  }
});

it('uses only the finished inside leg for the 33 inch filter', () => {
  expect(inseamGroup('— / 83.82 / —')).toBe('33');
  expect(inseamGroup('83.82 / 76.2 / 83.82')).toBe('shorter');
  expect(inseamGroup('42 / 83.8 / 106')).toBe('shorter');
  expect(inseamGroup('42 / 84 / 106')).toBe('longer');
  expect(inseamGroup('42 / ~83.82 / —')).toBe('estimate');
  expect(inseamGroup('42 / 83–84 / —')).toBe('estimate');
  expect(inseamGroup('42 / 81.28 vs 83.82 / —')).toBe('conflict');
  for (const value of [null, 'W33 × L33 stated', '42 / — / 108', '42 / 83.82', '42 / 83.82? / 108']) {
    expect(inseamGroup(value)).toBe('unknown');
  }
});

it('serves the migrated public directory without mixing closed, disputed or partial sets into the 52 shortlist', async () => {
  const env = openLocal(':memory:');
  try {
    const response = await shopsRoute.request('/', {}, env);
    expect(response.status).toBe(200);
    const { shops, finds } = (await response.json() as { data: ShopDirectory }).data;
    expect(shops.find(s => s.name === 'Kleidermann Retromode')).toMatchObject({ country: 'CH', online: 1 });
    expect(shops.find(s => s.name === 'Armani at FoxTown')).toMatchObject({ kind: 'outlet', online: 0 });

    expect(new Set(tailors.map(m => m.id)).size).toBe(tailors.length);
    expect(new Set(tailors.map(m => m.country)).size).toBeGreaterThanOrEqual(25);
    for (const m of tailors) expect(new URL(m.source).protocol).toBe('https:');
    const houseFinds = finds.filter(f => f.maker_id);
    const makerIds = new Set(tailors.map(m => m.id));
    for (const f of houseFinds) expect(makerIds.has(f.maker_id!)).toBe(true);
    const italian = houseFinds.filter(f => f.id >= 81 && f.id <= 90);
    for (const f of italian) expect(priorityNames).toContain(f.maker_id);
    for (const id of ['caruso', 'kiton', 'rubinacci', 'isaia', 'boglioli', 'piombo']) {
      expect(italian.some(f => f.maker_id === id)).toBe(true);
    }
    const resale = houseFinds.filter(f => f.offer.startsWith('Resale set'));
    expect(resale.length).toBeGreaterThanOrEqual(138);
    const withPhotos = finds.filter(f => f.photo_url);
    expect(withPhotos.length).toBeGreaterThanOrEqual(173);
    expect(new Set(withPhotos.map(f => f.photo_url)).size).toBe(withPhotos.length);
    for (const f of [...resale, ...finds.filter(f => f.category === 'resale52')]) {
      expect(f.photo_url, f.url).toMatch(/^https:\/\//);
    }
    expect(resale.find(f => f.url.endsWith('/137982888423'))).toMatchObject({
      photo_url: 'https://i.ebayimg.com/images/g/KVQAAeSwzexrEPdZ/s-l500.jpg', size_evidence: 'Ticket 42L',
    });
    expect(resale.find(f => f.id === 97)?.photo_rotation).toBe(-90);
    expect(resale.find(f => f.id === 148)?.photo_rotation).toBe(180);
    const stated = resale.filter(f => inseamGroup(f.trousers_cm) === '33');
    expect(stated.map(f => f.id).sort((a, b) => a - b)).toEqual([
      308, 309, 310, 311, 312, 313, 314, 315, 320, 321, 322, 323, 324, 325,
    ]);
    expect(stated.filter(f => f.size_evidence.startsWith('Ticket '))).toHaveLength(10);
    expect(stated.filter(f => f.category === 'single')).toHaveLength(12);
    expect(stated.find(f => f.url.endsWith('/202984514936'))).toMatchObject({
      maker_id: 'chester-barrie', size_evidence: 'Seller 42', category: 'uncertain', trousers_cm: '45.7 / 83.82 / —',
    });
    expect(stated.find(f => f.url.endsWith('/267834669350'))).toMatchObject({
      maker_id: 'hickey-freeman', size_evidence: 'Ticket 42 XLG · Extra Long', category: 'resale52',
    });
    expect(stated.find(f => f.url.endsWith('/237204470950'))?.notes).toContain('sleeve holes');
    expect(finds.find(f => f.url.endsWith('/4434818272'))).toMatchObject({
      maker_id: null, category: 'single', trousers_cm: '43.2 / 77.47 / —',
    });
    for (const [id, group] of [[5, '33'], [91, 'shorter'], [102, 'estimate'], [114, 'estimate'],
      [151, 'longer'], [155, 'conflict'], [190, 'unknown'], [209, 'shorter'], [210, 'unknown'],
      [326, 'estimate'], [327, 'unknown'], [328, 'estimate'], [329, 'estimate'], [330, 'conflict'],
      [331, 'conflict'], [332, 'unknown'], [333, 'estimate'], [334, 'conflict'], [335, 'conflict'],
      [336, 'conflict'], [345, 'unknown'], [348, 'shorter'], [350, 'shorter']] as const) {
      expect(inseamGroup(finds.find(f => f.id === id)!.trousers_cm), String(id)).toBe(group);
    }
    expect(resale.find(f => f.id === 102)?.links.some(link => link.url.endsWith('/237207865877'))).toBe(true);
    expect(new Set(resale.map(f => f.maker_id)).size).toBeGreaterThanOrEqual(23);
    const double = houseFinds.filter(f => f.category === 'resale52' && f.status === 'listed');
    expect(double.length).toBeGreaterThanOrEqual(16);
    for (const f of double) {
      expect(f.offer).toMatch(/^Resale set/);
      expect(f.size_evidence).toMatch(/^Ticket (?:52|42)/);
    }
    expect(resale.filter(f => f.size_evidence.startsWith('Ticket ')).length).toBeGreaterThanOrEqual(78);
    expect(houseFinds.filter(f => f.offer.startsWith('Size estimate')).length).toBeGreaterThanOrEqual(43);
    expect(houseFinds.find(f => f.url.endsWith('/820482350720'))?.category).toBe('uncertain');
    expect(houseFinds.find(f => f.url.endsWith('/257783888435'))?.category).toBe('uncertain');
    expect(houseFinds.find(f => f.url.endsWith('/137938760618'))).toMatchObject({
      maker_id: 'a-caraceni', category: 'uncertain', jacket_cm: '— / 49 / 56 / 60',
    });
    expect(double.find(f => f.id === 82)?.size_evidence).toContain('52/8C');
    expect(double.find(f => f.url.endsWith('/11093533372'))?.links.some(l => l.url.includes('74638121'))).toBe(true);
    expect(double.filter(f => f.size_evidence.includes('52L')).map(f => f.url)).toEqual(expect.arrayContaining([
      'https://www.ebay.com/itm/940124930924', 'https://www.ebay.com/itm/147708169686', 'https://www.ebay.com/itm/188984233881',
    ]));
    expect(finds.find(f => f.id === 85)).toMatchObject({ category: 'other', size_evidence: 'Ticket 54' });
    expect(finds.find(f => f.url.includes('70887630'))?.jacket_cm).toBe('— / 48 / 54 / 62');
    expect(finds.find(f => f.url.endsWith('/11029878817'))).toMatchObject({ maker_id: null, category: 'single' });
    expect(finds.find(f => f.id === 4)?.links.some(l => l.url.includes('98915485'))).toBe(true);
    expect(finds.filter(f => !f.maker_id && f.category === 'resale52' && f.status === 'listed')).toHaveLength(9);
    expect(finds.find(f => f.url.endsWith('/10853031645'))).toMatchObject({ maker_id: 'boglioli', size_evidence: 'Ticket 52L' });
    expect(finds.find(f => f.url.endsWith('/bespoke-db-linen-suit-1'))?.jacket_cm).toBe('83.8 / 47 / 53.3 / —');
    expect(finds.find(f => f.id === 85)?.jacket_cm).toBe('72.4 / 47 / 57.2 / 64.8');
    const swiss = shops.filter(s => s.country === 'CH' && s.kind === 'resale');
    expect(swiss.length).toBeGreaterThanOrEqual(63);
    expect(swiss.find(s => s.name === 'Caritas Vaud')?.notes).toContain('Rue du Tunnel 9');
    expect(swiss.find(s => s.name === 'Ateapic')?.notes).toContain('Terreaux 12');
    expect(swiss.find(s => s.name === 'Rue des Trends')?.links.some(l => l.url.endsWith('/ensemble-2'))).toBe(true);
    expect(swiss.filter(s => s.online).length).toBeGreaterThanOrEqual(28);
    const countries = 'AD AL AM AT AZ BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GE GR HR HU IE IS IT KZ LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM TR UA VA XK'.split(' ');
    const jurisdictions = ['AX', 'FO', 'GG', 'GI', 'IM', 'JE'];
    for (const code of [...countries, ...jurisdictions]) {
      const local = shops.filter(s => s.country === code);
      if (code === 'VA') {
        expect(local).toContainEqual(expect.objectContaining({ online: 0, name: expect.stringContaining('restricted') }));
      } else {
        expect(local.some(s => s.online), code).toBe(true);
        expect(local.some(s => s.kind === 'market' || s.kind === 'resale'), code).toBe(true);
      }
    }
    const uk = shops.filter(s => s.country === 'GB');
    for (const nation of ['England', 'Scotland', 'Wales', 'Northern Ireland']) {
      expect(uk.some(s => s.location.includes(nation)), nation).toBe(true);
    }
    expect(shops.find(s => s.name === 'The Harlequin')).toMatchObject({ country: 'IE', kind: 'resale', online: 1 });
    expect(finds.filter(f => [2, 3, 11].includes(f.id) && f.shop === 'Vinted UK' && f.country === 'GB')).toHaveLength(3);
    expect(env.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);

    for (const entries of [shops, finds]) {
      const urls = entries.flatMap(entry => [entry.url, ...entry.links.map(link => link.url)]);
      expect(new Set(urls).size).toBe(urls.length);
      for (const url of urls) expect(new URL(url).protocol).toBe('https:');
    }

    const shortlist = finds.filter(f => f.category === 'resale52' && f.status === 'listed');
    expect(shortlist.find(f => f.url.endsWith('/10973277378'))).toMatchObject({ price_cents: 24750, currency: 'USD' });
    const crepe = shortlist.find(f => f.url.endsWith('/11227770926'));
    expect(crepe?.links.map(link => link.url)).toEqual(expect.arrayContaining([
      expect.stringContaining('128252939244'), expect.stringContaining('75084988'),
    ]));
    expect(shortlist.find(f => f.url.includes('55741719'))?.country).toBe('LU');
    expect(shortlist.find(f => f.url.includes('2345201206324'))).toMatchObject({
      country: 'JP', price_cents: 14366000, currency: 'JPY', jacket_cm: '78 / 45 / 52 / 66',
    });
    expect(shortlist.find(f => f.url.endsWith('m29430992480'))?.trousers_cm).toBe('47.6 / 76 / 107');
    expect(finds.filter(f => f.shop === 'Oskelly' && f.category === 'new52')).toHaveLength(2);
    expect(finds.find(f => f.url.endsWith('397896975577'))?.category).toBe('uncertain');
    expect(finds.find(f => f.url.endsWith('m73346611353'))?.category).toBe('uncertain');
    expect(finds.find(f => f.url.endsWith('m20566738805'))?.status).toBe('sold');
    expect(finds.find(f => f.url.includes('10598792001'))?.category).toBe('single');
    expect(finds.find(f => f.url.includes('2282043255'))).toMatchObject({ country: 'IE', category: 'jacket' });
    expect(finds.find(f => f.url.endsWith('/397022135195'))?.category).toBe('conflict');
    expect(finds.find(f => f.url.endsWith('669301334.htm'))).toMatchObject({ country: 'IT', shop: 'Subito', category: 'jacket' });
    expect(finds.find(f => f.url.endsWith('7141591183'))).toMatchObject({ country: 'CZ', status: 'ended' });
    expect((await shopsRoute.request('/', { method: 'POST' }, env)).status).toBe(404);
  } finally {
    env.db.close();
  }
});
