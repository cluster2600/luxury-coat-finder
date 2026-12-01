# Luxury Coat Finder

A personal coat hunter. It watches second-hand platforms for long coats in fine fibres (cashmere, alpaca, camel hair, vicuña) in one size, reads each listing's detail page to confirm size, length, composition and colour, and sends an alert when a real match appears.

**Live:** https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev · health check: [`/api/health`](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/api/health)

## What it does

- **Scrapes** Vestiaire Collective, Grailed and Vinted search results every 6 hours for the default queries (cashmere / alpaca / camel hair / vicuña coat, size 52). Sanpetuna listings can be added one URL at a time.
- **Searches inside men's sections**: Vestiaire `/men-clothing/coats/`, Vinted's men catalogue (`/catalog/5-men`), Grailed `/shop?query=` (Grailed ignores `q`). Queries carry no size; size is read from the listing.
- **Drops non-coats** at save time (sneakers, scarves, keychains, blazers…) using the title, then confirms with AI on the detail page.
- **Hides womenswear and short cuts by default**: gender comes from the platform URL or section, words in the title, a list of women-only brands, then the AI; cut is "short" for pea coats, car coats, bombers, puffers, cropped and duffle styles or a measured length under 95 cm. A coat described as long ranks higher when its length isn't measured.
- **Reads every candidate's detail page** (once a week at most) with Browser Rendering, and extracts facts with labelled-field parsers plus Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`, JSON schema output): coat or not, shell composition, colour, EU size, measured length, condition, sold status.
- **Checks the photos** of listings that still look like a match (coat, not womenswear, not short, no measured length, not black) with a Workers AI vision model (`@cf/meta/llama-4-scout-17b-16e-instruct`). On 35 listings with measured lengths, its "hip/thigh" and "not a coat" verdicts were always right (blazers and car coats filed as "coat"), but it called almost everything else "below the knee", 82 cm jackets included. So a photo can only mark a listing **short** (hidden), never long; it also fills a missing colour. Results are stored in `visual_facts`. Dry run on one listing: `POST /api/scrape/visual-check/:id` (owner).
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
    W -->|/api/*| API[Routes:<br/>products, platforms, stats, health<br/>me + scrape = owner token]
    W -->|everything else| A[ASSETS<br/>React SPA]
    API --> D1[(D1)]
    C[Cron 0 */6 * * *] -->|search jobs| Q[[Queue<br/>luxury-coat-scrape]]
    C --> M[Maintenance:<br/>CHF prices, re-parse,<br/>expire, re-checks]
    M -->|enrich jobs| Q
    API -->|POST /api/scrape| Q
    Q --> S[Consumer]
    S -->|search page| B[Browser Rendering]
    S -->|detail page| B
    S --> AI[Workers AI<br/>fact extraction]
    S --> D1
    S --> N[Alerts<br/>D1 + webhook]
```

Queue messages come in three kinds: `search` (one search page → save cards → queue up to 25 detail reads), `detail` (an owner-submitted URL) and `enrich` (re-read one known listing). Each consumer runs at most 3 browser sessions, with at most 2 consumers in parallel.

## Access

Public: search, product pages, facets, platforms, stats, health.

Owner only (`Authorization: Bearer <ADMIN_TOKEN>`): everything under `/api/me` (preferences, saved coats, alerts) and `/api/scrape` (manual scrapes, maintenance). In the app, paste the token on the **Preferences** page; it is kept in the browser's localStorage. If `ADMIN_TOKEN` is not set on the Worker, owner endpoints return 503.

All `/api/*` calls (except health) are limited to 100 requests per minute per IP by the Workers rate-limiting binding.

## Tech stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Cloudflare Workers (Hono)
- **Data**: D1 (SQLite), KV (FX cache), Queues, Browser Rendering, Workers AI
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

### Search filters

| Filter | Type | Description |
|---|---|---|
| `q` | string | Text in title, brand or description |
| `materials` | list | `cashmere`, `alpaca`, `camel_hair`, `vicuna`, `wool`, `silk` (any of) |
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
- Detail reads are spaced per platform (Vinted 60 s apart, queued only by maintenance). A rate-limit page sets a 2-hour per-platform pause (`blocked:<platform>` in KV); a 404 page marks the listing removed.
- Platforms other than Vestiaire, Grailed, Vinted and Sanpetuna are seeded but inactive: they have no working card selectors yet.

## License

MIT
