import type { 
  Product, 
  SearchFilters, 
  SearchResult, 
  Platform, 
  ScrapeJob,
  UserPreferences,
  SavedProduct,
  ApiResponse,
  PaginatedResponse 
} from '../types';

const API_BASE = '/api';

class ApiClient {
  private baseUrl: string;
  private defaultHeaders: HeadersInit;

  constructor(baseUrl: string = API_BASE) {
    this.baseUrl = baseUrl;
    this.defaultHeaders = {
      'Content-Type': 'application/json',
    };
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    const url = `${this.baseUrl}${endpoint}`;
    
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          ...this.defaultHeaders,
          ...options.headers,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        return {
          data: null,
          error: data.error || `HTTP ${response.status}: ${response.statusText}`,
        };
      }

      return {
        data: data.data ?? data,
        error: null,
        meta: data.meta,
      };
    } catch (error) {
      return {
        data: null,
        error: error instanceof Error ? error.message : 'Network error',
      };
    }
  }

  // Product search
  async searchProducts(filters: SearchFilters): Promise<ApiResponse<SearchResult>> {
    const params = new URLSearchParams();
    
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        if (Array.isArray(value)) {
          value.forEach(v => params.append(key, v));
        } else {
          params.set(key, String(value));
        }
      }
    });

    return this.request<SearchResult>(`/products/search?${params.toString()}`);
  }

  async getProduct(id: string): Promise<ApiResponse<Product>> {
    return this.request<Product>(`/products/${id}`);
  }

  async getSimilarProducts(id: string, limit: number = 12): Promise<ApiResponse<Product[]>> {
    return this.request<Product[]>(`/products/${id}/similar?limit=${limit}`);
  }

  // Platforms
  async getPlatforms(): Promise<ApiResponse<Platform[]>> {
    return this.request<Platform[]>('/platforms');
  }

  async getPlatform(id: string): Promise<ApiResponse<Platform>> {
    return this.request<Platform>(`/platforms/${id}`);
  }

  // Scraping
  async triggerScrape(platformId: string, query: string, maxPages: number = 10): Promise<ApiResponse<ScrapeJob>> {
    return this.request<ScrapeJob>('/scrape', {
      method: 'POST',
      body: JSON.stringify({ platformId, query, maxPages }),
    });
  }

  async getScrapeJobs(platformId?: string, limit: number = 50): Promise<ApiResponse<ScrapeJob[]>> {
    const params = new URLSearchParams();
    if (platformId) params.set('platformId', platformId);
    params.set('limit', String(limit));
    return this.request<ScrapeJob[]>(`/scrape/jobs?${params.toString()}`);
  }

  async getScrapeJob(id: string): Promise<ApiResponse<ScrapeJob>> {
    return this.request<ScrapeJob>(`/scrape/jobs/${id}`);
  }

  // User preferences (would need auth in real app)
  async getPreferences(userId: string): Promise<ApiResponse<UserPreferences>> {
    return this.request<UserPreferences>(`/users/${userId}/preferences`);
  }

  async updatePreferences(userId: string, preferences: Partial<UserPreferences>): Promise<ApiResponse<UserPreferences>> {
    return this.request<UserPreferences>(`/users/${userId}/preferences`, {
      method: 'PATCH',
      body: JSON.stringify(preferences),
    });
  }

  // Saved products / Watchlist
  async getSavedProducts(userId: string): Promise<ApiResponse<SavedProduct[]>> {
    return this.request<SavedProduct[]>(`/users/${userId}/saved`);
  }

  async saveProduct(userId: string, productId: string, notes?: string): Promise<ApiResponse<SavedProduct>> {
    return this.request<SavedProduct>(`/users/${userId}/saved`, {
      method: 'POST',
      body: JSON.stringify({ productId, notes }),
    });
  }

  async unsaveProduct(userId: string, productId: string): Promise<ApiResponse<{ success: boolean }>> {
    return this.request<{ success: boolean }>(`/users/${userId}/saved/${productId}`, {
      method: 'DELETE',
    });
  }

  // Price history
  async getPriceHistory(productId: string): Promise<ApiResponse<Array<{ priceCents: number; currency: string; recordedAt: string }>>> {
    return this.request(`/products/${productId}/price-history`);
  }

  // Stats
  async getStats(): Promise<ApiResponse<{
    totalProducts: number;
    totalPlatforms: number;
    lastScrape: string;
    materialsBreakdown: Record<string, number>;
  }>> {
    return this.request('/stats');
  }

  // Health check
  async healthCheck(): Promise<ApiResponse<{ status: string; timestamp: string }>> {
    return this.request('/health');
  }
}

export const api = new ApiClient();

// React Query keys for caching
export const queryKeys = {
  products: {
    all: ['products'] as const,
    search: (filters: SearchFilters) => ['products', 'search', filters] as const,
    detail: (id: string) => ['products', 'detail', id] as const,
    similar: (id: string) => ['products', 'similar', id] as const,
  },
  platforms: {
    all: ['platforms'] as const,
    detail: (id: string) => ['platforms', id] as const,
  },
  scrape: {
    jobs: ['scrape', 'jobs'] as const,
    job: (id: string) => ['scrape', 'jobs', id] as const,
  },
  preferences: (userId: string) => ['preferences', userId] as const,
  saved: (userId: string) => ['saved', userId] as const,
  priceHistory: (productId: string) => ['priceHistory', productId] as const,
  stats: ['stats'] as const,
};

// Helper to build search URL for sharing
export function buildSearchUrl(filters: SearchFilters): string {
  const params = new URLSearchParams();
  
  if (filters.q) {
    params.set('q', filters.q);
  }
  if (filters.materials.length > 0) {
    params.set('materials', filters.materials.join(','));
  }
  if (filters.excludedColors.length > 0) {
    params.set('excludedColors', filters.excludedColors.join(','));
  }
  if (filters.targetSizeEu) {
    params.set('sizeEu', filters.targetSizeEu);
  }
  if (filters.minLengthCm) {
    params.set('minLength', String(filters.minLengthCm));
  }
  if (filters.maxPriceCents) {
    params.set('maxPrice', String(filters.maxPriceCents / 100));
  }
  if (filters.preferredBrands.length > 0) {
    params.set('brands', filters.preferredBrands.join(','));
  }
  if (filters.preferredConditions.length > 0) {
    params.set('conditions', filters.preferredConditions.join(','));
  }
  if (filters.shipsToCountry) {
    params.set('shipsTo', filters.shipsToCountry);
  }
  if (filters.platforms.length > 0) {
    params.set('platforms', filters.platforms.join(','));
  }
  if (filters.sortBy !== 'relevance') {
    params.set('sortBy', filters.sortBy);
  }
  if (filters.sortOrder !== 'desc') {
    params.set('sortOrder', filters.sortOrder);
  }
  
  return `${window.location.origin}/search?${params.toString()}`;
}

// Parse search URL to filters
export function parseSearchUrl(searchParams: URLSearchParams): Partial<SearchFilters> {
  return {
    materials: searchParams.get('materials')?.split(',').filter(Boolean) as SearchFilters['materials'] || [],
    excludedColors: searchParams.get('excludedColors')?.split(',').filter(Boolean) || [],
    targetSizeEu: searchParams.get('sizeEu') || '52',
    minLengthCm: parseInt(searchParams.get('minLength') || '120', 10),
    maxPriceCents: searchParams.get('maxPrice') ? parseFloat(searchParams.get('maxPrice')!) * 100 : null,
    preferredBrands: searchParams.get('brands')?.split(',').filter(Boolean) || [],
    preferredConditions: searchParams.get('conditions')?.split(',').filter(Boolean) || [],
    shipsToCountry: searchParams.get('shipsTo') || null,
    platforms: searchParams.get('platforms')?.split(',').filter(Boolean) || [],
    sortBy: (searchParams.get('sortBy') as SearchFilters['sortBy']) || 'relevance',
    sortOrder: (searchParams.get('sortOrder') as SearchFilters['sortOrder']) || 'desc',
    page: 1,
    limit: 24,
  };
}