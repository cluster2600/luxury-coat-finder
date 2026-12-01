import { useState, useCallback, useEffect, useRef } from 'react';
import type { SearchFilters, SearchResult, Product, MaterialType } from '../types';
import { api, buildSearchUrl } from '../utils/api';

export const DEFAULT_FILTERS: SearchFilters = {
  q: '',
  materials: ['cashmere', 'alpaca', 'camel_hair', 'vicuna'],
  excludedColors: ['black'],
  targetSizeEu: '52',
  targetSizeUs: null,
  targetSizeUk: null,
  minLengthCm: 120,
  maxPriceCents: null,
  preferredBrands: [],
  preferredConditions: [],
  shipsToCountry: null,
  platforms: [],
  sortBy: 'relevance',
  sortOrder: 'desc',
  page: 1,
  limit: 24,
};

export function useSearch(initialFilters?: Partial<SearchFilters>) {
  const [filters, setFilters] = useState<SearchFilters>({
    ...DEFAULT_FILTERS,
    ...initialFilters,
  });
  const [results, setResults] = useState<SearchResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Filters are supplied by the page (parsed from the URL). Do not re-parse the
  // URL here: doing so used to overwrite valid defaults with empty arrays.

  const search = useCallback(async (newFilters?: Partial<SearchFilters>, append = false) => {
    const searchFilters: SearchFilters = {
      ...filters,
      ...(newFilters || {}),
      page: 1,
    };
    
    // Cancel previous request
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    setIsLoading(true);
    setError(null);

    try {
      const response = await api.searchProducts(searchFilters);
      
      if (response.error) {
        throw new Error(response.error);
      }

      if (response.data) {
        const nextResults: SearchResult = {
          products: Array.isArray(response.data.products) ? response.data.products : [],
          total: response.data.total ?? 0,
          page: response.data.page ?? 1,
          limit: response.data.limit ?? searchFilters.limit,
          totalPages: response.data.totalPages ?? 1,
          queryTimeMs: response.data.queryTimeMs ?? 0,
        };

        setFilters(searchFilters);
        setResults(nextResults);
        setHasSearched(true);
        
        // Keep the URL shareable without adding history entries.
        const newUrl = buildSearchUrl(searchFilters);
        window.history.replaceState({}, '', newUrl);
      }
    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setError(err.message);
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  const loadMore = useCallback(async () => {
    if (!results || isLoading || results.page >= results.totalPages) return;
    
    const nextPage = results.page + 1;
    setIsLoading(true);
    
    try {
      const response = await api.searchProducts({ ...filters, page: nextPage });
      
      if (response.error) throw new Error(response.error);
      if (response.data) {
        const data = response.data;
        setResults(prev => prev ? {
          ...prev,
          products: [...prev.products, ...(Array.isArray(data.products) ? data.products : [])],
          page: data.page ?? prev.page,
          total: data.total ?? prev.total,
          totalPages: data.totalPages ?? prev.totalPages,
        } : prev);
      }
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [filters, results, isLoading]);

  const updateFilter = useCallback(<K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) => {
    setFilters(prev => ({ ...prev, [key]: value, page: 1 }));
  }, []);

  const toggleMaterial = useCallback((material: MaterialType) => {
    setFilters(prev => ({
      ...prev,
      materials: prev.materials.includes(material)
        ? prev.materials.filter(m => m !== material)
        : [...prev.materials, material],
      page: 1,
    }));
  }, []);

  const toggleBrand = useCallback((brand: string) => {
    setFilters(prev => ({
      ...prev,
      preferredBrands: prev.preferredBrands.includes(brand)
        ? prev.preferredBrands.filter(b => b !== brand)
        : [...prev.preferredBrands, brand],
      page: 1,
    }));
  }, []);

  const toggleCondition = useCallback((condition: string) => {
    setFilters(prev => ({
      ...prev,
      preferredConditions: prev.preferredConditions.includes(condition)
        ? prev.preferredConditions.filter(c => c !== condition)
        : [...prev.preferredConditions, condition],
      page: 1,
    }));
  }, []);

  const togglePlatform = useCallback((platform: string) => {
    setFilters(prev => ({
      ...prev,
      platforms: prev.platforms.includes(platform)
        ? prev.platforms.filter(p => p !== platform)
        : [...prev.platforms, platform],
      page: 1,
    }));
  }, []);

  const setSort = useCallback((sortBy: SearchFilters['sortBy'], sortOrder?: SearchFilters['sortOrder']) => {
    setFilters(prev => ({
      ...prev,
      sortBy,
      sortOrder: sortOrder || (prev.sortBy === sortBy && prev.sortOrder === 'desc' ? 'asc' : 'desc'),
      page: 1,
    }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setResults(null);
    setHasSearched(false);
    window.history.replaceState({}, '', '/search');
  }, []);

  const hasActiveFilters = 
    (filters.materials?.length ?? 0) !== (DEFAULT_FILTERS.materials?.length ?? 0) ||
    (filters.excludedColors?.length ?? 0) !== (DEFAULT_FILTERS.excludedColors?.length ?? 0) ||
    filters.targetSizeEu !== DEFAULT_FILTERS.targetSizeEu ||
    filters.minLengthCm !== DEFAULT_FILTERS.minLengthCm ||
    filters.maxPriceCents !== DEFAULT_FILTERS.maxPriceCents ||
    (filters.preferredBrands?.length ?? 0) > 0 ||
    (filters.preferredConditions?.length ?? 0) > 0 ||
    filters.shipsToCountry !== null ||
    (filters.platforms?.length ?? 0) > 0;

  return {
    filters,
    results,
    isLoading,
    error,
    hasSearched,
    hasActiveFilters,
    search,
    loadMore,
    updateFilter,
    toggleMaterial,
    toggleBrand,
    toggleCondition,
    togglePlatform,
    setSort,
    clearFilters,
    setFilters,
  };
}

export function useProduct(id: string) {
  const [product, setProduct] = useState<Product | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchProduct = async () => {
      setIsLoading(true);
      try {
        const response = await api.getProduct(id);
        if (response.error) throw new Error(response.error);
        if (!cancelled && response.data) {
          setProduct(response.data);
        }
      } catch (err) {
        if (!cancelled && err instanceof Error) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    if (id) fetchProduct();

    return () => { cancelled = true; };
  }, [id]);

  return { product, isLoading, error };
}

export function usePlatforms() {
  const [platforms, setPlatforms] = useState<import('../types').Platform[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const fetchPlatforms = async () => {
      try {
        const response = await api.getPlatforms();
        if (response.error) throw new Error(response.error);
        if (!cancelled && response.data) {
          setPlatforms(response.data);
        }
      } catch (err) {
        if (!cancelled && err instanceof Error) {
          setError(err.message);
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchPlatforms();

    return () => { cancelled = true; };
  }, []);

  return { platforms, isLoading, error };
}

export function useSavedProducts(userId: string) {
  const [saved, setSaved] = useState<import('../types').SavedProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const response = await api.getSavedProducts(userId);
      if (response.error) throw new Error(response.error);
      if (response.data) setSaved(response.data);
    } catch (err) {
      if (err instanceof Error) setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const save = useCallback(async (productId: string, notes?: string) => {
    if (!userId) return;
    try {
      const response = await api.saveProduct(userId, productId, notes);
      if (response.error) throw new Error(response.error);
      if (response.data) {
        setSaved(prev => [response.data!, ...prev]);
      }
      return true;
    } catch (err) {
      if (err instanceof Error) setError(err.message);
      return false;
    }
  }, [userId]);

  const unsave = useCallback(async (productId: string) => {
    if (!userId) return;
    try {
      const response = await api.unsaveProduct(userId, productId);
      if (response.error) throw new Error(response.error);
      setSaved(prev => prev.filter(s => s.productId !== productId));
      return true;
    } catch (err) {
      if (err instanceof Error) setError(err.message);
      return false;
    }
  }, [userId]);

  const isSaved = useCallback((productId: string) => {
    return saved.some(s => s.productId === productId);
  }, [saved]);

  return { saved, isLoading, error, save, unsave, isSaved, refresh };
}