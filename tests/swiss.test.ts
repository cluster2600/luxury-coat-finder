import { describe, expect, it } from 'vitest';
import { parseListingCard, parseRicardoCard } from '../src/worker/services/scraper';

describe('parseRicardoCard (ricardo.ch)', () => {
  it('prefers the buy-now price over the current bid', () => {
    expect(parseRicardoCard('Atelier Torino by Konen München Herren Kaschmirmantel – 50 | Grösse 50 80.00 (1 Gebot) 129.00 Sofort kaufen Heute, 17:17 (6h)'))
      .toMatchObject({ title: 'Atelier Torino by Konen München Herren Kaschmirmantel – 50', priceText: 'CHF 129.00', sizeField: 'Grösse 50' });
  });

  it('reads brand, size and an apostrophe-grouped price, ignoring the Boost badge', () => {
    expect(parseRicardoCard("Boost Loro Piana Giulio Daunenjacke 100% Cashmere Storm System, | Grösse M | Loro Piana 2'900.00 Sofort kaufen oder Preis vorschlagen So, 6 Dez., 17:30"))
      .toEqual({ title: 'Loro Piana Giulio Daunenjacke 100% Cashmere Storm System', brand: 'Loro Piana', priceText: "CHF 2'900.00", sizeField: 'Grösse M' });
  });

  it('finds the size when the card has no "|" separators', () => {
    expect(parseRicardoCard('Atelier Torino by Konen München Herren Kaschmirmantel – 50 Grösse 50 80.00 (1 Gebot) 129.00 Sofort kaufen').sizeField)
      .toBe('Grösse 50');
  });

  it('falls back to the bid on auction-only listings', () => {
    expect(parseRicardoCard('Kamelhaarmantel Herren | Grösse 52 45.00 (3 Gebote) Heute, 20:00').priceText).toBe('CHF 45.00');
  });
});

const platform = (id: string, base: string) => ({ id, name: id, base_url: base, search_url_template: '', selector_config: null });

describe('parseListingCard', () => {
  it('parses a ricardo card into a listing', () => {
    const card = {
      html: '<div><img src="https://ricardostaticfiles.b-cdn.net/icons/boost.svg" alt="Boost"><img src="https://img.ricardostatic.ch/images/abc/t_450/coat" alt="Herren Kaschmirmantel Grösse 52"></div>',
      text: 'Herren Kaschmirmantel Grösse 52 | Grösse 52 | Boss 250.00 Sofort kaufen',
      attributes: [{ name: 'href', value: '/de/a/herren-kaschmirmantel-1335302452/' }],
    };
    const listing = parseListingCard(card, platform('ricardo', 'https://www.ricardo.ch'))!;
    expect(listing).toMatchObject({
      externalId: '1335302452',
      url: 'https://www.ricardo.ch/de/a/herren-kaschmirmantel-1335302452/',
      title: 'Herren Kaschmirmantel Grösse 52',
      brand: 'Boss',
      priceText: 'CHF 250.00',
      sizeField: 'Grösse 52',
      images: ['https://img.ricardostatic.ch/images/abc/t_450/coat'],
    });
  });

  it('skips another site\'s listing shown inside the results', () => {
    const card = {
      html: '<div><a href="https://www.ricardo.ch/de/a/herren-kaschmirmantel-1335302452/"><img alt="Herren Kaschmirmantel" src="x.jpg"></a><h2>Herren Kaschmirmantel</h2></div>',
      text: 'Herren Kaschmirmantel 129.-',
      attributes: [],
    };
    expect(parseListingCard(card, platform('tutti', 'https://www.tutti.ch'))).toBeNull();
  });

  it('parses a tutti card, keeping the description snippet', () => {
    const card = {
      html: '<div><a href="/de/vi/84507401"><img alt="Woll/Kaschmir-Mantel" src="https://c.tutti.ch/thumbnail/1.jpg"></a><h2><a href="/de/vi/84507401"><div>Woll/Kaschmir-Mantel Herren</div></a></h2></div>',
      text: '5 Basel, 4058, Gestern 15:30 Woll/Kaschmir-Mantel Herren Beige, Grösse 52. 70% Wolle 15% Cashmere 15% Angora 35.-',
      attributes: [],
    };
    const listing = parseListingCard(card, platform('tutti', 'https://www.tutti.ch'))!;
    expect(listing).toMatchObject({
      externalId: '84507401',
      title: 'Woll/Kaschmir-Mantel Herren',
      priceText: 'CHF 35',
      sellerLocation: 'Basel',
      sizeField: '52',
    });
    expect(listing.description).toContain('70% Wolle 15% Cashmere');
  });

  it('does not glue description numbers onto a tutti price', () => {
    const html = '<div><a href="/de/vi/84058068"><img alt="Max Mara Mantel" src="https://c.tutti.ch/thumbnail/2.jpg"></a><h2><a href="/de/vi/84058068"><div>Max Mara Mantel</div></a></h2></div>';
    const parse = (text: string) => parseListingCard({ html, text, attributes: [] }, platform('tutti', 'https://www.tutti.ch'))!.priceText;
    expect(parse('3 Zürich, 8001, Heute 09:12 Max Mara Mantel Gr. 34 NP 1600 340.-')).toBe('CHF 340');
    expect(parse('3 Zürich, 8001, Heute 09:12 Max Mara Mantel Kamelhaar 1\'200.-')).toBe("CHF 1'200");
  });
});
