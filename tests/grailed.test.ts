import { describe, expect, it } from 'vitest';
import { parseListingCard } from '../src/worker/services/scraper';

const grailed = { id: 'grailed', name: 'Grailed', base_url: 'https://www.grailed.com', search_url_template: '', selector_config: null };

// Card markup as rendered on 03.12.2026 (CSS-module hashes in class names).
const card = {
  html: '<a href="/listings/113197616-todd-snyder-pink-cashmere-coat" class="Ok0BZq_link"><div class="Ok0BZq_listingCoverPhoto"><img alt="Todd Snyder Pink cashmere coat" src="https://media-assets.grailed.com/prd/listing/temp/56df?"></div><div class="Ok0BZq_details"><div class="Ok0BZq_designerAndSize"><p class="Vs3Gha_text lQD-lW_smallTitle Ok0BZq_designer">Todd Snyder</p><p class="Vs3Gha_text lQD-lW_smallTitle Ok0BZq_size">m</p></div><span class="Vs3Gha_text D8gXWa_footnote Ok0BZq_title">Pink cashmere coat</span></div></a><div class="Ok0BZq_priceAndHeart"><div class="_34waEa_root"><span class="zdA3fW_root _34waEa_onSale" data-testid="Current">$360</span><span class="zdA3fW_root _34waEa_original" data-testid="Original">$450</span></div></div>',
  text: '',
  attributes: [{ name: 'class', value: 'Ok0BZq_root GLxJ8a_feedItem' }],
};

describe('parseListingCard (Grailed)', () => {
  it('reads the hashed-class card layout', () => {
    expect(parseListingCard(card, grailed)).toMatchObject({
      url: 'https://www.grailed.com/listings/113197616-todd-snyder-pink-cashmere-coat',
      title: 'Todd Snyder Pink cashmere coat',
      brand: 'Todd Snyder',
      sizeField: 'm',
      priceText: '$360',
      originalPriceText: '$450',
    });
  });

  it('does not repeat the designer already in the title', () => {
    const html = card.html.replace('>Pink cashmere coat<', '>Todd Snyder Pink cashmere coat<');
    expect(parseListingCard({ ...card, html }, grailed)?.title).toBe('Todd Snyder Pink cashmere coat');
  });

  it('still reads the older UserItem_* layout', () => {
    const old = {
      html: '<a href="/listings/112345678-kiton-cashmere-overcoat"><p class="UserItem_designer__abc">Kiton</p><p class="UserItem_size__d1">52</p><p class="UserItem_title__e2">Cashmere overcoat</p><span data-testid="Current">$900</span></a>',
      text: '',
      attributes: [],
    };
    expect(parseListingCard(old, grailed)).toMatchObject({ title: 'Kiton Cashmere overcoat', sizeField: '52', priceText: '$900' });
  });
});
