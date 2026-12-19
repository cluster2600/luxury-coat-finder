import type {
  Product,
  SearchFilters,
  SearchResult,
  ShopDirectory,
  Platform,
  ScrapeJob,
  UserPreferences,
  SavedProduct,
  Alert,
  Facets,
  ApiResponse,
} from '../types';

const API_BASE = '/api';
const TOKEN_KEY = 'lcf_admin_token';

// ---------------------------------------------------------------------------
// Owner token (single-user tool). Storage can be unavailable (private mode,
// blocked site data), so every access is guarded.
// ---------------------------------------------------------------------------

const tokenListeners = new Set<() => void>();

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore: the token simply won't persist.
  }
  tokenListeners.forEach(listener => listener());
}

export function onTokenChange(listener: () => void): () => void {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
}

export interface ApiResult<T> extends ApiResponse<T> {
  status: number;
}

class ApiClient {
  constructor(private baseUrl: string = API_BASE) {}

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResult<T>> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        ...options,
        headers: { ...headers, ...(options.headers as Record<string, string> | undefined) },
      });

      let body: any = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }

      if (!response.ok) {
        return {
          data: null,
          error: body?.error || `HTTP ${response.status}: ${response.statusText}`,
          status: response.status,
        };
      }

      return { data: (body?.data ?? body) as T, error: null, meta: body?.meta, status: response.status };
    } catch (error) {
      return {
        data: null,
        error: error instanceof Error ? error.message : 'Network error',
        status: 0,
      };
    }
  }

  // Products -----------------------------------------------------------------
  async searchProducts(filters: SearchFilters, signal?: AbortSignal): Promise<ApiResult<SearchResult>> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value === undefined || value === null || value === '') return;
      if (key === 'strict') {
        if (value) params.set('strict', 'true');
        return;
      }
      if (Array.isArray(value)) {
        if (value.length > 0) params.set(key, value.join(','));
        else if (key === 'excludedColors') params.set(key, 'none');
      } else {
        params.set(key, String(value));
      }
    });
    return this.request<SearchResult>(`/products/search?${params.toString()}`, { signal });
  }

  getProduct(id: string) {
    return this.request<Product>(`/products/${encodeURIComponent(id)}`);
  }

  getSimilarProducts(id: string, limit = 12) {
    return this.request<Product[]>(`/products/${encodeURIComponent(id)}/similar?limit=${limit}`);
  }

  getPriceHistory(productId: string) {
    return this.request<Array<{ price_cents: number; currency: string; recorded_at: string }>>(
      `/products/${encodeURIComponent(productId)}/price-history`
    );
  }

  getFacets() {
    return this.request<Facets>('/products/facets');
  }

  getShopDirectory(signal?: AbortSignal) {
    return this.request<ShopDirectory>('/shops?v=28', { signal });
  }

  // Platforms ----------------------------------------------------------------
  async getPlatforms(): Promise<ApiResult<Platform[]>> {
    const res = await this.request<Array<Record<string, any>>>('/platforms');
    return { ...res, data: res.data ? res.data.map(normalisePlatform) : null };
  }

  // Scraping (owner only) ------------------------------------------------------
  triggerScrape(platformId: string, query: string, maxPages = 2) {
    return this.request<ScrapeJob>('/scrape', {
      method: 'POST',
      body: JSON.stringify({ platformId, query, maxPages }),
    });
  }

  scrapeDetail(platformId: string, productUrl: string) {
    return this.request<{ jobId: string; productId: string }>('/scrape/detail', {
      method: 'POST',
      body: JSON.stringify({ platformId, productUrl }),
    });
  }

  getScrapeJobs(platformId?: string, limit = 50) {
    const params = new URLSearchParams();
    if (platformId) params.set('platformId', platformId);
    params.set('limit', String(limit));
    return this.request<ScrapeJob[]>(`/scrape/jobs?${params.toString()}`);
  }

  // Owner (/api/me) ------------------------------------------------------------
  getMe() {
    return this.request<{ authenticated: boolean; local?: boolean }>('/me');
  }

  getPreferences() {
    return this.request<UserPreferences>('/me/preferences');
  }

  updatePreferences(preferences: UserPreferences) {
    return this.request<UserPreferences>('/me/preferences', {
      method: 'PUT',
      body: JSON.stringify(preferences),
    });
  }

  getSavedProducts() {
    return this.request<SavedProduct[]>('/me/saved');
  }

  saveProduct(productId: string, notes?: string) {
    return this.request<unknown>('/me/saved', {
      method: 'POST',
      body: JSON.stringify({ productId, notes }),
    });
  }

  unsaveProduct(productId: string) {
    return this.request<unknown>(`/me/saved/${encodeURIComponent(productId)}`, { method: 'DELETE' });
  }

  getAlerts(limit = 50) {
    return this.request<Alert[]>(`/me/alerts?limit=${limit}`);
  }

  markAllAlertsRead() {
    return this.request<unknown>('/me/alerts/read-all', { method: 'POST' });
  }

  // Misc -----------------------------------------------------------------------
  getStats() {
    return this.request<{
      overview?: { totalProducts: number; totalPlatforms: number; lastScrape: string | null };
      [key: string]: unknown;
    }>('/stats');
  }

  healthCheck() {
    return this.request<{ status: string; timestamp: string }>('/health');
  }
}

/** /api/platforms returns raw D1 rows (snake_case); accept either shape. */
function normalisePlatform(row: Record<string, any>): Platform {
  return {
    id: row.id,
    name: row.name,
    displayName: row.displayName ?? row.display_name ?? row.name,
    baseUrl: row.baseUrl ?? row.base_url,
    logoUrl: row.logoUrl ?? row.logo_url ?? null,
    isActive: Boolean(row.isActive ?? row.is_active ?? true),
    productCount: row.productCount ?? row.product_count,
  };
}

export const api = new ApiClient();

// Helper to build search URL for sharing
export function buildSearchUrl(filters: SearchFilters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.maker) params.set('maker', filters.maker);
  params.set('materials', filters.materials.join(','));
  if (filters.garment) params.set('garment', filters.garment);
  if (filters.sizeLength) params.set('sizeLength', filters.sizeLength);
  params.set('excludedColors', filters.excludedColors.join(','));
  params.set('sizeEu', filters.targetSizeEu || 'any');
  if (filters.minLengthCm || filters.minLengthCm === 0) params.set('minLength', String(filters.minLengthCm));
  if (filters.maxPriceCents) params.set('maxPrice', String(filters.maxPriceCents / 100));
  if (filters.preferredBrands.length > 0) params.set('brands', filters.preferredBrands.join(','));
  if (filters.preferredConditions.length > 0) params.set('conditions', filters.preferredConditions.join(','));
  if (filters.shipsToCountry) params.set('shipsTo', filters.shipsToCountry);
  if (filters.platforms.length > 0) params.set('platforms', filters.platforms.join(','));
  if (filters.styles?.length) params.set('styles', filters.styles.join(','));
  if (filters.strict) params.set('strict', '1');
  if (filters.sortBy !== 'relevance') params.set('sortBy', filters.sortBy);
  if (filters.sortOrder !== 'desc') params.set('sortOrder', filters.sortOrder);
  return `${window.location.origin}/search?${params.toString()}`;
}
