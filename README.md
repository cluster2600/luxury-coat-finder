# Luxury Coat Finder

A personal coat hunter. It watches second-hand platforms for long coats in fine fibres (cashmere, alpaca, camel hair, vicuña) in one size, reads each listing's detail page to confirm size, length, composition and colour, and sends an alert when a real match appears.

**Live:** https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev · health check: [`/api/health`](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/api/health)

## What it does

- **Scrapes** Vestiaire Collective, Grailed, Vinted and the Swiss marketplaces **ricardo.ch** and **tutti.ch** (no customs or import VAT; searched in German and French) every 6 hours. Sanpetuna listings can be added one URL at a time. eBay and The RealReal were tested and refuse automated browsers (error page / "press and hold" bot check), so they are not used.
- **Searches inside men's sections**: Vestiaire `/men-clothing/coats/`, Vinted's men catalogue (`/catalog/5-men`), Grailed `/shop?query=` (Grailed ignores `q`). Queries carry no size; size is read from the listing.
- **Drops non-coats** at save time (sneakers, scarves, keychains, blazers…) using the title, then confirms with AI on the detail page.
- **Hides womenswear and short cuts by default**: gender comes from the platform URL or section, words in the title, a list of women-only brands, then the AI; cut is "short" for pea coats, car coats, bombers, puffers, cropped and duffle styles or a measured length under 95 cm. A coat described as long ranks higher when its length isn't measured.
- **Reads every candidate's detail page** (once a week at most) with Browser Rendering, and extracts facts with labelled-field parsers plus Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, JSON schema output): coat or not, shell composition, colour, EU size, measured length, condition, sold status.
- **Checks the photos** of listings that still look like a match (coat, not womenswear, not short, no measured length, not black) with a Workers AI vision model (`@cf/meta/llama-4-scout-17b-16e-instruct`). On 35 listings with measured lengths, its "hip/thigh" and "not a coat" verdicts were always right (blazers and car coats filed as "coat"), but it called almost everything else "below the knee", 82 cm jackets included. So a photo can only mark a listing **short** (hidden), never long; it also fills a missing colour. Results are stored in `visual_facts`. Dry run on one listing: `POST /api/scrape/visual-check/:id` (owner).
- **Reads the labels in the photos of every live listing.** Maintenance (every 6 hours) queues a photo-label read for each active, unsold listing with photos — no candidate filters on enrichment state, coat verdict, gender, cut or colour — and the Worker transcribes sewn-in composition/size/brand labels (stored R2 copies first, where a platform CDN refuses direct fetches), correcting seller claims and flagging hidden vicuña and "G. Armani exclusive for MILANO VICE" boutique labels. When the label contradicts the ad's brand, the label wins (same-house line refinements are applied silently; cross-house contradictions flag the listing mislabeled and re-evaluate alerts). Every read also computes a hidden-gem score (premium label house and/or fine fibre under a generic or wrong seller claim); gems surface under the Hidden gem style filter. Checks repeat when photos are (re)stored after a check. Dry run on one listing: `POST /api/scrape/label-check/:id` (owner).
- **Ralph Lauren men's identification** ([guide](docs/ralph-lauren-mens-identification.md)): the label read also transcribes neck-label line words, the printed "Made in …" origin line and fit/model tabs, and derives the RL line (Purple Label, Black Label, Polo, RRL, Lauren, Chaps…), the normalised origin country and the fit — printed wording only, never inferred (a "Made in Mexico of USA fabric" label stores Mexico, not USA). Purple Label / printed-origin styles filter the search, the line tier nudges ranking, and original Stadium/P-Wing/Snow Beach grails stay visible despite measuring under 95 cm. Apply `migrations/0019_ralph_lauren_labels.sql` (`npm run db:migrate`) before the label writes land.
- **Ranks instead of hiding.** Listings whose size or length is not stated stay in results, ranked below confirmed matches and labelled "size unconfirmed" / "length unconfirmed". `strict=true` hides them.
- **Shows prices in CHF**, converted with daily ECB rates (frankfurter.app, cached in KV), while keeping the listing's own price.
- **Tracks prices** on every scrape (`price_history`), and alerts on price drops and sales of saved coats.
- **Alerts** for new confirmed matches (coat, target fibre, target size, length ≥ minimum or not stated, not black, under the max price). Alerts show on the Alerts page and, if `ALERT_WEBHOOK_URL` is set, are pushed to an [ntfy](https://ntfy.sh)-compatible webhook.
- **Expires** listings not seen in a search for 21 days; saved coats are re-checked daily instead.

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
    C[Cron 0 */6 * * *] --> WF[Workflow<br/>ScrapeRunWorkflow]
    WF -->|step per platform × query| S[Scraper]
    WF -->|step| M[Maintenance]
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
| D1 | Listings, price history, jobs, preferences, alerts (Time Travel: restore to any minute in the last 30 days) |
| Queues | Fan-out of page reads (`enrich`), photo checks (`visual`), photo length (`length`), photo copies (`photos`), indexing (`embed`) |
| Workflows | `lcf-scrape-run`: each scheduled run as durable steps (platform × query, then maintenance). `POST /api/scrape/run`, `GET /api/scrape/runs/:id` |
| Durable Objects | `PlatformGovernor`, one per platform: evenly spaced visits across all consumers; after a block, a pause that doubles per repeat (2 h → 24 h) and recovers after 10 good visits. `POST /api/scrape/platforms/:id/unblock` |
| Browser Run | Search pages and listing pages (`kitesurf` backend quick actions) |
| Workers AI | Fact extraction (Llama 3.3 70B), photo check (Llama 4 Scout), embeddings (bge-m3, multilingual) |
| AI Gateway | `luxury-coat-finder`: logs, cost and latency per model, 7-day cache, 120 calls/min cap; calls tagged with kind and product |
| Vectorize | `lcf-listings`: meaning-based search, similar coats, cross-platform duplicates |
| R2 + Images | Candidate photos stored once, served resized as WebP (`/img/<id>/<n>?w=`) |
| Containers | `lcf-fashion-model` Worker (`containers/fashion-model`): Marqo FashionSigLIP reads coat length from the main photo; a clear "short" (margin ≥ 0.25) hides the listing. Built on Cloudflare by Workers Builds; reached through the `FASHION_MODEL` service binding |
| Analytics Engine | `lcf_events`: search pages, page reads, blocks, removals, photo checks, price changes, alerts |
| Secrets Store | Owner token (`lcf_admin_token`), optional alert webhook |
| Access | Sign-in for the owner pages |
| Rate limiting | 100 requests/min per IP on `/api/*` and `/mcp` |

Health at a glance: `GET /api/stats/health` (also on the Platforms page).

## Access

Public: search, product pages, facets, platforms, stats, health, photos.

Owner only: `/api/me/*` (preferences, saved coats, alerts), `/api/scrape/*` (runs, maintenance, single URLs) and `/mcp`. Two ways in:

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
├── tests/                    # vitest: parsers and search
├── schema.sql                # base schema + platform seeds
├── migrations/               # D1 migrations, applied after schema.sql
└── wrangler.toml
```

## Getting started

Prerequisites: Node.js 22.12+ (required by Wrangler 4), a Cloudflare account, `npx wrangler login`.

```bash
npm install

# Local database: base schema, then migrations
npm run db:init

# Local owner token
echo "ADMIN_TOKEN=local-test-token" > .dev.vars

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

Before a data-changing migration, note the time: D1 Time Travel can restore the database to it (`npx wrangler d1 time-travel restore luxury-coat-finder --timestamp=<ISO time>`).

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

Create or rotate one with the `cf` CLI (the body is a JSON array):

```bash
cf secrets-store stores list
cf secrets-store secrets create <store-id> --body '[{"name":"lcf_alert_webhook_url","value":"https://ntfy.sh/<private-topic>","scopes":["workers"]}]'
cf secrets-store secrets list --store-id <store-id>
```

Secrets Store values are write-only: Cloudflare will not show them again, so keep the owner token in a password manager. In local dev, `ADMIN_TOKEN` / `ALERT_WEBHOOK_URL` in `.dev.vars` are used instead.

After a deploy that changes the parsers, run maintenance once to re-parse stored listings and backfill detail reads:

```bash
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" \
  "https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/api/scrape/maintenance?backfill=200"
```

## API

Public:

| Method | Path | Notes |
|---|---|---|
| GET | `/api/products/search` | Filters below. Sorted and paginated over the whole result set. |
| GET | `/api/products/facets` | Counts per platform, brand, fibre, condition, size |
| GET | `/api/products/:id` | One listing |
| GET | `/api/products/:id/similar` | Same size and a shared target fibre or brand |
| GET | `/api/products/:id/price-history` | Prices in the listing's currency |
| GET | `/api/platforms`, `/api/platforms/:id`, `/:id/stats`, `/:id/scrape-jobs` | Active platforms |
| GET | `/api/stats`, `/api/stats/realtime` | Overview |
| GET | `/api/health` | D1 / KV / R2 check |

Owner (bearer token):

| Method | Path | Notes |
|---|---|---|
| GET | `/api/me` | Token check |
| GET, PUT | `/api/me/preferences` | Materials, excluded colours, EU size, min length, max price (CHF cents), brands, conditions, notifications |
| GET, POST | `/api/me/saved` | Saving a coat queues an immediate detail read |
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
| `q` | string | Text in title, brand or description |
| `materials` | list | `cashmere`, `alpaca`, `camel_hair`, `vicuna`, `yak`, `guanaco`, `qiviut`, `llama`, `mohair`, `wool`, `silk` (any of) |
| `excludedColors` | list | Default `black`; `none` includes everything |
| `targetSizeEu` | string | EU size, matches ranges like `50-52` |
| `minLengthCm` | number | Minimum measured length |
| `strict` | bool | Hide listings with unknown size/length |
| `gender` | string | `men` (default) hides women's listings; `any` shows all |
| `includeShort` | bool | Show short styles (pea coats, bombers, puffers…) |
| `maxPriceCents` / `maxPrice` | number | CHF cents / CHF |
| `preferredBrands`, `preferredConditions`, `platforms` | list | |
| `sortBy` | string | `relevance` (default), `price_asc`, `price_desc`, `newest`, `oldest`, `discount`, `length_desc`, `material_score` |

### Ranking

Each listing gets four 0–1 scores, weighted into `totalScore`:

| Part | Weight | Rule |
|---|---|---|
| Material | 40% | 0.6 for any requested fibre, up to 1.0 with its stated share (unknown share counts as 50%) |
| Size | 25% | 1 when the size (or range) includes the target, −0.25 per size off, 0.35 if unknown |
| Length | 20% | 1 at or above the minimum, falling to 0 at 30 cm short, 0.35 if unknown |
| Colour | 15% | 0 black, 0.6 unknown, 1 otherwise |

Listings not yet confirmed as coats are multiplied by 0.85.

## Data notes

- Material percentages: a positive value is a stated share, `-1` means the fibre is mentioned without a share, `0` means not mentioned.
- `is_coat`: `1` coat, `0` not a coat (hidden from search), `NULL` not yet known.
- `enriched_at`: when the detail page was last read; `NULL` means only the search card is known.
- `gender`: `men`, `women`, `unisex` or `NULL`; `cut`: `short`, `long` or `NULL`.
- US/UK tailoring sizes are converted: `42L` / `42R` → EU 52 (chest + 10).
- Each visit tries the platform's browser engines in order (`ENGINE_ORDER`: Vinted starts on the default engine, the others on `kitesurf`), moving to the other engine on a block page or a crashed page. Detail reads are spaced per platform (Vinted 3 min apart, one search page per query, page reads queued only by maintenance). A rate-limit page pauses the platform in its `PlatformGovernor` (2 h, doubling on repeat blocks up to 24 h); a 404 page marks the listing removed.
- Platforms other than Vestiaire, Grailed, Vinted and Sanpetuna are seeded but inactive: they have no working card selectors yet.

## License

MIT

## Roadmap

- [New sources: eBay and Japan](docs/new-sources.md): analysis of eBay's public tools, the Japan plan and current source status.
- [Coat length from photos](docs/experiments/2026-12-02-zero-shot-length.md): the experiments behind the photo length check.
