import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Loader2,
  Grid,
  List,
  ChevronDown,
  X,
  Filter,
  Package,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { SearchFilters as SearchFiltersPanel } from '../components/search/SearchFilters';
import { ProductGrid } from '../components/product/ProductCard';
import { ProductDetailModal } from '../components/product/ProductDetailModal';
import { DEFAULT_FILTERS, useSearch } from '../hooks/useSearch';
import { api } from '../utils/api';
import type { MaterialType, Product, SearchFilters, SortBy } from '../types';

const VIEW_MODES = ['grid', 'list'] as const;
type ViewMode = (typeof VIEW_MODES)[number];

const MATERIAL_VALUES: MaterialType[] = ['vicuna', 'cashmere', 'alpaca', 'camel_hair', 'yak', 'guanaco', 'qiviut', 'llama', 'mohair', 'wool', 'silk'];

function csv(value: string | null): string[] {
  return (value || '').split(',').map(v => v.trim()).filter(Boolean);
}

function readFiltersFromUrl(searchParams: URLSearchParams): SearchFilters {
  const materials = csv(searchParams.get('materials')).filter((m): m is MaterialType =>
    MATERIAL_VALUES.includes(m as MaterialType)
  );
  // sizeEu=any / minLength=0 clear the default size/length constraints.
  const sizeParam = searchParams.get('sizeEu');
  const lengthParam = searchParams.get('minLength');
  const lengthValue = lengthParam === null ? NaN : Number(lengthParam);

  return {
    ...DEFAULT_FILTERS,
    q: searchParams.get('q') || '',
    materials: materials.length > 0 ? materials : DEFAULT_FILTERS.materials,
    excludedColors: csv(searchParams.get('excludedColors')).length > 0
      ? csv(searchParams.get('excludedColors'))
      : DEFAULT_FILTERS.excludedColors,
    targetSizeEu: sizeParam === 'any' ? '' : (sizeParam || DEFAULT_FILTERS.targetSizeEu),
    minLengthCm: Number.isFinite(lengthValue) ? lengthValue : DEFAULT_FILTERS.minLengthCm,
    maxPriceCents: searchParams.get('maxPrice')
      ? Math.round(Number(searchParams.get('maxPrice')) * 100)
      : null,
    preferredBrands: csv(searchParams.get('brands')),
    preferredConditions: csv(searchParams.get('conditions')),
    shipsToCountry: searchParams.get('shipsTo') || null,
    platforms: csv(searchParams.get('platforms')),
    garment: (['coat', 'suit', 'any'].includes(searchParams.get('garment') || '')
      ? searchParams.get('garment')!
      : DEFAULT_FILTERS.garment),
    sizeLength: searchParams.get('sizeLength') || '',
    styles: csv(searchParams.get('styles')),
    strict: ['1', 'true'].includes(searchParams.get('strict') || ''),
    sortBy: (searchParams.get('sortBy') as SortBy) || DEFAULT_FILTERS.sortBy,
    sortOrder: searchParams.get('sortOrder') === 'asc' ? 'asc' : 'desc',
    page: 1,
    limit: DEFAULT_FILTERS.limit,
  };
}

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'relevance', label: 'Best match' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'discount', label: 'Biggest discount' },
  { value: 'length_desc', label: 'Longest first' },
  { value: 'material_score', label: 'Best material match' },
];

export const Search = () => {
  const [searchParams] = useSearchParams();

  // Snapshot the URL once so later filter changes cannot re-trigger the effect
  // that reads the URL (which previously caused a render loop).
  const initialFilters = useMemo(() => readFiltersFromUrl(searchParams), []); // eslint-disable-line react-hooks/exhaustive-deps

  const {
    filters,
    results,
    isLoading,
    error,
    hasSearched,
    hasActiveFilters,
    search,
    loadMore,
    clearFilters,
    setSort,
  } = useSearch(initialFilters);

  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [brandFacets, setBrandFacets] = useState<Array<{ brand: string; count: number }>>();
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Brand choices with counts for the filter panel.
  useEffect(() => {
    let cancelled = false;
    api.getFacets().then(res => {
      if (!cancelled && res.data?.brands) {
        setBrandFacets(Object.entries(res.data.brands).map(([brand, count]) => ({ brand, count })));
      }
    });
    return () => { cancelled = true; };
  }, []);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Run the first search with the filters parsed from the URL.
  useEffect(() => {
    search(initialFilters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When the header search box changes ?q= while already on /search, run a new search.
  const urlQuery = searchParams.get('q') || '';
  const previousQuery = useRef(urlQuery);
  useEffect(() => {
    if (previousQuery.current !== urlQuery) {
      previousQuery.current = urlQuery;
      search({ q: urlQuery, page: 1 });
    }
  }, [urlQuery, search]);

  const products = results?.products ?? [];
  const total = results?.total ?? 0;
  const totalPages = results?.totalPages ?? 1;
  const currentPage = results?.page ?? 1;

  const handleFiltersChange = useCallback(
    (partial: Partial<SearchFilters>) => {
      search(partial);
    },
    [search]
  );

  const handleSort = useCallback(
    (sortBy: SortBy) => {
      setSort(sortBy);
      search({ sortBy, page: 1 });
    },
    [search, setSort]
  );

  const handleClear = useCallback(() => {
    clearFilters();
    search(DEFAULT_FILTERS);
  }, [clearFilters, search]);

  const activeFilterCount =
    (filters.materials?.length ?? 0) +
    (filters.excludedColors?.length ?? 0) +
    (filters.preferredBrands?.length ?? 0) +
    (filters.preferredConditions?.length ?? 0) +
    (filters.platforms?.length ?? 0) +
    (filters.styles?.length ?? 0) +
    (filters.strict ? 1 : 0) +
    (filters.maxPriceCents ? 1 : 0);

  if (!hasSearched && !isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full border border-luxury-200 bg-white">
            <Filter className="h-7 w-7 text-luxury-500" />
          </div>
          <h1 className="mb-4 font-serif text-4xl font-normal text-luxury-950">Search luxury coats</h1>
          <p className="mb-8 text-lg leading-relaxed text-luxury-600">
            Find cashmere, alpaca, vicuña and camel hair coats in EU 52 and 120 cm+ length
            across the world&apos;s best resale platforms.
          </p>
          <Button size="lg" onClick={() => search(initialFilters)}>
            Start searching
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-luxury-50">
      {/* Results header */}
      <div className="sticky top-16 z-30 border-b border-luxury-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.2em] text-luxury-400">Results</p>
              <h1 className="mt-1 font-serif text-2xl font-normal text-luxury-950">
                {isLoading && !results
                  ? 'Searching…'
                  : filters.q
                    ? `“${filters.q}” · ${total} coat${total === 1 ? '' : 's'}`
                    : `${total} coat${total === 1 ? '' : 's'} found`}
              </h1>
              {hasActiveFilters && (
                <p className="mt-1 text-sm text-luxury-500">
                  Page {currentPage} of {totalPages}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* View toggle */}
              <div className="flex rounded-lg bg-luxury-100 p-1" role="group" aria-label="View mode">
                {VIEW_MODES.map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    className={`rounded-md p-2 transition-colors ${
                      viewMode === mode
                        ? 'bg-white text-luxury-900 shadow-sm'
                        : 'text-luxury-500 hover:text-luxury-800'
                    }`}
                    aria-label={`${mode} view`}
                    aria-pressed={viewMode === mode}
                  >
                    {mode === 'grid' ? <Grid className="h-4 w-4" /> : <List className="h-4 w-4" />}
                  </button>
                ))}
              </div>

              {/* Sort */}
              <div className="relative">
                <select
                  value={filters.sortBy}
                  onChange={e => handleSort(e.target.value as SortBy)}
                  className="h-10 cursor-pointer appearance-none rounded-lg border border-luxury-300 bg-white py-2 pl-3 pr-9 text-sm font-medium text-luxury-800 focus:outline-none focus:ring-2 focus:ring-luxury-400"
                  aria-label="Sort results"
                >
                  {SORT_OPTIONS.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-luxury-400" />
              </div>

              {/* Strict mode */}
              <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-luxury-300 bg-white px-3 text-sm text-luxury-800">
                <input
                  type="checkbox"
                  checked={filters.strict}
                  onChange={e => search({ strict: e.target.checked, page: 1 })}
                  className="h-4 w-4 rounded border-luxury-300 text-luxury-800 focus:ring-luxury-500"
                />
                Only confirmed size &amp; length
              </label>

              {/* Mobile filters */}
              <Button
                variant="outline"
                size="md"
                onClick={() => setFiltersOpen(true)}
                className="gap-2 lg:hidden"
              >
                <Filter className="h-4 w-4" />
                Filters
                {activeFilterCount > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-luxury-900 px-1 text-xs text-white">
                    {activeFilterCount}
                  </span>
                )}
              </Button>

              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={handleClear}>
                  <X className="mr-1 h-4 w-4" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 lg:flex-row">
          {/* Filters: desktop sidebar + mobile drawer */}
          <SearchFiltersPanel
            filters={filters}
            onFiltersChange={handleFiltersChange}
            isOpen={filtersOpen}
            onToggle={() => setFiltersOpen(open => !open)}
            hasActiveFilters={hasActiveFilters}
            resultsCount={total}
            brandFacets={brandFacets}
          />

          {/* Results */}
          <main className="min-w-0 flex-1">
            {error && (
              <div className="mb-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
                <span className="text-sm">{error}</span>
                <Button variant="ghost" size="sm" onClick={() => search(filters)} className="ml-auto">
                  Retry
                </Button>
              </div>
            )}

            {isLoading && !results && (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Loading results">
                {[1, 2, 3, 4, 5, 6].map(i => (
                  <div key={i} className="h-80 animate-pulse rounded-xl bg-luxury-100" />
                ))}
              </div>
            )}

            {!isLoading && results && products.length > 0 && (
              <>
                <ProductGrid
                  products={products}
                  onProductClick={setSelectedProduct}
                  variant={viewMode === 'list' ? 'compact' : 'default'}
                />

                {currentPage < totalPages && (
                  <div className="mt-10 text-center">
                    <Button variant="outline" size="lg" onClick={loadMore} disabled={isLoading} loading={isLoading}>
                      {isLoading ? 'Loading…' : `Load more (${Math.max(total - products.length, 0)} remaining)`}
                    </Button>
                  </div>
                )}

                <div className="mt-6 text-center text-sm text-luxury-500">
                  Showing {products.length} of {total} results
                  {results.queryTimeMs ? ` • searched in ${results.queryTimeMs}ms` : ''}
                </div>
              </>
            )}

            {!isLoading && results && products.length === 0 && (
              <div className="py-20 text-center">
                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-luxury-100">
                  <Package className="h-8 w-8 text-luxury-400" />
                </div>
                <h3 className="mb-2 font-serif text-2xl font-normal text-luxury-900">No coats found</h3>
                <p className="mx-auto mb-6 max-w-md text-luxury-500">
                  {filters.strict
                    ? 'Few listings state a verified size and length. Turn off "Only confirmed size & length" to see likely matches too.'
                    : 'Try broadening your material selection, raising your maximum price, or lowering the length requirement.'}
                </p>
                <Button variant="outline" onClick={handleClear}>
                  <X className="mr-2 h-4 w-4" />
                  Reset filters
                </Button>
              </div>
            )}
          </main>
        </div>
      </div>

      {selectedProduct && (
        <ProductDetailModal product={selectedProduct} onClose={() => setSelectedProduct(null)} />
      )}
    </div>
  );
};

export default Search;
