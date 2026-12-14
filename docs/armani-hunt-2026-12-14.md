# Armani coat hunt — 2026-12-14

Fan-out of 7 parallel agents (Vestiaire, Vinted multi-domain, Grailed+Americas,
eBay web, Swiss/DACH, Japan+IT/ES/FR, curated resale) plus a parent-run eBay
Browse API pass (`scripts/ebay-hunt.mjs` via the `openbao-ebay` wrapper,
production keys). Every listing below was deduped against the live DB
(318 Armani rows at hunt start: Grailed 85, Vinted 69, Vestiaire 65,
ricardo 1, tutti 1) and verified on its public page or search index.

**Primary** = men's coat, long or length unstated (≥95 cm if stated),
EU 52/L/XL (or US 42L/R, JP XL/L, KR 105) or unstated, fine fibre or unstated
wool, any colour incl. black. Fields are as stated by the seller — **not**
label-verified. Label photo reading now runs automatically in maintenance
for every live listing (see `src/worker/services/maintenance.ts` 5c''').

## Totals

| Source | New primaries | Notes |
|---|---|---|
| Vinted (9 domains) | 49 detailed (+334-listing pool) | brand-field-only sellers missed by text search |
| Grailed + Poshmark/Mercari US/Depop | 51 listings ≈ 43 unique garments | 8 Grailed pairs are cross-listed duplicates |
| eBay web | 17 | 5 also in the API pool below |
| eBay Browse API (parent run) | 885 candidates (758 men/unmarked) | summary-level fields only; pool, not label-verified |
| Japan + IT/ES/FR | 20 (+~15 Mercari list-only) | only 1 fetch-verified live (Wallapop ES); Yahoo all ended |
| Swiss/DACH | 16 (12 clean + 4 borderline) | Kleinanzeigen strongest; ricardo/tutti had zero Armani queries |
| Vestiaire | 11 (7 verified live + 4 index) | 209 Giorgio + 145 Collezioni men's coats exist category-wide |
| Curated resale | 10 | Bunjang 6, RealReal 3 (snippet-only), Etsy 1 |

≈ **174 new primary listings** (≈165 unique garments) plus the 885-item eBay
API pool. Dead everywhere: `Milano Vice` / `Moessmer` / Armani vicuña as
*text* queries (0 coats on Vestiaire, Grailed, eBay, Vinted) — the Milano
Vice label exists only in photos.

## Vinted — 49 primaries (detail-read †)

- † 1980s mainline double-breasted overcoat, wool/cashmere 75/25, L, £1,295 — https://www.vinted.co.uk/items/11078519954-rare-1980s-mainline-giorgio-armani-double-breasted-overcoat-made-in-italy-wool-cashmere-blend
- † Emporio navy wool/cashmere overcoat, XL, £110 — https://www.vinted.co.uk/items/5137200899-emporio-armani-navy-wool-and-cashmere-blend-overcoat
- † Emporio cashmere/wool navy UK42/L, £215 — https://www.vinted.co.uk/items/11081185245-emporio-armani-mens-cashmere-wool-overcoat-navy-large-uk-42-made-in-italy
- † Emporio wool/cashmere black L, £450 — https://www.vinted.co.uk/items/7308119679-emporio-armani-wool-and-cashmere-overcoat
- † Collezioni grey wool/cashmere long overcoat 42R/XL, $700 — https://www.vinted.com/items/9510447810-armani-collezioni-gray-wool-cashmere-long-overcoat-mens-42r-single-breasted
- † Italian Armani wool/cashmere EU48-52/L, £100 — https://www.vinted.co.uk/items/7844598969-italian-armani-coat-woolcashmere-eu-48-52
- † Giorgio cashmere long coat L, £750; † Emporio L wool/cashmere 45in, £250; † vintage Giorgio cashmere DB XL/42R, $1,500; † Collezioni black cashmere 44REG/XL, $799 — https://www.vinted.co.uk/items/4854098127-giorgio-armani-cashmere-long-coat · https://www.vinted.co.uk/items/10524679984-mens-emporio-armani-coat-l-woolcashmere-90s · https://www.vinted.com/items/10262744039-vintage-giorgio-armani-mens-cashmere-double-breasted-overcoat · https://www.vinted.com/items/10955465591-armani-collezioni-size-44-reg-black-cashmere-overcoat
- † Collezioni long black wool L, £150; † 1980s herringbone DB wool L, £995; † Emporio black pure cashmere L, £200; † navy UK42R/EU52R £160; † Giorgio 100% wool IT52R/L £365; † double-breasted belted 52/L £100; † Emporio chevron long L £95; † Emporio long coat L £99.99 / £100 (×2); † Collezioni black wool/cashmere DB L52R £169.02 — https://www.vinted.co.uk/items/11166419377-armani-collection-long-black-wool-coat · https://www.vinted.co.uk/items/11078124012-rare-archival-1980s-giorgio-armani-mainline-herringbone-double-breasted-overcoat-wool-made-in-italy · https://www.vinted.co.uk/items/8512707929-emporio-armani-black-pure-cashmere-coat · https://www.vinted.co.uk/items/9713082523-armani-ps800-overcoat-dark-navy-menss-uk-42r-eu-52r · https://www.vinted.co.uk/items/10274007039-giorgio-armani-100-wool-coat-size-in-it-52r · https://www.vinted.co.uk/items/5918043763-armani-mens-double-breasted-belted-overcoat-52 · https://www.vinted.co.uk/items/11162409879-emporio-armani-mens-chevron-herringbone-long-coat-knit-size-l · https://www.vinted.co.uk/items/5882047914-emporio-armani-long-coat · https://www.vinted.co.uk/items/7489160616-emporio-armani-long-coat-with-coat-cover · https://www.vinted.co.uk/items/11118340635-armani-collezioni-black-wool-cashmere-double-breasted-overcoat-mens-size-l-52r
- † cappotto lungo lana/cashmere 80/20 Collezioni L €119; † Collezioni charcoal 80/20 XL €350; † Emporio lana e alpaca taglia 54/XL €180; † Emporio Alpaka Gr.52 €165; † Giorgio cashmere Mantel XL €380; † laine/cashmere noir L €320 (brand-field only); † Mantel Wolle/Kaschmir L €300; † oversize Giorgio vintage cashmere XL €1,200 — https://www.vinted.it/items/11216973798-cappotto-lungo-lana-cashmere-armani-collezioni-made-in-italy-blu-scuro-da-uomo-taglia-l · https://www.vinted.nl/items/7351750609-armani-collezioni-overcoat-wool-cashmere-blend-in-charcoal-gray · https://www.vinted.it/items/10761086038-cappotto-emporio-armani-in-lana-e-alpaca · https://www.vinted.de/items/7511022926-emporio-armani-alpaka-mantel-neu-gr-52-l-np-699eur · https://www.vinted.fr/items/5825276130-giorgio-armani-cashmere-mantel · https://www.vinted.nl/items/337397051-manteau-luxe-laine-et-cashmere-noir · https://www.vinted.de/items/9883403878-armani-mantel-wolle-cashmere-mix-braun · https://www.vinted.it/items/10305876076-cappotto-uomo-oversize-giorgio-armani-vintage-cashmere-e-lana-vergine
- Catalog-live (21): Emporio doppiopetto 100% cashmere XL €600 https://www.vinted.fr/items/10585852268-cappotto-doppiopetto-100-cashmere-emporio-armani-originale · Collezioni 100% cashmere L €550 https://www.vinted.nl/items/11136645803-armani-100-cashmere-coat-men-large · puro cashmere blu L €500 https://www.vinted.nl/items/876622486-cappotto-blu-notte-puro-cashmere-di-armani · cappotto lungo lana L €200 https://www.vinted.fr/items/11105738038-cappotto-lungo-uomo-giorgio-armani-in-lana-grigio-scuro · cappotto TG52 €220 https://www.vinted.it/items/10477489880-cappotto-uomo-armani-tg-52 · Herrenmantel Wolle L €260 https://www.vinted.de/items/9938898404-armani-herrenmantel-aus-wolle · Collezioni wool long L €160 https://www.vinted.fr/items/9753201866-armani-collezioni-wool-long-coat · angora/laine long XL €170 https://www.vinted.fr/items/10759636325-magnifique-manteau-long-noir-en-angora-et-laine-armani-collezione · Emporio Wollmantel Gr.52 €250 https://www.vinted.de/items/10372121102-emporio-armani-wollmantel-wintermantel-fischgratmuster-gr-52-top-zustand · Collezioni manteau XL €31 https://www.vinted.be/items/11000666876-manteau-armani-collezioni-xl · Emporio schwarze Wolle L €160 https://www.vinted.nl/items/11199990031-vintage-emporio-armani-zwarte-wollen-mantel-overcoat · Collezioni wool overcoat XL €220 https://www.vinted.nl/items/8993203076-armani-collezioni-wool-overcoat · Armani Jeans wełniany XL 500zł https://www.vinted.pl/items/5311923002-armani-jeans-welniany-plaszcz · Emporio płaszcz L52 140zł https://www.vinted.pl/items/10718256315-plaszcz-meski-elegancki-emporio-armani-vinci-l-52-prazkowany-welniany · Emporio long coat 1990 XL €200 https://www.vinted.fr/items/9557915302-emporio-armani-long-coat-annees-1990-homme-xl · manteau long L €200 https://www.vinted.fr/items/9986084741-manteau-long-armani · cappotto maxi Collezioni L €260 https://www.vinted.it/items/7340449455-cappotto-maxi · vintage 1980 Le Collezioni L €355 https://www.vinted.de/items/11007681133-vintage-1980-giorgio-armani-mantel-le-collezioni-herren · doppiopetto 100% pura lana 52IT €380 https://www.vinted.fr/items/8237617164-cappotto-doppiopetto-giorgio-armani-100-pura-lana-52-it · cappotto grigio Collezioni L €100 https://www.vinted.fr/items/9307933598-cappotto-grigio-giorgio-armani-collezioni-vintage · Le Collezioni XL €125 https://www.vinted.fr/items/2088573081-cappotto-uomo-giorgio-armani-le-collezioni-taglia-xl · giaccone XL nero €129.90 https://www.vinted.fr/items/11065181876-giorgio-armani-collezioni-giaccone-uomo-xl-nero

Secondary pool: 334 unique new Armani coat-word listings in batch A alone;
wrong-size/short/women's/leather/puffer hundreds more. Brand-filtered
overcoat catalogs (Collezioni/Giorgio/Emporio/Jeans) show ~91–96 new IDs
each on page 1 — catch brand-field-only sellers; needs a scraper URL-template
addition (current scraper builds `search_text` URLs only).

## Grailed + Americas — 51 listings (≈43 unique)

Grailed highlights (37 listings, 8 cross-listed duplicate pairs):
90s Emporio cashmere navy DB EU52-54 126cm $395 (114178192); Borgonuovo 21
80% wool/20% cashmere khaki EU52-54 121cm $667 (107265544 = 110669684);
Emporio beige wool/alpaca L $2,075 (111257328 = 111734194); camel hair
overcoat XL $1,455 (113132725 = 113535176); Le Collezioni black wool
EU52-54 122cm $826 (112595494); cashmere blend EU52-54 $1,660
(113602477 = 113137974); vintage wool 52 gray 113.5cm $1,340 (114734463);
Borgonuovo 21 coat black XL $750 (114474719); Collezioni navy
wool-cashmere-camel L $1,265 (112273743 = 112759657); fur-lined trench L
101.6cm $800 (108485312); MANI vintage wool long L $418 (107711591);
1990s faded trench XL 127cm $269 (109544045 = 110919697); Collezioni camel
92%… 90% wool/10% cashmere 42L $384 (114637277 †size mapping conflict).
Full ID list: 114178192, 107265544, 110669684, 111257328, 111734194,
113132725, 113535176, 114637277, 92008875, 92622719, 99720400, 104692703,
112595494, 112788981, 113134201, 113557081, 113602477, 113137974, 114734463,
112273743, 112759657, 112718880, 113265538, 104050085, 108485312, 106589923,
107711591, 109544045, 110919697, 114588518, 110686826, 111804474, 108252356,
114474719, 107645038, 113130654, 113967934 —
https://www.grailed.com/listings/<id>-…

Poshmark (3): Black Label 100% cashmere trench 52/US42 black 99cm $2,250;
100% cashmere full-length L/42R $1,350; double-faced wool/cashmere LUOSOPHY
$3,727 — https://poshmark.com/listing/Giorgio-Armani-Black-Label-100-cashmere-trench-coat-52-US-42-black-8900-6824dbcdd6ab5d20a2ffec5f ·
https://poshmark.com/listing/100-Cashmere-Georgio-Armani-full-length-mens-coat-63de933174bdbe08859fa744 ·
https://poshmark.com/listing/Giorgio-Armani-Men-SingleBreasted-DoubleFaced-Wool-And-Cashmere-Cloth-Coat-6ab5205440c9373710d37271

Mercari US (7): Le Collezioni 100% cashmere L 134.6cm $2,000 (m16179779281);
alpaca/wool long XL $215.60 (m86280169226); balmacaan wool/cashmere 135.9cm
$850 (m61433962426 †desc 40R); Emporio Matrix 52/L $275 (m94377676883);
convertible overcoat XL 106.7cm $143 †material unconfirmed (m33573668327);
topcoat L $800 †knee-length wording (m46263217731); cashmere coat+pants set
XL $1,805 (m22869492391). Depop (4): Borgonuovo 21 longline IT54 $390;
vintage trench XL $85; black wool overcoat L $195; MANI wool overcoat L $300.

## eBay — 17 web primaries + 885 API pool

Web primaries (17, none in DB): UK Collezioni cashmere UK44 £513.92
(257280388704) · Collezioni 44REG cashmere £615.18 (407386025217) ·
pure cashmere balmacaan 44 £504.28 (307241026765) · MANI virgin wool/cashmere
42 herringbone £192.72 (327465216816) · black cashmere full-length 2XL
£605.42 (363564956524) · grey cashmere EU54R long (820227366957) ·
Le Collezioni 100% cashmere long £310.58 (397834961338) · camel hair 44L
Neiman Marcus (297963393514) · MANI wool/cashmere 44R ×2 (267310149845,
267256486842) · vintage wool/cashmere beige long 42 $189.99 (357886279206) ·
Collezioni topcoat 42L black (146477877486) · wool coat worldwide shipping
$289 (137071872292) · grey trench XL long (206479551299 †verify coat) ·
Emporio MATT LINE Gr.54 (274620810089) · schwarzer Mantel €210 (137965727891) ·
Kaschmir braun lang Gr.54 €100 (168892034407 †title brand "Giorgio" only).
URLs: https://www.ebay.<tld>/itm/<id>

Browse API pool (parent run, production): 885 unique candidates —
EBAY_GB 308, DE 204, US 171, IT 146, FR 56; ~758 men/unmarked after removing
127 title-women's. Summary fields only (no size/material aspects on most);
5 of the 17 web primaries overlap. Rerun:
`openbao-ebay run -- node scripts/ebay-hunt.mjs --out <file>`.
Recommendation (both agents): eBay as a recurring source needs the Browse
API in the Worker (production keyset = owner step); web snippets alone
miss DE/FR/ES/IT item IDs and all structured fields.

## Japan + IT/ES/FR — 20 primaries

Fetch-verified: Wallapop ES abrigo Armani cachemir XL/IT54-ES46, 108cm,
€300 — https://es.wallapop.com/item/abrigo-armani-hombre-1078922742

Mercari JP snippet primaries (19; snippet-only, proxy shipping): cashmere
stand-collar 52/XL camel ¥30,100 (ipLFhCw5PkD2mw8nMLpre7); 52 long ¥13,880
(m36587829582); cashmere-mix navy ¥27,800 (m66655692637); long 52-XXL
¥67,700 (m95074281830); 90s chester 着丈120cm XXL ¥76,880 (m33389332166);
cashmere-mix long chester L ¥34,200 (m75607060909); cashmere100% long
¥55,000 (m14308844081); near-unused cashmere ¥48,900 (m95050052649);
double 128cm ¥81,915 (m59366931292); wool chester XL navy ¥23,000
(m15231456563); Collezioni wool-cashmere padded long 52 black ¥26,098
(2JHNeDzzzJFMWJ7acSD6uM); lined coat 52 black ¥56,100 (2JZMcw9bmMPPQCMn5i4dKG);
Collezioni stand-collar 52 black ¥14,100 (m23116053270); wool100% long black
¥29,980 (m98392456900); Emporio chester wool L ¥12,800 (m94362446288);
Emporio shaggy long mohair-wool ¥10,000 (m90626891109); Emporio 90s
super-long black ¥78,700 (m84999167089); Emporio ivory long XL ¥7,900
(2JPKnJEai8PmEuPeihcnQn). URLs: https://jp.mercari.com/item/<id> ·
Ragtag chester F ¥46,300 — https://www.ragtag.jp/brand/41050/item/4105026M0042

Yahoo: 0 verified-live (all fetched candidates ended/404). Cavalli e Nastri:
all men's Armani sold out. Subito/Leboncoin/Humana: no new primaries.
Integration verdict: Rakuten official API only (owner app-ID outstanding).

## Swiss/DACH — 16 primaries (12 clean + 4 borderline †)

Kleinanzeigen (7): Giorgio Wollmantel XL reine Wolle ~125cm €300 Leimen
(3562443734); 100% Schurwolle Gr.52 ~118cm €240 Köln (3583981095);
Collezioni 75% Wolle/10% Kaschmir 52/L 115cm €110 München (3579800096);
Armani Jeans-Wolle/Kaschmir 73/7 I52/L ~103cm €65 Wedel (3557503441);
80% Cashmere Gr.54/XL €150 Düsseldorf (3597919572); Camel Wollstoff/Kaschmir
52/L €99 (3590955510); Wolle Gr.56 €120 Leverkusen (3585400700).
ricardo (2): Armani Trenchcoat Herren Gr.52 CHF140 auction (1225909128);
† Emporio rain coat 54 CHF180 (1202626582).
tutti (2): Armani Mantel Gr.L CHF300 Thun (63885303); Armani Jeans Mantel
L/52 CHF240 Chiasso (71444793).
willhaben (4): A/X Wintermantel 52/L €80 (1927283060); Armani Jeans Mantel
52/L €65 Graz (2040845903); † Giorgio Trenchcoat 80s stated 50 ~124cm €220
Wien (1745726061); † Collezioni stated 50/L €90 Wien (1568404700).
marko.ch (1†): Giorgio wool coat L "long" CHF102.90, unisex.
URLs: https://www.kleinanzeigen.de/s-anzeige/…/<id> ·
https://www.ricardo.ch/de/a/…-<id>/ · https://www.tutti.ch/de/vi/<id> ·
https://www.willhaben.at/iad/kaufen-und-verkaufen/d/…-<id>

Root cause of the Swiss gap: `PLATFORM_QUERIES` for ricardo/tutti contained
no Armani-specific queries (76 live "Armani Mantel" on ricardo). Fixed by
the query additions below.

## Vestiaire — 11 primaries (7 live-verified + 4 index)

Live-verified (CHF): cashmere camel 52IT 1'085 (44921041); cashmere black
XL 348 (69058005); vintage wool navy 52IT 1'028 (73719567); vintage wool
brown L 149 (71061236); manteau laine noir L 457 (70896288, FR locale);
Emporio wool black L **100cm** 342 (74056863); Collezioni wool blue 52IT
223 (49007251). Index-verified, re-confirm at import: cashmere brown XL
$442 (51322918); wool grey 52IT $776 (71993243); vintage wool grey L $406
(63557287); cashmere brown 42UK-US $1,418 (71920918).
URLs: https://www.vestiairecollective.com/men-clothing/coats/<line>/…-<id>.shtml
26 already-in-DB Vestiaire rows re-seen (incl. Borgonuovo 21 coat 74798671);
76 secondary; 7 sold excluded (incl. the only mohair long coat, 67993126).

## Curated resale — 10 primaries

Bunjang (6): Collezioni wool/cashmere20% long black 52 105cm ₩200,000
(447152013); Giorgio cashmere long 52 102cm ₩330,000 (449403274);
cashmere20% black 105 102cm ₩249,000 (450455379); Collezioni pure cashmere
grey L 99cm ₩198,000 (443828201); Le Collezioni balmacaan cashmere100%
109cm ₩310,000 (446408453 †mirror fields); Collezioni cashmere 105 ₩600,000
(452757314) — https://m.bunjang.co.kr/products/<id>
RealReal (3, snippet-only — detail pages 403 bot-check): overcoat XXL $235
(u2awy); vintage 1980s trench XL $445 (u0ic7); vintage late-80s trench XL
$498.75 (vwte9). Etsy (1, ID unresolved): Le Collezioni overcoat Large $243.75.
1stDibs/Catawiki/Fashionphile/Rebag/Sanpetuna: 0 primaries (women's stock or
no Armani coats). Sanpetuna's Giorgio Armani collection = 4 pieces, 0 coats.

## Query additions wired into the scraper (2026-12-14)

`ARMANI_QUERIES` (all platforms via `SCHEDULED_QUERIES`): sub-line ×
fibre × cut terms that produced the Grailed/Vestiaire primaries.
Vinted: FR/DE/IT/ES/NL/EN seller-language terms (`manteau armani homme`,
`armani mantel herren`, `cappotto lungo armani uomo`, `giaccone armani uomo`,
`abrigo armani hombre`, `armani kasjmier jas heren`, `armani overcoat men`, …).
ricardo/tutti: first-ever Armani-specific DE/FR queries.
Not wired (needs new integrations): eBay Browse API in Worker (owner
production keyset), Rakuten API (owner app ID), Poshmark/Mercari US scrapers,
Bunjang/Kleinanzeigen/willhaben, Vinted brand-filtered catalog URLs.
Immediate single-URL ingest for active platforms needs the owner token —
not available to agents; the cron picks the wired queries up automatically.
