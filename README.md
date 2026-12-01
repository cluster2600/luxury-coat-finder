# Luxury Coat Finder

A comprehensive luxury coat search engine that finds cashmere, alpaca, vicuña, and camel hair coats across 20+ major resale platforms. Built on Cloudflare's edge network for global performance.

**Live:** https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev · health check: [`/api/health`](https://luxury-coat-finder.career-ops-kitesurf-worker.workers.dev/api/health)

## Architecture

A single Cloudflare Worker serves both the API (Hono, under `/api/*`) and the React SPA (static assets from `dist/frontend`, with SPA fallback).

```mermaid
flowchart LR
    U[Browser] --> W[Worker<br/>Hono router]
    W -->|/api/*| API[Routes:<br/>products, platforms,<br/>scrape, users, stats, health]
    W -->|everything else| A[ASSETS<br/>React SPA]
    API --> D1[(D1<br/>products, jobs, users)]
    API --> KV[(KV<br/>cache, rate limit, sessions)]
    API -->|POST /api/scrape| Q[[Queue<br/>luxury-coat-scrape]]
    C[Cron 0 */6 * * *] --> Q
    Q --> S[Queue consumer<br/>scraper service]
    S --> B[Browser Rendering]
    S --> AI[Workers AI]
    S --> D1
    S --> R2[(R2<br/>images)]
    Q -.failures.-> DLQ[[luxury-coat-scrape-dlq]]
```

- **Rate limiting**: 100 requests/minute per IP on `/api/*`, stored in KV (fails open if KV errors).
- **Scrape queue**: batches of 10, at most 3 jobs in parallel. Failed jobs are recorded in D1 and acknowledged, so a broken listing cannot loop forever.

## Features

- **Multi-platform search**: Searches Vestiaire Collective, The RealReal, Grailed, Farfetch Pre-Owned, Net-a-Porter Pre-Owned, SSENSE Pre-Owned, MyTheresa Pre-Owned, MatchesFashion Pre-Owned, and 12+ more platforms
- **Smart filtering**: Filter by material composition (%), exact size (EU 52), length (120cm+), color (excludes black by default), condition, price, and platform
- **Real-time scraping**: Uses Cloudflare Browser Rendering for JavaScript-heavy sites
- **Price tracking**: Get alerts when prices drop on saved coats
- **Global shipping**: See only coats that ship to your country
- **Authentication guaranteed**: All listings from verified platforms

## Tech Stack

- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Cloudflare Workers (Hono framework)
- **Database**: Cloudflare D1 (SQLite)
- **Storage**: Cloudflare R2 (images), KV (cache/sessions)
- **Queue**: Cloudflare Queues (async scraping)
- **Browser**: Cloudflare Browser Rendering (Puppeteer)
- **AI**: Workers AI (material/color detection)
- **Deployment**: one Cloudflare Worker with static assets (`*.workers.dev`)

## Project Structure

```
luxury-coat-finder/
├── frontend/                 # React frontend (built to dist/frontend, served by the Worker)
│   ├── src/
│   │   ├── components/       # Reusable UI components
│   │   ├── pages/            # Page components
│   │   ├── hooks/            # Custom React hooks
│   │   ├── utils/            # Utility functions
│   │   ├── types/            # TypeScript types
│   │   └── styles/           # Global styles
│   └── public/               # Static assets
├── src/worker/               # Cloudflare Worker backend
│   ├── routes/               # API routes
│   ├── services/             # Business logic (scraper)
│   ├── utils/                # Worker utilities
│   ├── types.ts              # Worker types
│   ├── index.ts              # Worker entry point
│   └── queue-consumer.ts     # Queue consumer
├── schema.sql                # Database schema
├── wrangler.toml             # Cloudflare configuration
└── package.json
```

## Getting Started

### Prerequisites

- Node.js 20+
- Cloudflare account
- Wrangler CLI (`npm install -g wrangler`)

### Installation

```bash
# Clone and install dependencies
cd luxury-coat-finder
npm install

# Set up Cloudflare resources
wrangler d1 create luxury-coat-finder
wrangler r2 bucket create luxury-coat-images
wrangler kv namespace create CACHE
wrangler kv namespace create RATE_LIMIT
wrangler kv namespace create SESSIONS
wrangler queues create luxury-coat-scrape
wrangler queues create luxury-coat-scrape-dlq
```

### Configuration

1. Update `wrangler.toml` with your resource IDs
2. Run database migration:
   ```bash
   wrangler d1 execute luxury-coat-finder --local --file=schema.sql
   ```

### Development

```bash
# Start frontend dev server
npm run dev

# In another terminal, start worker dev server
wrangler dev
```

### Deployment

The production site is a single Worker; the frontend must be built first because `wrangler.toml` serves `dist/frontend` as static assets.

```bash
npm run build:frontend   # vite build -> dist/frontend
npx wrangler deploy      # deploys the Worker + assets, cron, queue consumer
npm run db:prod          # only when schema.sql changes (runs against remote D1)
```

> Note: the `npm run deploy` script still targets Cloudflare Pages (`wrangler pages deploy`) from an earlier setup. Use `wrangler deploy` as above.

## API Endpoints

### Products
- `GET /api/products/search` - Search coats with filters
- `GET /api/products/:id` - Get single product
- `GET /api/products/:id/similar` - Get similar products
- `GET /api/products/:id/price-history` - Get price history
- `GET /api/products/facets` - Get filter facets

### Platforms
- `GET /api/platforms` - List all platforms
- `GET /api/platforms/:id` - Get platform details
- `GET /api/platforms/:id/stats` - Get platform statistics
- `GET /api/platforms/:id/scrape-jobs` - Get recent scrape jobs

### Scraping
- `POST /api/scrape` - Trigger new scrape job
- `GET /api/scrape/jobs` - List scrape jobs
- `GET /api/scrape/jobs/:id` - Get job status
- `POST /api/scrape/jobs/:id/cancel` - Cancel job
- `POST /api/scrape/jobs/:id/retry` - Retry failed job
- `POST /api/scrape/detail` - Scrape single product detail

### Users
- `GET /api/users/:userId/preferences` - Get preferences
- `PATCH /api/users/:userId/preferences` - Update preferences
- `GET /api/users/:userId/saved` - Get saved products
- `POST /api/users/:userId/saved` - Save product
- `DELETE /api/users/:userId/saved/:productId` - Unsave product

### Stats
- `GET /api/stats` - Overview statistics
- `GET /api/stats/realtime` - Real-time dashboard stats

## Search Filters

| Filter | Type | Description |
|--------|------|-------------|
| `materials` | array | `cashmere`, `alpaca`, `camel_hair`, `vicuna`, `wool`, `silk` |
| `excludedColors` | array | Colors to exclude (default: `black`) |
| `targetSizeEu` | string | EU size (default: `52`) |
| `minLengthCm` | number | Minimum length in cm (default: `120`) |
| `maxPriceCents` | number | Maximum price in cents |
| `preferredBrands` | array | Brand names to include |
| `preferredConditions` | array | Condition filters |
| `shipsToCountry` | string | ISO country code |
| `platforms` | array | Platform IDs to search |
| `sortBy` | string | `relevance`, `price_asc`, `price_desc`, `newest`, `oldest`, `discount`, `length_desc`, `material_score` |
| `sortOrder` | string | `asc`, `desc` |

## Supported Platforms

### Tier 1 (Priority 1) - Major Luxury Resale
- Vestiaire Collective
- The RealReal
- Grailed
- Farfetch Pre-Owned
- Net-a-Porter Pre-Owned
- SSENSE Pre-Owned
- MyTheresa Pre-Owned
- MatchesFashion Pre-Owned

### Tier 2 (Priority 2) - Specialized Resale
- Rebag
- Fashionphile
- Videdressing
- Luxury Garage Sale
- StockX
- GOAT

### Tier 3 (Priority 3) - General Marketplaces
- eBay Luxury
- Poshmark
- Depop
- Vinted
- ThredUp

### Outlet / Archive
- YOOX
- The Outnet

## Material Detection

The system automatically detects material composition from product titles and descriptions using multilingual keyword matching:

- **Vicuña** (weight: 1.5) - World's rarest fiber
- **Cashmere** (weight: 1.0) - Ultra-soft luxury
- **Alpaca** (weight: 1.0) - Lightweight warmth
- **Camel Hair** (weight: 1.0) - Natural temperature control
- **Wool** (weight: 1.0) - Classic warmth
- **Silk** (weight: 1.0) - Luxurious sheen

Keywords supported in: English, French, German, Italian, Spanish, Japanese, Chinese, Korean

## Scoring Algorithm

Products are scored based on:
- **Material match** (40%): Percentage of target materials present
- **Size match** (25%): How close to target size (EU 52)
- **Length match** (20%): How well it meets minimum length (120cm)
- **Color match** (15%): 0 if black, 1 otherwise

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `ENVIRONMENT` | Environment name | `production` |
| `LOG_LEVEL` | Logging level | `info` |
| `MAX_CONCURRENT_SCRAPERS` | Max parallel scrapers | `5` |
| `SCRAPE_TIMEOUT_MS` | Scrape timeout | `120000` |

## Cron Jobs

- **Every 6 hours** (`0 */6 * * *`): queues scrapes on Vestiaire Collective, Grailed and Vinted for five default queries (cashmere / alpaca / camel hair / vicuña / "luxury coat", size 52). A platform+query pair is skipped if a job is already pending or running from the last 6 hours.

## License

MIT