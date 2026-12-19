-- Hand-checked public listings, 18 December. No seller identifiers or personal
-- ticket inscriptions. Keep the other houses out of the Armani counts.
ALTER TABLE shop_finds ADD COLUMN maker_id TEXT;

-- Same campaign cover, garment photos and five matching measurements.
UPDATE shop_finds SET links = json_insert(links, '$[#]', json_object(
  'label', 'Same set on Grailed · USD 890',
  'url', 'https://www.grailed.com/listings/98915485-giorgio-armani-2012-giorgio-armani-black-label-suit-size-52-42'
)), checked_on = '2026-12-18' WHERE id = 4 AND url = 'https://www.ebay.com/itm/198808349218';

INSERT INTO shop_finds (id, maker_id, market, category, status, name, url, currency, price_cents,
  size_evidence, jacket_cm, trousers_cm, offer, notes, checked_on) VALUES
  (75, NULL, 'US', 'other', 'listed', 'MANI · virgin wool DB two-piece', 'https://www.ebay.com/itm/407429569131', 'USD', 18000,
    'Seller 40R · trousers 33 × 35', NULL, NULL, 'Buy now · also at auction',
    'MANI label in photo 2. The photographs show an overlapping front and trousers. The displayed auction price was USD 100. Ask for jacket back, shoulders and chest before relying on the 40R.', '2026-12-18'),
  (76, NULL, 'US', 'other', 'listed', 'MANI · grey plaid DB two-piece', 'https://www.ebay.com/itm/407435983475', 'USD', 39999,
    'Seller 40R · trousers 32 × 29', NULL, NULL, 'Listed · offers accepted',
    'The first photo shows two rows of buttons and matching trousers. A separate view shows the pleats. The short stated inseam merits a hem check.', '2026-12-18'),
  (77, NULL, 'US', 'other', 'listed', 'MANI · olive hopsack DB two-piece', 'https://www.ebay.com/itm/820493963813', 'USD', 23967,
    'Seller 44R · trousers 39 × 30', '80 / 53.3 / 61 / 61', '49.5 / 76.2 / —', 'Listed · pre-owned',
    'MANI label and both pieces pictured. Approximate conversions from seller inches. The shoulders and chest are generous even compared with many 42 Long listings.', '2026-12-18'),
  (78, NULL, NULL, 'other', 'listed', 'Emporio Armani · dark grey textured wool DB', 'https://www.grailed.com/listings/107416293-emporio-armani-emporio-armani-textured-wool-suit-set', 'USD', 109000,
    'Hangtag 48 · seller M', NULL, NULL, 'New · check availability',
    'The gallery shows the four-button double-breasted jacket, trousers and a 48 hangtag. The seller requests an inventory check. No garment measurements verified.', '2026-12-18'),
  (79, NULL, NULL, 'single', 'listed', 'Emporio Armani · measured black two-piece', 'https://www.grailed.com/listings/101688743-emporio-armani-emporio-armani-men-s-black-2-pieces-made-in-italy-suit', 'USD', 26500,
    'Seller 54 · platform 44R', '83 / 46 / 54 / 64', '42 / 82 / 110', 'Listed · gently used',
    'The first two photos show matching trousers and a single row of three buttons. Useful comparison for long backs: check how the seller measured the length.', '2026-12-18'),
  (80, NULL, NULL, 'single', 'listed', 'MANI · black chalk stripe two-piece', 'https://www.grailed.com/listings/107683282-giorgio-armani-mani-by-giorgio-armani-black-chalk-stripe-2pc-suit-44s', 'USD', 12600,
    'Seller reports 42R ticket · listed as 44S', NULL, NULL, 'Listed · used',
    'Filed under Giorgio Armani. The description names MANI and specifies a single-breasted one-button jacket with cuffed trousers. The seller estimates a shorter fit than the stated label.', '2026-12-18'),

  (81, 'caruso', 'US', 'new52', 'listed', 'Caruso · Aida grey wool DB', 'https://www.ebay.com/itm/287369248823', 'USD', 187499,
    'Ticket 52 / 8R · seller 42R', '74.3 / 47.6 / 54.6 / 64.1', '47 / 95.9 / —', 'Listed · new with tags',
    'Photos show a six-button double-breasted jacket, trousers, Caruso and Aida labels, and 52 on the production ticket. The asking price excludes any conditional coupon.', '2026-12-18'),
  (82, 'caruso', 'US', 'uncertain', 'listed', 'Caruso · grey peak-lapel DB two-piece', 'https://www.ebay.com/itm/178257179128', 'USD', 42500,
    'Title 40R and IT 52 · conflicting', '76.2 / 44.5 / 50.8 / 63.5', '44.5 / 78.7 / —', 'Listed · pre-owned',
    'Both pieces and a Caruso label are visible. The listing mixes US 40R with IT 52 and gives 34 and 35 for the waist. The measurement card suggests a short back. Check the tape before relying on the size.', '2026-12-18'),
  (83, 'kiton', 'US', 'uncertain', 'listed', 'Kiton Custom · pinstripe DB', 'https://www.ebay.com/itm/257783888435', 'USD', 160000,
    'Ticket 52 · seller 42, waist 38', '80 / 48.3 / 55.9 / 66', '~48.3 / — / —', 'Listed · pre-owned',
    'The gallery shows the double-breasted front, Kiton Custom for Bergdorf Goodman and a 52 ticket. The seller lists two pieces, but the five photos do not establish matching trousers.', '2026-12-18'),
  (84, 'rubinacci', 'US', 'single', 'listed', 'Rubinacci · London House navy suit', 'https://www.ebay.com/itm/377736688387', 'USD', 79999,
    'Title 42R · description estimates 45R', '78.7 / 48.3 / 57.2 / 62.9', '~45.7 / 76.2 / —', 'Listed · pre-owned',
    'A useful vintage label example: LH, London House and Napoli on the inner ticket. The front is single-breasted. The seller advertises two pairs of trousers. Verify the actual cut of this bespoke garment.', '2026-12-18'),
  (85, 'piombo', 'US', 'uncertain', 'listed', 'MP Massimo Piombo · striped DB two-piece', 'https://www.ebay.com/itm/133373772149', 'USD', 59900,
    'Title 44 and 42 · listing field 42', '72.4 / 47 / 57.2 / 64.8', '48.3 / — / —', 'Listed · new with tags',
    'Photos show a double-breasted front, MP Massimo Piombo label and striped trousers. The seller attributes manufacture to Kiton. The back measures only 28.5 inches below the collar. Check the production ticket.', '2026-12-18'),
  (86, 'isaia', 'US', 'single', 'listed', 'Isaia Napoli · dark grey pinstripe Long', 'https://www.ebay.com/itm/267872815228', 'USD', 29546,
    'Seller 42L · trousers 34 × 30', '85.1 / 48.3 / 55.9 / 66', '~43.2 / 76.2 / 110.5', 'Listed · offers accepted',
    'The seller specifies a single-breasted wool two-piece and Long jacket. The asking price excludes any conditional coupon. Check the jacket back length.', '2026-12-18'),
  (87, 'kiton', 'US', 'single', 'listed', 'Kiton · navy stripe Long', 'https://www.ebay.com/itm/940159156455', 'USD', 114988,
    'Seller 52L / 42L · trousers 34 × 32', '82.6 / 48.3 / 53.3 / 64.1', '~43.2 / 83.2 / —', 'Listed · offers accepted',
    'The title explicitly gives Long and the listing specifies a single-breasted two-piece. The description gives 32.75 inches inseam. The seller flags shorter sleeves and a narrow waist.', '2026-12-18'),
  (88, 'boglioli', 'IT', 'single', 'listed', 'Boglioli · blue wool suit', 'https://www.vestiairecollective.com/men-clothing/suits/boglioli/blue-wool-boglioli-suit-74993895.shtml', 'CHF', 57500,
    'Seller IT 52', NULL, NULL, 'Listed · very good',
    'The seller describes a wool suit with cuffed trousers. The cover shows a single-breasted jacket. No measured back length established.', '2026-12-18'),
  (89, 'boglioli', 'IT', 'jacket', 'listed', 'Boglioli · black virgin wool jacket', 'https://www.vestiairecollective.com/men-clothing/suits/boglioli/black-wool-boglioli-suit-70756291.shtml', 'CHF', 12100,
    'Seller IT 52', NULL, NULL, 'Listed · very good',
    'Filed under suits, but the description offers a jacket and the cover shows only that piece. No matching trousers established.', '2026-12-18'),
  (90, 'isaia', 'US', 'single', 'listed', 'Isaia Napoli · grey shadow stripe', 'https://www.vestiairecollective.com/men-clothing/suits/isaia/grey-wool-isaia-suit-74629227.shtml', 'CHF', 191800,
    'Seller IT 52', NULL, NULL, 'Listed · very good',
    'Jacket and trousers together in the cover photo. The seller describes a two-button wool two-piece with notch lapels. No Long designation verified.', '2026-12-18');
