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
  Heart,
  Share2,
  ExternalLink,
} from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { SearchFilters as SearchFiltersPanel } from '../components/search/SearchFilters';
import { ProductCard, ProductGrid } from '../components/product/ProductCard';
import { DEFAULT_FILTERS, useSearch } from '../hooks/useSearch';
import { formatPrice } from '../utils/format';
import type { MaterialType, Product, SearchFilters, SortBy } from '../types';

const VIEW_MODES = ['grid', 'list'] as const;
type ViewMode = (typeof VIEW_MODES)[number];

const MATERIAL_VALUES: MaterialType[] = ['vicuna', 'cashmere', 'alpaca', 'camel_hair', 'wool', 'silk'];

function csv(value: string | null): string[] {
  return (value || '').split(',').map(v => v.trim()).filter(Boolean);
}

function readFiltersFromUrl(searchParams: URLSearchParams): SearchFilters {
  const materials = csv(searchParams.get('materials')).filter((m): m is MaterialType =>
    MATERIAL_VALUES.includes(m as MaterialType)
  );

  return {
    ...DEFAULT_FILTERS,
    q: searchParams.get('q') || '',
    materials: materials.length > 0 ? materials : DEFAULT_FILTERS.materials,
    excludedColors: csv(searchParams.get('excludedColors')).length > 0
      ? csv(searchParams.get('excludedColors'))
      : DEFAULT_FILTERS.excludedColors,
    targetSizeEu: searchParams.get('sizeEu') || DEFAULT_FILTERS.targetSizeEu,
    minLengthCm: Number(searchParams.get('minLength')) || DEFAULT_FILTERS.minLengthCm,
    maxPriceCents: searchParams.get('maxPrice')
      ? Math.round(Number(searchParams.get('maxPrice')) * 100)
      : null,
    preferredBrands: csv(searchParams.get('brands')),
    preferredConditions: csv(searchParams.get('conditions')),
    shipsToCountry: searchParams.get('shipsTo') || null,
    platforms: csv(searchParams.get('platforms')),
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
  const [filtersOpen, setFiltersOpen] = useState(false);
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
                  Try broadening your material selection, raising your maximum price, or lowering
                  the length requirement.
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

interface ProductDetailModalProps {
  product: Product;
  onClose: () => void;
}

const ProductDetailModal = ({ product, onClose }: ProductDetailModalProps) => {
  const materialLabels = [
    product.materialVicunaPct > 0 && `Vicuña ${product.materialVicunaPct}%`,
    product.materialCashmerePct > 0 && `Cashmere ${product.materialCashmerePct}%`,
    product.materialAlpacaPct > 0 && `Alpaca ${product.materialAlpacaPct}%`,
    product.materialCamelHairPct > 0 && `Camel Hair ${product.materialCamelHairPct}%`,
    product.materialWoolPct > 0 && `Wool ${product.materialWoolPct}%`,
    product.materialSilkPct > 0 && `Silk ${product.materialSilkPct}%`,
  ].filter(Boolean) as string[];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white animate-slide-up"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex flex-col md:flex-row">
          <div className="relative md:w-1/2">
            <div className="aspect-[3/4] bg-luxury-100">
              {product.imageUrls?.[0] ? (
                <img src={product.imageUrls[0]} alt={product.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <Package className="h-12 w-12 text-luxury-300" />
                </div>
              )}
            </div>
          </div>

          <div className="overflow-y-auto p-6 md:w-1/2 md:p-8">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <Badge variant="luxury" className="mb-2">
                  {product.platform?.displayName || product.platformId}
                </Badge>
                <h2 className="font-serif text-2xl font-normal text-luxury-950">{product.title}</h2>
                {product.brand && <p className="mt-1 text-luxury-500">{product.brand}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-luxury-400 hover:bg-luxury-100 hover:text-luxury-700"
                aria-label="Close"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="mb-6 flex items-baseline gap-4">
              <span className="font-serif text-3xl font-semibold text-luxury-950">
                {formatPrice(product.priceCurrentCents, product.priceCurrency)}
              </span>
              {product.priceOriginalCents && product.priceCurrentCents && product.priceOriginalCents > product.priceCurrentCents && (
                <>
                  <span className="text-xl text-luxury-400 line-through">
                    {formatPrice(product.priceOriginalCents, product.priceCurrency)}
                  </span>
                  <Badge variant="danger">
                    -{Math.round(((product.priceOriginalCents - product.priceCurrentCents) / product.priceOriginalCents) * 100)}%
                  </Badge>
                </>
              )}
            </div>

            {materialLabels.length > 0 && (
              <div className="mb-6">
                <h3 className="mb-3 text-sm font-medium text-luxury-700">Composition</h3>
                <div className="flex flex-wrap gap-2">
                  {materialLabels.map(label => (
                    <Badge key={label} variant="material">{label}</Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-6 grid grid-cols-2 gap-4 border-t border-luxury-200 pt-6">
              {product.sizeEu && (
                <div className="rounded-xl bg-luxury-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-luxury-500">Size</p>
                  <p className="font-semibold text-luxury-900">EU {product.sizeEu}</p>
                </div>
              )}
              {product.lengthCm && (
                <div className="rounded-xl bg-luxury-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-luxury-500">Length</p>
                  <p className="font-semibold text-luxury-900">{product.lengthCm} cm</p>
                </div>
              )}
              {product.chestCm && (
                <div className="rounded-xl bg-luxury-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-luxury-500">Chest</p>
                  <p className="font-semibold text-luxury-900">{product.chestCm} cm</p>
                </div>
              )}
              {product.condition && (
                <div className="rounded-xl bg-luxury-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-luxury-500">Condition</p>
                  <p className="font-semibold text-luxury-900">{product.condition}</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3 border-t border-luxury-200 pt-6">
              <Button size="lg" asChild className="flex-1 sm:flex-none">
                <a href={product.url} target="_blank" rel="noopener noreferrer" className="gap-2">
                  <ExternalLink className="h-5 w-5" />
                  View on {product.platform?.displayName || product.platformId}
                </a>
              </Button>
              <Button variant="outline" size="lg" className="flex-1 gap-2 sm:flex-none">
                <Heart className="h-5 w-5" />
                Save
              </Button>
              <Button variant="ghost" size="lg" className="flex-1 gap-2 sm:flex-none">
                <Share2 className="h-5 w-5" />
                Share
              </Button>
            </div>

            {product.sellerLocation && (
              <div className="mt-6 border-t border-luxury-200 pt-6">
                <p className="text-sm text-luxury-500">Ships from: {product.sellerLocation}</p>
                {Array.isArray(product.shipsTo) && product.shipsTo.length > 0 && (
                  <p className="mt-1 text-sm text-luxury-500">
                    Ships to: {product.shipsTo.slice(0, 5).join(', ')}
                    {product.shipsTo.length > 5 ? '…' : ''}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Search;
