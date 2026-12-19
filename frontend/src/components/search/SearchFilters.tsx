import { makerChoices } from '../../../../src/tailors';
import { useState } from 'react';
import {
  X,
  SlidersHorizontal,
  Tag,
  Ruler,
  Palette,
  Package,
  Truck,
  DollarSign,
  Sparkles,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { cn } from '../../utils/format';
import type { MaterialType, SearchFilters as SearchFiltersType } from '../../types';

interface SearchFiltersProps {
  filters: SearchFiltersType;
  onFiltersChange: (filters: Partial<SearchFiltersType>) => void;
  isOpen: boolean;
  onToggle: () => void;
  hasActiveFilters: boolean;
  resultsCount: number;
  /** Brands present in the catalogue with listing counts (from /api/products/facets). */
  brandFacets?: Array<{ brand: string; count: number }>;
}

const MATERIALS: { value: MaterialType; label: string; icon: string }[] = [
  { value: 'vicuna', label: 'Vicuña', icon: '🦙' },
  { value: 'cashmere', label: 'Cashmere', icon: '🐐' },
  { value: 'alpaca', label: 'Alpaca', icon: '🦙' },
  { value: 'camel_hair', label: 'Camel hair', icon: '🐫' },
  { value: 'yak', label: 'Yak', icon: '🐂' },
  { value: 'guanaco', label: 'Guanaco', icon: '🦙' },
  { value: 'qiviut', label: 'Qiviut', icon: '🐃' },
  { value: 'llama', label: 'Llama', icon: '🦙' },
  { value: 'mohair', label: 'Mohair', icon: '🧶' },
  { value: 'wool', label: 'Wool', icon: '🐑' },
  { value: 'silk', label: 'Silk', icon: '🧵' },
];

const SIZES = ['48', '50', '52', '54', '56', '58', '60'];
const LENGTHS = [100, 110, 120, 130, 140, 150];
const COLORS = ['black', 'navy', 'dark brown', 'charcoal', 'dark grey'];

const PRICE_RANGES = [
  { value: '', label: 'Any price' },
  { value: '50000', label: 'Under CHF 500' },
  { value: '100000', label: 'Under CHF 1,000' },
  { value: '200000', label: 'Under CHF 2,000' },
  { value: '500000', label: 'Under CHF 5,000' },
  { value: '1000000', label: 'Under CHF 10,000' },
];

// Includes local catalogue importers.
const PLATFORMS = [
  { id: 'vestiaire', name: 'Vestiaire Collective' },
  { id: 'grailed', name: 'Grailed' },
  { id: 'vinted', name: 'Vinted' },
  { id: 'ricardo', name: 'Ricardo (CH)' },
  { id: 'tutti', name: 'tutti.ch (CH)' },
  { id: 'sylk', name: 'SYLK' },
  { id: 'ndwc0', name: 'NDWC0' },
  { id: 'nishikino', name: 'NISHIKINO' },
  { id: 'hamlets', name: "Hamlet’s Vintage" },
  { id: 'sanpetuna', name: 'Sanpetuna' },
  { id: 'ebay', name: 'eBay' },
];

const CONDITIONS = ['New with tags', 'Like new', 'Excellent', 'Good', 'Fair'];

const STYLES = [
  { value: 'complete_set', label: 'Suit with trousers', hint: 'Listing explicitly describes a set' },
  { value: 'measured_52', label: 'EU 52 · measured alternative', hint: 'Jacket ≥79 cm, Regular or length suffix unknown. Selecting this clears the length suffix.' },
  { value: 'inventory', label: 'Listing checked', hint: 'Detail page or dealer inventory checked in the last seven days' },
  { value: 'review', label: 'Needs review', hint: 'Promising listing with incomplete or ambiguous photo evidence' },
  { value: 'armani_90s', label: 'Armani · seller dates to 1990s', hint: 'Seller claim without known conflicting label dates' },
  { value: 'armani_era', label: '1980–85 Armani candidates', hint: 'At least two period cues, no known exclusion. Check the evidence in details.' },
  { value: 'double_breasted', label: 'Double-breasted', hint: 'Two rows of buttons' },
  { value: 'unknown_closure', label: 'Front not identified', hint: 'Include unclassified fronts alongside any selected closure' },
  { value: 'single_breasted', label: 'Single-breasted', hint: 'One row, or a hidden fly front' },
  { value: 'belted', label: 'Belted', hint: 'Combined with the above: belted ones only' },
  { value: 'working_cuffs', label: 'Working cuffs', hint: 'Surgeon’s cuffs — sleeve buttons that really unbutton, stated by the seller or read off an open cuff vent in the photos' },
  { value: 'hidden_vicuna', label: 'Hidden vicuña', hint: 'Vicuña read on the label, not mentioned by the seller' },
  { value: 'milano_vice', label: 'Milano Vice label', hint: '“G. Armani exclusive for MILANO VICE” boutique label read in the photos' },
  { value: 'purple_label', label: 'Purple Label', hint: 'Ralph Lauren Purple Label read on the neck label in the photos' },
  { value: 'made_in_italy', label: 'Made in Italy (label)', hint: 'Printed “Made in Italy” read on the care label in the photos' },
  { value: 'made_in_usa', label: 'Made in USA (label)', hint: 'Printed “Made in USA” on the care label — “of USA fabric” abroad does not count' },
  { value: 'made_in_uk', label: 'Made in UK (label)', hint: 'Printed Made in England/UK/Great Britain read on the care label' },
  { value: 'made_in_china', label: 'Made in China (label)', hint: 'Printed “Made in China” read on the care label in the photos' },
  { value: 'mislabeled', label: 'Mislabeled by seller', hint: 'The label in the photos contradicts the listing (composition, size, brand) — red tag' },
  { value: 'hidden_gem', label: 'Hidden gem', hint: 'Label photos reveal a premium brand/fibre the seller missed or mislabeled' },
  { value: 'fur', label: 'Fur collar / lining', hint: 'Real fur on the collar or inside (mink, fox, astrakhan…)' },
  { value: 'vicuna_fabric', label: 'Vicuña fabric', hint: 'Cloth lengths for a tailor, instead of coats' },
];

type TabKey = 'materials' | 'brands' | 'style' | 'size' | 'color' | 'price' | 'condition' | 'platforms';

const TABS: { key: TabKey; label: string; icon: typeof Sparkles }[] = [
  { key: 'materials', label: 'Materials', icon: Sparkles },
  { key: 'brands', label: 'Brands', icon: Tag },
  { key: 'style', label: 'Style', icon: Tag },
  { key: 'size', label: 'Size', icon: Ruler },
  { key: 'color', label: 'Color', icon: Palette },
  { key: 'price', label: 'Price', icon: DollarSign },
  { key: 'condition', label: 'Condition', icon: Package },
  { key: 'platforms', label: 'Platforms', icon: Truck },
];

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter(item => item !== value) : [...list, value];
}

export const SearchFilters = ({
  filters,
  onFiltersChange,
  isOpen,
  onToggle,
  hasActiveFilters,
  resultsCount,
  brandFacets,
}: SearchFiltersProps) => {
  const [activeTab, setActiveTab] = useState<TabKey>('materials');
  const [brandQuery, setBrandQuery] = useState('');

  const materials = filters.materials ?? [];
  const brands = filters.preferredBrands ?? [];
  const excludedColors = filters.excludedColors ?? [];
  const conditions = filters.preferredConditions ?? [];
  const platforms = filters.platforms ?? [];
  const styles = filters.styles ?? [];

  const clearAll = () => {
    onFiltersChange({
      materials: ['cashmere', 'alpaca', 'camel_hair', 'vicuna', 'yak', 'guanaco', 'qiviut', 'llama', 'mohair'],
      excludedColors: ['black'],
      targetSizeEu: '52',
      minLengthCm: 120,
      maxPriceCents: null,
      preferredBrands: [],
      maker: '',
      preferredConditions: [],
      shipsToCountry: null,
      platforms: [],
      styles: [],
      garment: 'coat',
      sizeLength: '',
      strict: false,
      sortBy: 'relevance',
      sortOrder: 'desc',
      page: 1,
    });
  };

  const countFor = (key: TabKey) => {
    switch (key) {
      case 'materials':
        return materials.length;
      case 'brands':
        return brands.length + (filters.maker ? 1 : 0);
      case 'style':
        return styles.length;
      case 'size':
        return (filters.targetSizeEu !== '52' ? 1 : 0) + (filters.minLengthCm !== 120 ? 1 : 0) + (filters.strict ? 1 : 0)
          + ((filters.garment && filters.garment !== 'coat') ? 1 : 0) + (filters.sizeLength ? 1 : 0);
      case 'color':
        return excludedColors.length;
      case 'price':
        return filters.maxPriceCents ? 1 : 0;
      case 'condition':
        return conditions.length;
      case 'platforms':
        return platforms.length;
    }
  };

  // Brands selected (e.g. from a shared URL) that the facet list does not
  // know about stay visible and checked, ahead of the catalogue brands.
  const facetNames = new Set((brandFacets ?? []).map(row => row.brand));
  const brandQueryLower = brandQuery.trim().toLowerCase();
  const visibleBrands: Array<{ brand: string; count?: number }> = [
    ...brands.filter(brand => !facetNames.has(brand)).map(brand => ({ brand })),
    ...(brandFacets ?? []).filter(row => brandQueryLower === 'mani'
      ? row.brand === 'MANI'
      : row.brand.toLowerCase().includes(brandQueryLower)),
  ];

  const content = (
    <>
      <div className="border-b border-luxury-200">
        <div className="flex flex-wrap gap-1 p-3">
          {TABS.map(tab => {
            const Icon = tab.icon;
            const count = countFor(tab.key);
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors',
                  activeTab === tab.key
                    ? 'bg-luxury-900 text-white'
                    : 'text-luxury-600 hover:bg-luxury-100'
                )}
                aria-pressed={activeTab === tab.key}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
                {count > 0 && activeTab !== tab.key && (
                  <span className="rounded-full bg-luxury-200 px-1.5 text-[10px] text-luxury-700">{count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {activeTab === 'materials' && (
          <Section title="Materials" description="Select the luxury fibers you want.">
            <div className="grid grid-cols-2 gap-2">
              {MATERIALS.map(material => {
                const checked = materials.includes(material.value);
                return (
                  <button
                    key={material.value}
                    type="button"
                    onClick={() => onFiltersChange({ materials: toggleValue(materials, material.value), page: 1 })}
                    className={cn(
                      'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                      checked
                        ? 'border-luxury-800 bg-luxury-50 text-luxury-950'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={checked}
                  >
                    <span className="text-lg leading-none">{material.icon}</span>
                    <span className="font-medium">{material.label}</span>
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        {activeTab === 'brands' && (
          <Section title="Brands" description="Leave empty for all brands. Counts are listings per brand in the catalogue.">
            <label className="block text-sm text-luxury-800">
              Maker mentioned in listing or label
              <select className="mt-1 h-10 w-full rounded-lg border border-luxury-300 px-2"
                value={filters.maker || ''} onChange={e => onFiltersChange({ maker: e.target.value, page: 1 })}>
                <option value="">Any maker</option>
                {makerChoices.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <span className="text-xs text-luxury-500">Includes aliases and references to other houses. Check the actual garment label.</span>
            </label>
            <input
              type="search"
              value={brandQuery}
              onChange={e => setBrandQuery(e.target.value)}
              placeholder="Filter brands…"
              aria-label="Filter brands"
              className="w-full rounded-lg border border-luxury-300 bg-white px-3 py-2 text-sm text-luxury-800 focus:outline-none focus:ring-2 focus:ring-luxury-400"
            />
            {brandFacets === undefined ? (
              <p className="text-sm text-luxury-500">Loading brands…</p>
            ) : visibleBrands.length === 0 ? (
              <p className="text-sm text-luxury-500">No brands match.</p>
            ) : (
              <div className="max-h-80 space-y-1 overflow-y-auto pr-1">
                {visibleBrands.map(({ brand, count }) => {
                  const checked = brands.includes(brand);
                  return (
                    <label
                      key={brand}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
                        checked
                          ? 'border-luxury-800 bg-luxury-50'
                          : 'border-transparent hover:bg-luxury-50'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onFiltersChange({ preferredBrands: toggleValue(brands, brand), page: 1 })}
                        className="h-4 w-4 rounded border-luxury-300 text-luxury-800 focus:ring-luxury-500"
                      />
                      <span className="text-luxury-800">{brand}</span>
                      {count !== undefined && (
                        <span className="ml-auto text-xs text-luxury-400">{count}</span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </Section>
        )}

        {activeTab === 'style' && (
          <Section title="Style" description="Read from the listing text, or from the photos when the text doesn't say. Select more than one front type to include either.">
            <div className="grid gap-2">
              {STYLES.map(style => {
                const checked = styles.includes(style.value);
                return (
                  <button
                    key={style.value}
                    type="button"
                    onClick={() => onFiltersChange({
                      ...(!checked && ['complete_set', 'measured_52'].includes(style.value) && { garment: 'suit' }),
                      ...(!checked && style.value === 'measured_52' && { sizeLength: '', targetSizeEu: '52' }),
                      styles: toggleValue(styles, style.value), page: 1,
                    })}
                    className={cn(
                      'flex flex-col items-start rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                      checked
                        ? 'border-luxury-800 bg-luxury-50 text-luxury-950'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={checked}
                  >
                    <span className="font-medium">{style.label}</span>
                    <span className="text-xs text-luxury-500">{style.hint}</span>
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        {activeTab === 'size' && (
          <Section title="Size & fit" description="Your target fit.">
            <div>
              <p className="mb-2 text-sm font-medium text-luxury-700">Garment</p>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: 'coat', label: 'Coats' },
                  { value: 'suit', label: 'Suits' },
                  { value: 'any', label: 'All incl. separates' },
                ].map(option => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onFiltersChange({ garment: option.value, page: 1 })}
                    className={cn(
                      'h-9 rounded-lg border px-3 text-sm font-medium transition-colors',
                      (filters.garment ?? 'coat') === option.value
                        ? 'border-luxury-800 bg-luxury-900 text-white'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={(filters.garment ?? 'coat') === option.value}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-luxury-700">Tailoring length</p>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: '', label: 'Any length suffix' },
                  { value: 'L', label: 'Long (52L / 42L)' },
                  { value: 'R', label: 'Regular' },
                  { value: 'S', label: 'Short' },
                ].map(option => (
                  <button
                    key={option.value || 'any'}
                    type="button"
                    onClick={() => onFiltersChange({
                      sizeLength: option.value, page: 1,
                      ...(option.value && { styles: styles.filter(s => s !== 'measured_52') }),
                    })}
                    className={cn(
                      'h-9 rounded-lg border px-3 text-sm font-medium transition-colors',
                      (filters.sizeLength ?? '') === option.value
                        ? 'border-luxury-800 bg-luxury-900 text-white'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={(filters.sizeLength ?? '') === option.value}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-luxury-700">EU size</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onFiltersChange({ targetSizeEu: '', page: 1 })}
                  className={cn(
                    'h-9 rounded-lg border px-3 text-sm font-medium transition-colors',
                    !filters.targetSizeEu
                      ? 'border-luxury-800 bg-luxury-900 text-white'
                      : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                  )}
                  aria-pressed={!filters.targetSizeEu}
                >
                  Any size
                </button>
                {SIZES.map(size => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => onFiltersChange({ targetSizeEu: size, page: 1 })}
                    className={cn(
                      'h-9 w-11 rounded-lg border text-sm font-medium transition-colors',
                      filters.targetSizeEu === size
                        ? 'border-luxury-800 bg-luxury-900 text-white'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={filters.targetSizeEu === size}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-luxury-700">Minimum length</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onFiltersChange({ minLengthCm: 0, page: 1 })}
                  className={cn(
                    'h-9 rounded-lg border px-3 text-sm font-medium transition-colors',
                    !filters.minLengthCm
                      ? 'border-luxury-800 bg-luxury-900 text-white'
                      : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                  )}
                  aria-pressed={!filters.minLengthCm}
                >
                  Any length
                </button>
                {(filters.garment === 'suit' ? [75, 78, 79, 80, 82] : LENGTHS).map(length => (
                  <button
                    key={length}
                    type="button"
                    onClick={() => onFiltersChange({ minLengthCm: length, page: 1 })}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
                      filters.minLengthCm === length
                        ? 'border-luxury-800 bg-luxury-900 text-white'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={filters.minLengthCm === length}
                  >
                    {length}cm+
                  </button>
                ))}
              </div>
            </div>
            <label className="flex cursor-pointer items-start gap-2 text-sm text-luxury-700">
              <input
                type="checkbox"
                checked={filters.strict}
                onChange={e => onFiltersChange({ strict: e.target.checked, page: 1 })}
                className="mt-0.5 h-4 w-4 rounded border-luxury-300 text-luxury-800 focus:ring-luxury-500"
              />
              <span>{filters.minLengthCm ? 'Only confirmed size & length' : 'Only known sizes'} <span className="block text-xs text-luxury-500">Unknown values for these filters otherwise rank lower.</span></span>
            </label>
          </Section>
        )}

        {activeTab === 'color' && (
          <Section title="Excluded colors" description="Select colours to hide.">
            <div className="flex flex-wrap gap-2">
              {COLORS.map(color => {
                const excluded = excludedColors.includes(color);
                return (
                  <button
                    key={color}
                    type="button"
                    onClick={() => onFiltersChange({ excludedColors: toggleValue(excludedColors, color), page: 1 })}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm capitalize transition-colors',
                      excluded
                        ? 'border-red-300 bg-red-50 text-red-700'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={excluded}
                  >
                    {excluded && <X className="h-3 w-3" />}
                    {color}
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        {activeTab === 'price' && (
          <Section title="Price range" description="Maximum budget in CHF (prices are converted from the listing currency).">
            <select
              value={filters.maxPriceCents ? String(filters.maxPriceCents) : ''}
              onChange={e => onFiltersChange({
                maxPriceCents: e.target.value ? Number(e.target.value) : null,
                page: 1,
              })}
              className="w-full rounded-lg border border-luxury-300 bg-white px-3 py-2.5 text-sm text-luxury-800 focus:outline-none focus:ring-2 focus:ring-luxury-400"
            >
              {PRICE_RANGES.map(range => (
                <option key={range.value || 'any'} value={range.value}>{range.label}</option>
              ))}
            </select>
          </Section>
        )}

        {activeTab === 'condition' && (
          <Section title="Condition" description="Acceptable condition.">
            <div className="flex flex-wrap gap-2">
              {CONDITIONS.map(condition => {
                const selected = conditions.includes(condition);
                return (
                  <button
                    key={condition}
                    type="button"
                    onClick={() => onFiltersChange({ preferredConditions: toggleValue(conditions, condition), page: 1 })}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-sm transition-colors',
                      selected
                        ? 'border-luxury-800 bg-luxury-50 text-luxury-950'
                        : 'border-luxury-200 text-luxury-600 hover:border-luxury-400'
                    )}
                    aria-pressed={selected}
                  >
                    {condition}
                  </button>
                );
              })}
            </div>
          </Section>
        )}

        {activeTab === 'platforms' && (
          <Section title="Platforms" description="Leave empty to search them all.">
            <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {PLATFORMS.map(platform => {
                const checked = platforms.includes(platform.id);
                return (
                  <label
                    key={platform.id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors',
                      checked
                        ? 'border-luxury-800 bg-luxury-50'
                        : 'border-transparent hover:bg-luxury-50'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onFiltersChange({ platforms: toggleValue(platforms, platform.id), page: 1 })}
                      className="h-4 w-4 rounded border-luxury-300 text-luxury-800 focus:ring-luxury-500"
                    />
                    <span className="text-luxury-800">{platform.name}</span>
                  </label>
                );
              })}
            </div>
          </Section>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-luxury-200 p-4">
        <span className="text-sm text-luxury-500">
          {resultsCount} listing{resultsCount === 1 ? '' : 's'}
        </span>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={clearAll}>
            <Tag className="mr-1 h-4 w-4" />
            Clear all
          </Button>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-80 shrink-0 lg:block" aria-label="Search filters">
        <div className="sticky top-36 flex max-h-[calc(100vh-10rem)] flex-col overflow-hidden rounded-2xl border border-luxury-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-luxury-200 px-4 py-3">
            <h2 className="flex items-center gap-2 font-serif text-lg text-luxury-950">
              <SlidersHorizontal className="h-4 w-4 text-luxury-500" />
              Filters
            </h2>
            <span className="text-xs uppercase tracking-widest text-luxury-400">Refine</span>
          </div>
          {content}
        </div>
      </aside>

      {/* Mobile drawer */}
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Search filters">
          <div className="absolute inset-0 bg-black/50" onClick={onToggle} />
          <div className="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-luxury-200 px-4 py-4">
              <h2 className="font-serif text-lg text-luxury-950">Filters</h2>
              <button
                type="button"
                onClick={onToggle}
                className="rounded-lg p-2 text-luxury-500 hover:bg-luxury-100"
                aria-label="Close filters"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {content}
            <div className="border-t border-luxury-200 p-4">
              <Button fullWidth onClick={onToggle}>Apply filters</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-luxury-900">{title}</h3>
        {description && <p className="mt-0.5 text-xs text-luxury-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export default SearchFilters;
