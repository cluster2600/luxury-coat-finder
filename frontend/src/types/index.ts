export type MaterialType =
  | 'vicuna'
  | 'cashmere'
  | 'alpaca'
  | 'camel_hair'
  | 'yak'
  | 'guanaco'
  | 'qiviut'
  | 'llama'
  | 'mohair'
  | 'wool'
  | 'silk';

export type SortBy =
  | 'relevance'
  | 'price_asc'
  | 'price_desc'
  | 'newest'
  | 'oldest'
  | 'bargain'
  | 'discount'
  | 'length_desc'
  | 'material_score';

export interface SearchFilters {
  maker?: string;
  q: string;
  materials: MaterialType[];
  excludedColors: string[];
  targetSizeEu: string;
  targetSizeUs: string | null;
  targetSizeUk: string | null;
  minLengthCm: number;
  maxPriceCents: number | null;
  preferredBrands: string[];
  preferredConditions: string[];
  shipsToCountry: string | null;
  platforms: string[];
  /** Coat styles: double_breasted, single_breasted, belted. */
  styles: string[];
  /** Garment category: 'coat' (default), 'suit', or 'any'. */
  garment?: string;
  /** Tailoring length suffix: 'L' | 'R' | 'S' (e.g. 52 Long). */
  sizeLength?: string;
  /** Hide listings whose size or length is unknown. */
  strict: boolean;
  sortBy: SortBy;
  sortOrder: 'asc' | 'desc';
  page: number;
  limit: number;
}

interface DirectoryEntry {
  id: number;
  name: string;
  url: string;
  notes: string;
  links: { label: string; url: string }[];
  checked_on: string;
}

export interface Shop extends DirectoryEntry {
  country: string;
  kind: 'resale' | 'market' | 'retail' | 'outlet' | 'tailor';
  priority: number;
  location: string;
  channel: string;
  online: number;
  focus: string;
  armani: string;
}

export interface ShopFind extends DirectoryEntry {
  photo_url: string | null;
  photo_rotation: number;
  maker_id: string | null;
  shop_id: number | null;
  shop: string | null;
  country: string | null;
  category: 'resale52' | 'new52' | 'conflict' | 'other' | 'uncertain' | 'coat' | 'single' | 'jacket';
  status: 'listed' | 'sold' | 'ended';
  currency: string;
  price_cents: number;
  size_evidence: string;
  jacket_cm: string | null;
  trousers_cm: string | null;
  offer: string;
}

export interface ShopDirectory {
  shops: Shop[];
  finds: ShopFind[];
}

export interface Platform {
  id: string;
  name: string;
  displayName: string;
  baseUrl?: string;
  logoUrl?: string | null;
  isActive?: boolean;
  productCount?: number;
}

export interface Product {
  id: string;
  platformId: string;
  platform?: Platform | null;
  externalId?: string;
  url: string;
  title: string;
  brand: string | null;
  model?: string | null;
  description?: string | null;

  materialCashmerePct: number;
  materialAlpacaPct: number;
  materialCamelHairPct: number;
  materialYakPct?: number;
  materialGuanacoPct?: number;
  materialQiviutPct?: number;
  materialLlamaPct?: number;
  materialMohairPct?: number;
  materialVicunaPct: number;
  /** Vicuña read on a label of a listing whose seller never mentioned it. */
  vicunaHidden?: boolean;
  /** "G. Armani exclusive for MILANO VICE" boutique label read in the photos. */
  milanoVice?: boolean;
  listingChecked?: boolean;
  seller?: { source?: 'inventory' | 'detail' | 'unverified' | 'card' | 'legacy'; brand?: string; raw_size?: string; size_eu?: string; size_length?: string };
  suitSet?: 'complete' | 'jacket' | 'trousers' | 'unknown';
  closure?: 'single' | 'double' | null;
  styleSource?: 'text' | 'photo' | null;
  armaniDate?: {
    from: number | null; to: number | null; claimed: string | null; confidence: string;
    cues: string[]; conflicts: string[]; bounds: string[]; photos: number[];
    reissue: boolean; candidate: boolean;
  } | null;
  comparableCents?: number | null;
  comparableCount?: number | null;
  belowMarketPct?: number | null;
  visualLeads?: { photo: number; lead: string }[];
  galleryVersion?: number;
  labelStatus?: string;
  reviewReason?: string | null;
  /** Hidden-gem score 0–100: label truth vs the ad's claims. */
  hiddenGemScore?: number | null;
  hiddenGemReasons?: string[];
  /** Ralph Lauren line read off the neck label (purple_label, polo, rrl…). */
  /** Working (surgeon's) cuffs: true = open vent read/stated, false = faux, null = unknown. */
  workingCuffs?: boolean | null;
  rlLine?: string | null;
  /** Country on a printed "Made in …" care-label line, normalised. */
  labelOrigin?: string | null;
  /** "Made in Mexico of USA fabric": sewn abroad from US cloth, not USA-made. */
  labelOriginOfUsaFabric?: boolean;
  /** Fit-tab words read off the label ("Custom Slim Fit"…). */
  rlFit?: string | null;
  /** Fur on the collar / inside the coat; furKind = mink, fox… ('faux' for imitation). */
  furCollar?: boolean;
  furLining?: boolean;
  furKind?: string | null;
  materialWoolPct: number;
  materialSilkPct: number;
  materialOther: string[];
  materialLabels?: string[];

  colorPrimary?: string | null;
  colorSecondary?: string | null;
  colorHex?: string | null;
  isBlack?: boolean;

  /** 'coat' (default) or 'suit'. */
  garment?: string;
  /** Tailoring length suffix as stated: 'L' | 'R' | 'S'. */
  sizeLength?: string | null;
  sizeEu: string | null;
  sizeUs?: string | null;
  sizeUk?: string | null;
  sizeIt?: string | null;
  sizeFr?: string | null;
  sizeJp?: string | null;
  sizeFit?: string | null;

  lengthCm: number | null;
  chestCm?: number | null;
  shoulderCm?: number | null;
  sleeveCm?: number | null;

  priceOriginalCents: number | null;
  priceCurrentCents: number | null;
  priceCurrency: string;
  discountPct?: number;
  /** Price converted to CHF (cents). */
  priceChfCents?: number | null;
  /** CHF price, e.g. "CHF 1,295". */
  formattedPrice?: string;
  formattedOriginalPrice?: string | null;
  /** Price in the listing's own currency, e.g. "$1,620". */
  formattedSourcePrice?: string | null;
  discountLabel?: string;

  isCoat?: boolean | null;
  sizeConfirmed?: boolean;
  lengthConfirmed?: boolean;
  enrichedAt?: string | null;

  condition: string | null;
  conditionNotes?: string | null;

  imageUrls: string[];
  thumbnailUrl: string | null;
  /** Platform CDN originals, used when a stored (/img) photo fails to load. */
  sourceImageUrls?: string[];
  /** Text read from the listing photos (sewn-in labels and other legible text). */
  labelFacts?: LabelFactsText | null;
  /** Corrections the photo label reading made to the seller's listing. */
  labelCorrections?: LabelCorrection[];
  /** The label in the photos contradicts the seller (composition, size, brand…). */
  mislabeled?: boolean;
  labelCheckedAt?: string | null;

  sellerLocation: string | null;
  shipsTo: string[];
  shippingCostCents?: number | null;
  shipsFrom?: string | null;

  listedAt: string | null;
  scrapedAt?: string;
  lastSeenAt?: string;
  isActive?: boolean;
  isSold?: boolean;

  materialScore?: number;
  sizeScore?: number;
  lengthScore?: number;
  colorScore?: number;
  totalScore: number;
}

export interface SearchResult {
  products: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  queryTimeMs: number;
}

export interface ProductCardProps {
  product: Product;
  isSaved?: boolean;
  onSave?: (id: string) => void;
  onUnsave?: (id: string) => void;
  onClick?: (product: Product) => void;
  variant?: 'default' | 'compact';
  style?: React.CSSProperties;
}

export interface ScrapeJob {
  id: string;
  platformId: string;
  jobType?: 'search' | 'detail' | 'refresh';
  status: 'pending' | 'running' | 'completed' | 'failed';
  searchQuery?: string | null;
  productsFound?: number;
  productsNew?: number;
  productsUpdated?: number;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  durationMs?: number | null;
}

/** One correction the photo label reading made to the seller's listing. */
export interface LabelCorrection {
  field: string;
  from: unknown;
  to: unknown;
  photos?: number[];
}

/** Text transcribed from a listing's photos by the label reader (Worker queue). */
export interface LabelFactsText {
  composition_text?: string | null;
  size_text?: string | null;
  brand_text?: string | null;
  line_text?: string | null;
  origin_text?: string | null;
  model_text?: string | null;
  /** Every label transcription joined with " | ". */
  text?: string | null;
  /** 1-based photo numbers that showed a label. */
  photos?: number[];
  readings?: { photo: number; text: string; reviewed?: boolean }[];
}

export interface UserPreferences {
  targetMaterials: string[];
  excludedColors: string[];
  targetSizeEu: string;
  minLengthCm: number;
  /** CHF cents */
  maxPriceCents: number | null;
  preferredBrands: string[];
  preferredConditions: string[];
  suitAlert: 'off' | 'long' | 'measured' | 'any';
  suitDouble: boolean;
  notificationsEnabled: boolean;
}

/** A formatted product returned by /api/me/saved, plus when it was saved. */
export interface SavedProduct extends Product {
  savedAt: string;
  notes?: string | null;
}

export type AlertKind = 'new_match' | 'price_drop' | 'sold';

export interface Alert {
  id: string;
  kind: AlertKind;
  currentMatch: boolean | null;
  productId: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  product: Product | null;
}

export interface Facets {
  platforms: Record<string, number>;
  brands: Record<string, number>;
  materials: Record<string, number>;
  conditions: Record<string, number>;
  sizes: Record<string, number>;
}

export interface ApiResponse<T> {
  data: T | null;
  error: string | null;
  meta?: {
    timestamp?: string;
    requestId?: string;
    [key: string]: unknown;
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
