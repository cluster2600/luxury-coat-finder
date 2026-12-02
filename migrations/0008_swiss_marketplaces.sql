-- Swiss marketplaces: no customs or import VAT for a buyer in Switzerland. Prices in CHF.
-- Card selectors verified with Browser Run on 02.12.2026.
INSERT OR REPLACE INTO platforms (id, name, display_name, base_url, search_url_template, logo_url, is_active, scrape_priority, rate_limit_rpm, requires_browser, selector_config)
VALUES
('ricardo', 'ricardo', 'Ricardo', 'https://www.ricardo.ch', 'https://www.ricardo.ch/de/s/{query}', NULL, 1, 1, 12, 1,
  '{"productCard":"a[href*=\"/de/a/\"]"}'),
('tutti', 'tutti', 'tutti.ch', 'https://www.tutti.ch', 'https://www.tutti.ch/de/q/suche?query={query}', NULL, 1, 2, 8, 1,
  '{"productCard":"div[data-private-srp-listing-item-id]"}');
