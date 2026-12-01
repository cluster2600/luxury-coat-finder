import type { D1Database, R2Bucket, KVNamespace, Queue, BrowserRun, Ai, Fetcher } from '@cloudflare/workers-types';

export interface Env {
  // Database
  DB: D1Database;
  
  // Storage
  IMAGES: R2Bucket;
  
  // Cache & Sessions
  CACHE: KVNamespace;
  RATE_LIMIT: KVNamespace;
  SESSIONS: KVNamespace;
  
  // Queues
  SCRAPE_QUEUE: Queue;
  
  // Browser Rendering
  BROWSER: BrowserRun;
  
  // Workers AI
  AI: Ai;
  
  // Static assets (served by the Worker)
  ASSETS: Fetcher;

  // Environment
  ENVIRONMENT: string;
  LOG_LEVEL: string;
  MAX_CONCURRENT_SCRAPERS: string;
  SCRAPE_TIMEOUT_MS: string;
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