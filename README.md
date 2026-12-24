# Luxury Coat Finder

A personal search engine for fine-fibre coats and vintage suits. It keeps seller claims, inventory checks, photo readings and price comparisons separate. [Open the 52 Long double-breasted Armani hunt](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/search?garment=suit&q=armani&sizeEu=52&sizeLength=L&styles=double_breasted,complete_set,inventory,armani_era).

**Live:** https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev · health check: [`/api/health`](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/api/health)

## What it does

- **Searches five marketplaces** every six hours: Vestiaire Collective, Grailed, Vinted, Ricardo and Tutti. The hosted schedule rotates targeted, brand-free and misspelt terms. Sanpetuna accepts individual URLs. Coverage depends on public access and successful visits. See [Platforms](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/platforms) for current coverage, failures and review counts.
- **Separates suits from coats.** Switching to suits clears minimum coat length, fibre and colour defaults. A two-piece or matching trousers must be stated for a complete set. Separates and unknowns are distinct. A stated set is not proof both pieces were photographed.
- **Checks inventory selectively.** The inventory filter requires a detail-page availability signal or public dealer stock within seven days. Cards, undated snippets, unsuccessful visits and legacy enrichment do not count. Verify the seller’s page before relying on a price or stock status.
- **Finds hidden labels.** Preserve seller claims before applying photo corrections. A gallery change invalidates old readings; a different rendition of the same Vinted photo does not. Conflicting readings suspend corrections and match alerts. A hidden-gem badge needs at least 50 points and a newly revealed house, a contradiction or an overlooked fibre. A low price alone can put an item in the review queue.
- **Reads garment details.** Hosted checks use Browser Run, structured listing data, parsers and bounded Workers AI calls. The free local path uses public pages, OCR and optional visual matching. A visual similarity lead does not establish brand, age or whether a suit is complete. Failed label checks and unreadable labels have separate states.
- **Ralph Lauren men's identification** ([guide](docs/ralph-lauren-mens-identification.md)): the label read also transcribes neck-label line words, the printed "Made in …" origin line and fit/model tabs, and derives the RL line (Purple Label, Black Label, Polo, RRL, Lauren, Chaps…), the normalised origin country and the fit — printed wording only, never inferred (a "Made in Mexico of USA fabric" label stores Mexico, not USA). Purple Label / printed-origin styles filter the search, the line tier nudges ranking, and original Stadium/P-Wing/Snow Beach grails stay visible despite measuring under 95 cm. Apply `migrations/0019_ralph_lauren_labels.sql` (`npm run db:migrate`) before the label writes land.
- **Working cuffs** (surgeon's cuffs, guide §10): `working_cuffs` is filled from listing text in four languages (hard faux/non-working wording wins; unfinished/basted sleeves stay unknown) and from photos by the style check, which counts only a visibly open cuff vent. Filterable via the style tab, badged on cards, +0.03 ranking nudge. Needs `migrations/0020_working_cuffs.sql`.
- **Ranks instead of hiding.** Listings whose size or length is not stated stay in results, ranked below confirmed matches and labelled "size unconfirmed" / "length unconfirmed". `strict=true` hides them.
- **Shows prices in CHF**, converted with daily ECB rates (frankfurter.app, cached in KV), while keeping the listing's own price.
- **Tracks prices** on every scrape (`price_history`), and alerts on price drops and sales of saved coats.
- **Alerts** once per matching listing. Suit alerts require a stated complete set in the target size. Choose explicit Long (default), Long plus measured alternatives, any length, or off; optionally require double-breasted. Brand, condition and CHF ceiling apply across garments. Matches without a recent inventory check say so. Saved items can also generate sale and price-drop alerts. Notification settings control delivery. The inbox shows current stock evidence, fit and price for active matches and rechecks them against the latest preferences. Superseded alerts appear as past matches; they keep their original deduplication key.
- **Retires stale listings** after 21 days without a search sighting or detail read. Saves remain in the library for recheck. Missing inventory alone does not prove a sale.

## How to read a suit

- **Fit:** IT/EU 52 Long corresponds to US 42L. A letter L or a continental 52/L conversion does not establish Long. US 44L is EU 54L. A 52 Regular or unknown suffix with a measured jacket back of at least 79 cm is a separate lead. Sleeve and trouser lengths do not qualify.
- **Dating:** [Armani research and sources](docs/american-gigolo-armani-suits.md) underpin the rules in `src/worker/utils/armani.ts`. Photographed markers constrain a range. For example, Borgonuovo 21 (from 1983) plus Vestimenta (approximately 1979–2005) gives **1983–2005**, not an exact year. Neither `29.96` nor a season number is an established year code. Unified Armani Collezioni and modern authentication markers rule out original 1980s manufacture. A re-edition’s archive season is not its production date.
- **Leads:** The 1980–85 filter needs two compatible cues and no exclusions; cues can come from the seller. The 1990s filter looks for compatible seller claims. Competing decades stay visible and a comparison with another Armani line does not date the garment. A lead can still have unknown dates. Inspect the numbered photos, confidence and conflicts in the detail panel.
- **Duplicate suits:** Cross-platform listings must agree on set contents, EU jacket size, tailoring length, gender and jacket front. A missing detail cannot replace an explicit one. Maintenance restores hidden listings when the retained offer sells, expires or no longer agrees with them.
- **Price:** “Below comparable asking prices” sorts by the percentage below the median of at least three *other* active listings with matching brand, line, garment, condition and gender. Only confirmed coats or stated suit sets qualify. Missing comparison fields, shared covers, marked duplicates and conflicting labels are excluded. Prices are asks, not completed sales. Maintenance refreshes the medians; a new tag or a change of comparison group clears the listing’s estimate until recalculation. No qualifying group means no estimate.

## Architecture

A single Cloudflare Worker serves both the API (Hono, under `/api/*`) and the React SPA (static assets from `dist/frontend`, with SPA fallback).

```mermaid
flowchart LR
    U[Browser] --> W[Worker<br/>Hono router]
    MC[MCP client<br/>e.g. Claude] -->|/mcp| W
    W -->|/api/*| API[API]
    W -->|/img/*| IMG[Images binding<br/>resize R2 photos]
    W -->|everything else| A[ASSETS<br/>React SPA]
    ACC[Cloudflare Access] -.guards.-> W
    C[Cron 0 */6 * * *] --> WF[Five platform workflows]
    WF -->|step per query| S[Scraper]
    C -->|separate workflow, one hour later| M[Maintenance]
    M -->|enrich / visual / photos / embed| Q[[Queue]]
    Q --> S
    S -->|slot per visit| GOV[Durable Object<br/>PlatformGovernor]
    S --> B[Browser Run]
    S --> GW[AI Gateway] --> AI[Workers AI<br/>text, vision, embeddings]
    S --> D1[(D1)]
    S --> R2[(R2 photos)]
    S --> V[(Vectorize<br/>lcf-listings)]
    S --> AE[Analytics Engine<br/>lcf_events]
    API --> D1
    API --> V
```

## Cloudflare services in use

| Service | Role |
|---|---|
| Workers + Static Assets | API, SPA, `/img`, `/auth`, `/mcp` in one Worker |
| D1 | Listings, price history, jobs, preferences, alerts (Time Travel retention depends on the plan) |
| Queues | Fan-out of page reads (`enrich`), photo checks (`visual`), photo length (`length`), photo copies (`photos`), indexing (`embed`) |
| Workflows | `lcf-scrape-run`: one scheduled instance per platform plus independent maintenance. `POST /api/scrape/run`, `GET /api/scrape/runs/:id` |
| Durable Objects | `PlatformGovernor`, one per platform: evenly spaced visits across all consumers; after a block, a pause that doubles per repeat (2 h → 24 h) and recovers after 10 good visits. `POST /api/scrape/platforms/:id/unblock` |
| Browser Run | Search pages and listing pages (`kitesurf` backend quick actions) |
| Workers AI | Fact extraction (Llama 3.3 70B), photo check (Llama 4 Scout), embeddings (bge-m3, multilingual) |
| AI Gateway | `luxury-coat-finder`: logs, cost and latency per model, 7-day cache, 120 calls/min cap; calls tagged with kind and product |
| Vectorize | `lcf-listings`: meaning-based search, similar coats, cross-platform duplicates |
| R2 + Images | Candidate photos stored once, served resized as WebP (`/img/<id>/<n>?w=`) |
| Containers | `lcf-fashion-model` Worker (`containers/fashion-model`): Marqo FashionSigLIP reads coat length from the main photo; scheduled length checks default to zero. Available for manual checks; reached through the `FASHION_MODEL` service binding |
| Analytics Engine | `lcf_events`: search pages, page reads, blocks, removals, photo checks, price changes, alerts |
| Secrets Store | Owner token (`lcf_admin_token`), optional alert webhook |
| Access | Sign-in for the owner pages |
| Rate limiting | 100 requests/min per IP on `/api/*` and `/mcp` |

Health at a glance: `GET /api/stats/health` (also on the Platforms page).

### Hosted workload and cost

The normal plan is up to six suit and six coat searches per platform plus three Vinted category pages: **63 scheduled search pages per cycle, 252 per day** before retries, fallbacks, details or ad-hoc runs. Vinted visits are spaced three minutes apart. A blocked site pauses. Scheduled Vinted searches can spend up to 12 extra minutes retrying busy slots per run; exhausting a keyword’s retries leaves later searches in the rotation. Category failures appear in the run report. Independent Workflow instances isolate failures and database budgets. Each non-Vinted search can queue up to three details. Leases prevent duplicate pending detail reads.

Automatic style and label checks each have three attempts per gallery. A failed photo batch leaves the label check incomplete and its proposed corrections unpublished. Saved listings get at most one automatic detail visit every 24 hours for the same gallery, including inactive listings. Three consecutive failures stop automatic visits until the gallery changes or a manual read succeeds.

Hosted maintenance computes prices from all eligible peers and updates at most 150 changed comparisons per run. Outstanding changes resume on later runs. The inbox records every qualifying alert. With notifications enabled and a webhook configured, each search job, detail or label evaluation, or maintenance pass can send up to five pending notifications. Delivery rechecks current evidence and stops after three attempts. A worker interruption after the webhook accepts a message can cause a repeat.

Per maintenance run: up to 450 legacy evidence rows, 12 saved rechecks, 20 other details, 5 visual checks, 15 photo copies, 40 embeddings, 15 label checks (up to three model batches each; up to two slots for unnamed brands and two for archived labels) and 10 style checks. Repricing writes only changes. These are workload bounds, **not a billing cap**. [Browser Run](https://developers.cloudflare.com/browser-run/pricing/), [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Queues](https://developers.cloudflare.com/queues/platform/pricing/) and storage have separate quotas; [Containers](https://developers.cloudflare.com/containers/) require Workers Paid. Hosted analysis sends listing data and photos to Cloudflare. Use the local path below for analysis without hosted service fees.

## Access

Public: search, product pages, facets, platforms, stats, health, photos.

Owner only: `/api/me/*` (preferences, saved items, alerts), `/api/scrape/*` (runs, maintenance, single URLs) and `/mcp`. Two ways in:

- **Sign in with Cloudflare.** The Access application "Luxury Coat Finder (owner)" protects `/auth/login` with the reusable policy "Owner only" (members of the Cloudflare account). After signing in, the browser holds a `CF_Authorization` cookie; the Worker verifies it (RS256 signature against the team's keys, AUD tag, issuer, expiry) on every owner call. The API itself stays outside Access so scripts keep working. Sign out: `/auth/logout`.
- **Owner token** for scripts: `Authorization: Bearer <token>`, checked against the Secrets Store secret `lcf_admin_token`.

### MCP

`/mcp` is a stateless MCP server (Streamable HTTP, JSON responses) with tools `search_coats`, `get_coat`, `list_saved`, `save_coat`, `list_alerts`, `platform_health`. Add it to Claude Code:

```bash
claude mcp add --transport http coat-finder https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/mcp \
  --header "Authorization: Bearer <owner token>"
```

It is implemented directly on JSON-RPC because the Agents SDK's `createMcpHandler` requires React 19 and zod 4 peer versions this project does not use.

## Tech stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Cloudflare Workers (Hono)
- **Platform**: see [Cloudflare services in use](#cloudflare-services-in-use)
- **Deployment**: one Worker with static assets on `*.workers.dev`
- **CI**: GitHub Actions runs type check, unit tests, frontend build and a worker dry-run bundle on every push and PR

## Project structure

```
luxury-coat-finder/
├── frontend/src/
│   ├── components/           # layout, product card + detail modal, search filters, UI kit
│   ├── pages/                # Home, Search, Saved, Alerts, Preferences, Platforms, Info
│   ├── hooks/                # useSearch, useOwner (token + saved state)
│   └── utils/api.ts          # API client (adds the bearer token)
├── src/worker/
│   ├── index.ts              # routing, rate limit, assets fallback
│   ├── queue-consumer.ts     # queue handler + cron
│   ├── routes/               # products, platforms, scrape, me, stats, health
│   ├── services/
│   │   ├── scraper.ts        # search pages, cards, detail-page enrichment
│   │   ├── ai-extract.ts     # Workers AI listing facts
│   │   ├── alerts.ts         # match rules, alert records, webhook
│   │   ├── maintenance.ts    # CHF reprice, re-parse, expiry, re-check queueing
│   │   └── preferences.ts    # single-owner preferences
│   └── utils/
│       ├── parse.ts          # price, colour, material, size, length, coat parsers
│       ├── search.ts         # SQL filters, scoring, sorting
│       ├── fx.ts             # CHF conversion
│       ├── format.ts         # API product shape
│       └── auth.ts           # owner token, rate limit
├── scripts/local/            # loopback server, public feeds, SQLite, OCR and optional vision
├── tests/                    # vitest: parsers, search and SQLite integration
├── schema.sql                # base schema + platform seeds
├── migrations/               # D1 migrations, applied after schema.sql
└── wrangler.toml
```

## Getting started

### Local scanner (no Cloudflare account)

Use a recent Node.js 22 LTS (22.13+ with built-in SQLite enabled) or newer. Use Python 3.11+ and Tesseract with English and Italian language data for the photo commands. Run from the repository root.

```bash
npm ci
npm run build:frontend
npm run local -- scan --items=0     # public catalogues and cards, skip image analysis
npm run local -- details --items=0  # at most one eligible detail per marketplace
npm run local -- stats
npm run local -- serve              # http://127.0.0.1:4176/search?garment=suit
```

The single-user server binds only to loopback; local saves, preferences and alerts live in `.cache/finder/inventory.sqlite3`. The local scanner does not sync to production. Search uses SQLite FTS5 over titles, brands, descriptions and transcriptions. Scans contact public shops, marketplaces, photo hosts and the exchange-rate provider, without marketplace login cookies. Cached data, photos and model files stay under `.cache/`; do not expose the server or commit the cache.

```bash
# On macOS, if needed: brew install tesseract tesseract-lang
python3.11 -m venv .cache/discovery-venv
.cache/discovery-venv/bin/python -m pip install -r scripts/local/requirements.txt
tesseract --list-langs               # look for eng and ita
npm run local -- photos --items=5    # Pillow + Tesseract, no inference API
npm run local:models                 # optional: pinned, checksum-verified Marqo FashionSigLIP
npm run local -- photos --items=5    # uses local ONNX models when installed
```

`scan --dealers` limits discovery to public collections at SYLK, NDWC0, Hamlet’s Vintage, NISHIKINO and Sanpetuna. Conditional collection requests and listing fingerprints reduce repeat work. HTTP 403/429 and unreadable card pages defer a source for a day. A failed source is not a stock count. The default `--items=5` limits listings for photo analysis, not cards fetched. Batches of at least three reserve a slot for a generic or missing brand when possible.

For a legible ticket, read the listing’s `galleryVersion` from `GET /api/products/:id` and check the photo yourself. Run `npm run local -- transcribe ID VERSION PHOTO "verbatim ticket text"` (one-based photo number). A reviewed reading supersedes OCR for that photo and is rejected for a stale version. Never enter an inferred production year as printed text.

**Scheduling is opt-in.** Keep one automatic scanner. The hosted setup below already runs discovery. For a local-only Mac, `npm run local:schedule` installs `~/Library/LaunchAgents/local.luxury-coat-finder.scan.plist`. It runs every 30 minutes while logged in, doing one catalogue pass per six-hour window and bounded detail checks in between. `--notify` enables macOS alert delivery if preferences allow. Logs: `.cache/finder/scan.log`. Stop it with `launchctl bootout gui/$(id -u) "$HOME/Library/LaunchAgents/local.luxury-coat-finder.scan.plist"`; move the plist out of LaunchAgents to prevent loading on login.

### Worker development

Use a Cloudflare account and `npx wrangler login` for the hosted integrations. This is a separate runtime from the local scanner.

```bash
npm ci

# Local database: base schema, then migrations
npm run db:init

# Two terminals
npm run dev:worker   # wrangler dev on :8787 (API + built assets)
npm run dev          # Vite on :3000, proxies /api to :8787
```

Browser Rendering and Workers AI calls go to Cloudflare even in local dev.

### Checks

```bash
npm run check   # typecheck + tests + build
```

## Deployment

```bash
npm run db:migrate   # apply new D1 migrations (remote)
npm run deploy       # vite build + wrangler deploy
```

Before migrating, capture the current [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) bookmark with `npx wrangler d1 time-travel info luxury-coat-finder --json`. Review `npx wrangler d1 migrations list luxury-coat-finder --remote`. Apply both 0021 files in filename order: `catalogue_width` moves unused fields to a sparse legacy table before `discovery` adds evidence fields. D1 [limits](https://developers.cloudflare.com/d1/platform/limits/) both tables and results to 100 columns. Products use 94; the alerts join adds six. Put future extra fields in a related table or use explicit projections.

Apply [migration 0029](migrations/0029_discovery_limits.sql) before deploying the discovery changes. It adds retry counters, delivery state and a cursor for price comparisons. Existing inbox entries stay out of the delivery queue.

`0022_legacy_labels.sql` archives older label summaries lacking per-photo transcriptions in `product_legacy_details.label_snapshot`. Only fields still matching the old correction revert to the recorded seller value. The regular label queue prioritises up to two of these listings per run within the same allowance. Previous vicuña flags only affect which gallery to inspect first. The model receives no archived verdict. New readings and reviewed transcriptions are preserved.

### Workers Builds (deploy on push, preview per pull request)

`preview_urls = true` and `.node-version` are set. Connect the repository once in the dashboard: **Workers & Pages → luxury-coat-finder → Settings → Builds → Connect**, choose `cluster2600/luxury-coat-finder`, then:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Build command | `npm ci && npm run build:frontend` |
| Deploy command | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler versions upload` (each pull request gets a preview URL) |

Database migrations stay manual (`npm run db:migrate`), so a deploy never changes data on its own.

### Secrets

Secrets live in the account's Cloudflare **Secrets Store** (`default_secrets_store`) and are bound in `wrangler.toml` under `[[secrets_store_secrets]]`. The Worker reads them with `await env.<BINDING>.get()`.

| Secret name | Binding | Purpose |
|---|---|---|
| `lcf_admin_token` | `ADMIN_TOKEN_STORE` | Owner bearer token for `/api/me` and `/api/scrape` |
| `lcf_alert_webhook_url` | `ALERT_WEBHOOK_STORE` | Optional ntfy-compatible alert URL (binding commented out until the secret exists) |

Use the approved secret-management path for owner operations. Keep credentials out of source, history and command arguments.

For a bounded deployment check, trigger a single marketplace query and inspect the Workflow output (`failed` as well as `status`). Maintenance can also run independently. Both commands act on the hosted catalogue. Avoid overlapping a scheduled run.

```bash
npx wrangler workflows trigger lcf-scrape-run '{"reason":"manual","phase":"search","platforms":["vinted"],"queries":["giorgio armani suit 42L"]}' --json
npx wrangler workflows trigger lcf-scrape-run '{"reason":"manual","phase":"maintenance"}' --json
npx wrangler workflows instances describe lcf-scrape-run <instance-id> --json
```

## Shop directory

[Browse shops](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops) · [UK](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?country=GB) · [Ireland](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?country=IE) · [Swiss online resale](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?country=CH&type=resale&online=1) · [Resale DB 52](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=finds&category=resale52&listed=1) · [New DB 52](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=finds&category=new52&listed=1)

`0023_shop_directory.sql` creates `shops` and `shop_finds` in D1 and local SQLite. With [the European expansion](migrations/0024_europe_menswear.sql) and [the Vaud update](migrations/0027_listing_photos_inseams.sql), the 19 December 2026 snapshot covers **321 sources across 51 countries**, including Kosovo and transcontinental markets, plus six separately listed jurisdictions: Åland, the Faroe Islands, Gibraltar, Guernsey, the Isle of Man and Jersey. The UK has 15 sources across all four nations; Ireland has 12. Vatican City’s restricted shop has no public inventory.

A source is a storefront in one market, regardless of branch count. Of 163 resale shops, 95 have browsable stock. The 223 browsable sources overall include catalogues and classifieds. National sites may share stock. A market on an individual find can also reflect the item's listed location; it does not establish delivery eligibility.

The [world tailor register](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailors) covers 132 entries in 25 countries and markets as of 19 December 2026. Chester Barrie and Hickey Freeman share the existing rotating search slots. It includes houses, named cutters, historic names and tailoring labels. Open a name for its source. The [Italian shortlist](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailors&priority=1) links to live catalogue searches and [dated findings](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailor-finds). Search terms and source links live in [src/tailors.ts](src/tailors.ts); [migration 0025](migrations/0025_tailoring_finds.sql) separates these observations from Armani.

The [24 December 2026 photo report](docs/tailor-suits-52-2026-12-24.md) and [filterable workbook](docs/tailor-suits-52-2026-12-24.xlsx) add 16 complete resale suits advertised as 52 or 42 with a seller-stated 33-inch inseam. Twelve have a photographed numerical jacket size. The only new double-breasted suit, Dunn & Co, has conflicting Long and Regular descriptions. The report also [rechecks the previous 14 offers](docs/tailor-suits-52-2026-12-24.md#where-to-start). This research update leaves the directory unchanged.

The [19 December 2026 size 52 search](docs/tailor-suits-52-2026-12-19.md) and [filterable workbook](docs/tailor-suits-52-2026-12-19.xlsx) cover all 132 entries. Of [138 resale sets](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailor-finds&listed=1&q=resale%20set) from 23 makers, 78 have photographed jacket sizes and 60 have seller-only sizes. Of 23 double-breasted sets, [16 have photographic size evidence](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailor-finds&category=resale52&listed=1) and [three establish Long](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailor-finds&category=resale52&listed=1&q=52L). The [initial directory update](migrations/0026_size_52_suits.sql), [photographs](migrations/0027_listing_photos_inseams.sql) and [follow-up](migrations/0028_suit_followup.sql) keep 43 estimates, 23 new or unworn offers and selected exclusions separate. A 52 trouser label alone leaves the jacket size open.

All 138 resale sets and the nine Armani DB 52s have linked listing photographs. The two finds views load photos on demand from the original hosts. The [33-inch filter](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=tailor-finds&listed=1&q=resale%20set&inseam=33) returns 14 resale sets with a stated inseam of 33 in (83.82 cm). The two double-breasted suits are a [Chester Barrie for Austin Reed](https://www.ebay.co.uk/itm/202984514936) in seller size 42 and a [Hickey Freeman dinner suit](https://www.ebay.com/itm/267834669350) in photographed 42 Extra Long. The filter excludes approximate tape readings, discrepancies, nominal sizes and spare hem fabric. The [Armani DB filter](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?view=finds&category=resale52&listed=1&inseam=33) returns one unworn black crêpe suit. Check the other measurements separately.

[Lausanne and nearby second-hand shops](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/shops?country=CH&type=resale&q=Lausanne) include Ateapic and Rue des Trends, where the complete suits found online were smaller sizes. Check the branch details for stock and holiday closures.

The `maker` filter searches names and aliases in the seller fields, description and non-conflicting photo transcriptions. Treat matches as leads: check the actual garment label, inside ticket and trousers. [MANI mentions](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/search?garment=suit&maker=mani&sizeEu=any) include listings filed under other brands. The exact MANI brand filter and alerts retain their own rules. [Armani family suits with unclassified fronts](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/search?garment=suit&maker=armani&sizeEu=any&styles=unknown_closure) are available for review without treating them as double-breasted.

Each marketplace keeps six suit and six coat keyword slots per cycle. Four suit slots rotate Armani, MANI, translated and generic terms, one rotates the nine priority Italian names, and one covers other houses and historical names. The register includes trouser specialists for label searches only. Vinted routes German, Italian, French and Spanish suit terms to their national sites and includes a UK double-breasted search. Other suit terms use the US site. All regions share the same Vinted pacing, product IDs and three extra coat category pages. No new recurring job or paid provider.

Of 112 dated Armani and MANI observations as of 19 December, nine distinct listed resale-market sets show a double-breasted front, trousers and photographic size 52 evidence. Only one establishes Long. Five new offers allowed IT52 selection. Seller-only sizes, uncertain sets, jackets, single-breasted suits and closed offers are recorded separately. Neither a size nor a decade claim establishes fit or production date.

Add new observations through subsequent numbered migrations. Bump the directory version in [getShopDirectory](frontend/src/utils/api.ts) with each release so existing visitors receive the new snapshot immediately. Keep cross-listings in the same find’s `links`, and mark closed offers sold or ended. These observations do not configure scrapers, start recurring jobs or enter price comparisons and alerts. The directory loads once and filters in the browser. See [Swiss sources](docs/swiss-menswear-2026-12-16.md) and [Armani sizing evidence](docs/armani-db-2026-12-16.md).

## API

Public:

| Method | Path | Notes |
|---|---|---|
| GET | `/api/products/search` | Filters below. Sorted and paginated over the whole result set. |
| GET | `/api/products/facets` | Counts per platform, brand, fibre, condition, size |
| GET | `/api/products/:id` | One listing |
| GET | `/api/products/:id/similar` | Same size and a shared target fibre or brand |
| GET | `/api/products/:id/price-history` | Prices in the listing's currency |
| GET | `/api/shops` | Hand-checked shops and dated finds; public, read-only, cached for one hour |
| GET | `/api/platforms`, `/api/platforms/:id`, `/:id/stats`, `/:id/scrape-jobs` | Active platforms |
| GET | `/api/stats`, `/api/stats/realtime` | Overview |
| GET | `/api/health` | D1 / KV / R2 check |

Owner (bearer token):

| Method | Path | Notes |
|---|---|---|
| GET | `/api/me` | Token check |
| GET, PUT | `/api/me/preferences` | Materials, colours, EU size, min length, max price (CHF cents), brands, conditions, notifications, `suitAlert` (off/long/measured/any) and `suitDouble` |
| GET, POST | `/api/me/saved` | Saving a listing requests a detail check when eligible |
| DELETE | `/api/me/saved/:productId` | |
| GET | `/api/me/alerts` | `new_match`, `price_drop`, `sold` |
| POST | `/api/me/alerts/read-all` | |
| POST | `/api/scrape` | `{platformId, query, maxPages≤2}` |
| POST | `/api/scrape/detail` | `{platformId, productUrl}` (URL must be on that platform) |
| GET | `/api/scrape/jobs`, `/api/scrape/jobs/:id` | |
| POST | `/api/scrape/jobs/:id/cancel`, `/retry` | Cancel works on pending jobs only |
| POST | `/api/scrape/maintenance?backfill=N` | Run housekeeping now |
| POST | `/api/scrape/run` | Start a scraping run (Workflow); body `{platforms?, queries?}` |
| GET | `/api/scrape/runs/:id` | Run status and per-step results |
| POST | `/api/scrape/platforms/:id/unblock` | Lift a platform's pause after a block |
| POST | `/api/scrape/visual-check/:id` | Dry-run the photo check on one listing |
| POST | `/api/scrape/fashion-check/:id` | Dry-run the fashion model (length, garment) on one listing |
| POST | `/mcp` | MCP server (see [MCP](#mcp)) |

Public extras: `GET /api/stats/health` (per-platform governor state, coverage, last search) and `GET /img/:id/:n?w=` (stored photo, WebP).

### Search filters

| Filter | Type | Description |
|---|---|---|
| `q` | string | Title, brand, description, label text and optional hosted semantic matches |
| `garment` | string | `coat` (default), `suit`, `any` |
| `sizeLength` | string | Explicit tailoring suffix `L`, `R` or `S` |
| `styles` | list | e.g. `complete_set`, `double_breasted`, `measured_52`, `inventory`, `armani_era`, `armani_90s`, `review`, `hidden_gem`, `working_cuffs`. Omit `sizeLength` for measured alternatives. |
| `materials` | list | `cashmere`, `alpaca`, `camel_hair`, `vicuna`, `yak`, `guanaco`, `qiviut`, `llama`, `mohair`, `wool`, `silk` (any of) |
| `excludedColors` | list | Default `black` for coats; `none` includes everything |
| `targetSizeEu` | string | EU size, matches ranges like `50-52` |
| `minLengthCm` | number | Minimum measured length |
| `strict` | bool | Hide listings with unknown size/length |
| `gender` | string | `men` (default) hides women's listings; `any` shows all |
| `includeShort` | bool | Show short styles (pea coats, bombers, puffers…) |
| `maxPriceCents` / `maxPrice` | number | CHF cents / CHF |
| `preferredBrands`, `preferredConditions`, `platforms` | list | |
| `sortBy` | string | `relevance` (default), `price_asc`, `price_desc`, `newest`, `oldest`, `bargain`, `discount`, `length_desc`, `material_score` |

### Ranking

Filtering, counting, sorting and pagination take place in SQL before formatting the displayed results. Suit relevance weights size (30%), a stated set (25%), Long (20%, or 10% for a measured alternative), double-breasted closure (15%) and compatible era cues (10%). Free-text searches also consider word and semantic matches. Bargain sorting is independent of relevance and hidden-gem scores.

Coat relevance starts with four scores:

| Part | Weight | Rule |
|---|---|---|
| Material | 40% | 0.6 for any requested fibre, up to 1.0 with its stated share (unknown share counts as 50%) |
| Size | 25% | 1 when the size (or range) includes the target, −0.25 per size off, 0.35 if unknown |
| Length | 20% | 1 at or above the minimum, falling to 0 at 30 cm short, 0.35 if unknown |
| Colour | 15% | 0 black, 0.6 unknown, 1 otherwise |

Listings not yet confirmed as coats are multiplied by 0.85.

## Data notes

- Material percentages: a positive value is a stated share, `-1` means the fibre is mentioned without a share, `0` means not mentioned.
- `is_coat`: `1` coat, `0` not a coat (including suits), `NULL` not yet known.
- `enriched_at`: detail or inventory read time. Check `seller_facts.source` and freshness as well; legacy rows alone do not verify stock.
- `gender`: `men`, `women`, `unisex` or `NULL`; `cut`: `short`, `long` or `NULL`.
- US/UK tailoring sizes are converted: `42L` / `42R` → EU 52 (chest + 10).
- Each visit tries the platform's browser engines in order (`ENGINE_ORDER`: Vinted starts on the default engine, the others on `kitesurf`), moving to the other engine on a block page or a crashed page. Detail reads are spaced per platform (Vinted 3 min apart, one search page per query, page reads queued only by maintenance). A rate-limit page pauses the platform in its `PlatformGovernor` (2 h, doubling on repeat blocks up to 24 h); a 404 page marks the listing removed.
- Local dealer pages are seeded separately. The hosted rotation is defined in `src/worker/services/schedule.ts`.

## License

MIT

## Roadmap

- [New sources: eBay and Japan](docs/new-sources.md): analysis of eBay's public tools, the Japan plan and current source status.
- [Coat length from photos](docs/experiments/2026-12-02-zero-shot-length.md): the experiments behind the photo length check.
