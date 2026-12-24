import type { D1Database, R2Bucket, KVNamespace, Queue, BrowserRun, Ai, Fetcher, RateLimit, DurableObjectNamespace, AnalyticsEngineDataset, ImagesBinding, Workflow, VectorizeIndex } from '@cloudflare/workers-types';
import type { PlatformGovernor } from './governor';

export interface Env {
  // Database
  DB: D1Database;

  // Listing photos (R2) and on-the-fly resizing (Images)
  PHOTOS: R2Bucket;
  IMAGES: ImagesBinding;

  // Cache (FX rates)
  CACHE: KVNamespace;

  // Workers rate-limiting binding (per-IP API limit)
  API_RATE_LIMITER: RateLimit;

  // One Durable Object per platform: visit spacing and pause after blocks
  GOVERNOR: DurableObjectNamespace<PlatformGovernor>;

  // Listing embeddings (Vectorize index lcf-listings, bge-m3, 1024 dims)
  VECTORIZE: VectorizeIndex;

  // Marqo FashionSigLIP container (experiment): service binding to the lcf-fashion-model Worker
  FASHION_MODEL: Fetcher;

  // Durable scraping runs (Workflows)
  SCRAPE_RUN: Workflow<import('./workflows/scrape-run').ScrapeRunParams>;

  // Analytics Engine dataset for scraping events (optional: absent in tests)
  METRICS?: AnalyticsEngineDataset;

  // Queues
  SCRAPE_QUEUE: Queue<ScrapeQueueMessage>;
  
  // Browser Rendering
  BROWSER: BrowserRun;
  
  // Workers AI
  AI: Ai;
  
  // Static assets (served by the Worker)
  ASSETS: Fetcher;

  // Environment
  LOCAL_MODE?: boolean;
  ENVIRONMENT: string;
  LOG_LEVEL: string;
  MAX_CONCURRENT_SCRAPERS: string;
  SCRAPE_TIMEOUT_MS: string;

  // Secrets Store bindings (production). Values are read with `await binding.get()`.
  /** Owner bearer token for /api/me and /api/scrape (secret `lcf_admin_token`). */
  ADMIN_TOKEN_STORE?: SecretsStoreBinding;
  /** Optional ntfy-compatible alert webhook URL (secret `lcf_alert_webhook_url`). */
  ALERT_WEBHOOK_STORE?: SecretsStoreBinding;

  // Cloudflare Access sign-in (vars in wrangler.toml; not secret)
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;

  // Plain secrets: fallback for local dev (.dev.vars) or `wrangler secret put`.
  ADMIN_TOKEN?: string;
  ALERT_WEBHOOK_URL?: string;
}

/** A Secrets Store secret bound to the Worker. */
export interface SecretsStoreBinding {
  get(): Promise<string>;
}

/** Raw user_preferences row (single owner, user_id = 'me'). */
export interface UserPreferencesRow {
  id: string;
  user_id: string;
  target_materials: string;
  excluded_colors: string;
  target_size_eu: string | null;
  min_length_cm: number | null;
  max_price_cents: number | null;
  preferred_brands: string;
  preferred_conditions: string;
  suit_alert: Preferences['suitAlert'];
  suit_double: number;
  notifications_enabled: number;
}

/** Parsed preferences, as used by the API and the alert matcher. */
export interface Preferences {
  targetMaterials: string[];
  excludedColors: string[];
  targetSizeEu: string;
  minLengthCm: number;
  /** CHF cents */
  maxPriceCents: number | null;
  preferredBrands: string[];
  preferredConditions: string[];
  suitAlert?: 'off' | 'long' | 'measured' | 'any';
  suitDouble?: boolean;
  notificationsEnabled: boolean;
}

/** Raw scrape_jobs row as D1 returns it. */
export interface ScrapeJobRow {
  id: string;
  platform_id: string;
  job_type: string;
  status: string;
  search_query: string | null;
  search_params: string | null;
  products_found: number;
  products_new: number;
  products_updated: number;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
}

// Platform configuration
export interface PlatformConfig {
  id: string;
  name: string;
  displayName: string;
  baseUrl: string;
  searchUrlTemplate: string;
  logoUrl: string;
  isActive: boolean;
  scrapePriority: number;
  rateLimitRpm: number;
  requiresBrowser: boolean;
  selectorConfig: SelectorConfig;
}

export interface SelectorConfig {
  productCard: string;
  title: string;
  price: string;
  brand: string;
  image: string;
  link: string;
  condition?: string;
  size?: string;
  location?: string;
  pagination?: string;
  nextPage?: string;
}

// Product data
export interface ProductData {
  id: string;
  platformId: string;
  externalId: string;
  url: string;
  title: string;
  brand: string | null;
  model: string | null;
  description: string | null;
  
  materialCashmerePct: number;
  materialAlpacaPct: number;
  materialCamelHairPct: number;
  materialVicunaPct: number;
  materialWoolPct: number;
  materialSilkPct: number;
  materialOther: string;
  
  colorPrimary: string | null;
  colorSecondary: string | null;
  colorHex: string | null;
  isBlack: number;
  
  /** 'coat' (default) or 'suit' — the second garment category. */
  garment?: string | null;
  /** Tailoring length suffix as stated: 'L' | 'R' | 'S' (e.g. 52L, 42L). */
  sizeLength?: string | null;

  /** Hidden-gem score 0–100: label truth vs the ad's claims (utils/gem). */
  hiddenGemScore?: number | null;
  hiddenGemReasons?: string | null;

  sizeEu: string | null;
  sizeUs: string | null;
  sizeUk: string | null;
  sizeIt: string | null;
  sizeFr: string | null;
  sizeJp: string | null;
  sizeMeasuredChestCm: number | null;
  sizeMeasuredWaistCm: number | null;
  sizeMeasuredLengthCm: number | null;
  sizeMeasuredSleeveCm: number | null;
  sizeFit: string | null;
  
  lengthCm: number | null;
  chestCm: number | null;
  shoulderCm: number | null;
  sleeveCm: number | null;
  
  priceOriginalCents: number | null;
  priceCurrentCents: number | null;
  priceCurrency: string;
  discountPct: number;
  
  condition: string | null;
  conditionNotes: string | null;
  
  imageUrls: string;
  thumbnailUrl: string | null;
  
  sellerLocation: string | null;
  shipsTo: string;
  shippingCostCents: number | null;
  shipsFrom: string | null;
  
  listedAt: string | null;
  scrapedAt: string;
  lastSeenAt: string;
  isActive: number;
  isSold: number;
  
  materialScore: number;
  sizeScore: number;
  lengthScore: number;
  colorScore: number;
  totalScore: number;
}

// Search filters
export interface SearchFilters {
  maker?: string;
  q?: string;
  materials?: string[];
  excludedColors?: string[];
  targetSizeEu?: string;
  targetSizeUs?: string;
  targetSizeUk?: string;
  minLengthCm?: number;
  maxPriceCents?: number;
  preferredBrands?: string[];
  preferredConditions?: string[];
  shipsToCountry?: string;
  platforms?: string[];
  /** Hide listings whose size/length are unknown instead of ranking them lower. */
  strict?: boolean;
  /** 'men' (default) hides women's listings; 'any' shows everything. */
  gender?: 'men' | 'any';
  /** Show short styles (pea coats, bombers, puffers…); hidden by default. */
  includeShort?: boolean;
  /** Garment category: 'coat' (default), 'suit', or 'any'. */
  garment?: 'coat' | 'suit' | 'any';
  /** Tailoring length suffix filter: 'L' | 'R' | 'S' (e.g. 52 Long). */
  sizeLength?: string;
  /** Coat styles, any of: double_breasted, single_breasted, belted. */
  styles?: string[];
  /** Internal: product id -> similarity for the text query (from Vectorize). */
  semanticIds?: Map<string, number>;
  localFts?: boolean;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

// Scrape job
export interface ScrapeJobData {
  id: string;
  platformId: string;
  jobType: 'search' | 'detail' | 'refresh';
  status: 'pending' | 'running' | 'completed' | 'failed';
  searchQuery: string | null;
  searchParams: string | null;
  productsFound: number;
  productsNew: number;
  productsUpdated: number;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
}

// Queue messages
export interface ScrapeQueueMessage {
  /**
   * 'search' (default): scrape a search page, save cards, queue enrichment.
   * 'detail': user-submitted product URL (has a scrape_jobs row).
   * 'enrich': re-read one known product's detail page (no scrape_jobs row).
   */
  kind?: 'search' | 'detail' | 'enrich' | 'visual' | 'photos' | 'embed' | 'length' | 'label' | 'style';
  /** For 'embed': a batch of listings to (re)index. */
  productIds?: string[];
  productId?: string;
  jobId: string;
  platformId: string;
  searchQuery: string;
  searchParams?: Record<string, unknown>;
  maxPages?: number;
  useBrowser?: boolean;
  priority?: number;
}

// API Response types
export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
  meta?: {
    timestamp: string;
    requestId: string;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// Material detection
export interface MaterialMatch {
  type: string;
  percentage: number;
  confidence: number;
  matchedKeywords: string[];
}

export interface ColorMatch {
  primary: string;
  secondary: string | null;
  hex: string | null;
  isBlack: boolean;
  confidence: number;
}

export interface SizeMatch {
  eu: string | null;
  us: string | null;
  uk: string | null;
  it: string | null;
  fr: string | null;
  jp: string | null;
  measured: {
    chest: number | null;
    waist: number | null;
    length: number | null;
    sleeve: number | null;
  } | null;
  fit: string | null;
  confidence: number;
}