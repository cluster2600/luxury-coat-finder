import type { Product, MaterialType } from '../types';

export function formatPrice(cents: number | null, currency: string = 'EUR'): string {
  if (cents === null || cents === undefined) return 'Price on request';
  
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  
  return formatter.format(cents / 100);
}

export function formatPriceWithDecimals(cents: number | null, currency: string = 'EUR'): string {
  if (cents === null || cents === undefined) return 'Price on request';
  
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  
  return formatter.format(cents / 100);
}

export function formatDiscount(original: number | null, current: number | null): string {
  if (!original || !current || original <= current) return '';
  const pct = Math.round(((original - current) / original) * 100);
  return `-${pct}%`;
}

export function calculateDiscount(original: number | null, current: number | null): number {
  if (!original || !current || original <= current) return 0;
  return Math.round(((original - current) / original) * 100);
}

export function formatNumber(num: number | null): string {
  if (num === null || num === undefined) return '';
  return new Intl.NumberFormat('en-US').format(num);
}

export function formatDate(dateString: string | null): string {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function formatRelativeTime(dateString: string | null): string {
  if (!dateString) return '';
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    
    if (diffDays > 30) {
      return formatDate(dateString);
    } else if (diffDays > 0) {
      return `${diffDays}d ago`;
    } else if (diffHours > 0) {
      return `${diffHours}h ago`;
    } else if (diffMinutes > 0) {
      return `${diffMinutes}m ago`;
    } else {
      return 'Just now';
    }
  } catch {
    return '';
  }
}

export function formatLength(cm: number | null): string {
  if (!cm) return '';
  return `${cm} cm`;
}

export function formatSize(size: string | null): string {
  if (!size) return '';
  return size.toUpperCase();
}

/** "Cashmere 70%", or just "Cashmere" when the percentage is unknown (-1). */
function materialLabel(name: string, pct: number | null | undefined): string | null {
  if (pct === -1) return name;
  if (pct && pct > 0) return `${name} ${pct}%`;
  return null;
}

export function getMaterialLabels(product: Product): string[] {
  if (Array.isArray(product.materialLabels) && product.materialLabels.length > 0) {
    return product.materialLabels;
  }
  const labels = [
    materialLabel('Vicuña', product.materialVicunaPct),
    materialLabel('Cashmere', product.materialCashmerePct),
    materialLabel('Alpaca', product.materialAlpacaPct),
    materialLabel('Camel Hair', product.materialCamelHairPct),
    materialLabel('Yak', product.materialYakPct ?? 0),
    materialLabel('Guanaco', product.materialGuanacoPct ?? 0),
    materialLabel('Qiviut', product.materialQiviutPct ?? 0),
    materialLabel('Llama', product.materialLlamaPct ?? 0),
    materialLabel('Mohair', product.materialMohairPct ?? 0),
    materialLabel('Wool', product.materialWoolPct),
    materialLabel('Silk', product.materialSilkPct),
  ].filter((label): label is string => Boolean(label));
  if (product.materialOther && product.materialOther.length > 0) {
    labels.push(...product.materialOther);
  }
  return labels;
}

/** Main display price: the server's CHF string, falling back to the source price. */
export function displayPrice(product: Product): string {
  if (product.formattedPrice) return product.formattedPrice;
  if (product.priceChfCents != null) return formatPrice(product.priceChfCents, 'CHF');
  return formatPrice(product.priceCurrentCents, product.priceCurrency || 'EUR');
}

/** Source-currency price, only when it differs from the CHF display. */
export function sourcePrice(product: Product): string | null {
  const source = product.formattedSourcePrice
    ?? (product.priceCurrency && product.priceCurrency !== 'CHF' && product.priceCurrentCents != null
      ? formatPrice(product.priceCurrentCents, product.priceCurrency)
      : null);
  return source && source !== displayPrice(product) ? source : null;
}

export function getPrimaryMaterial(product: Product): MaterialType | null {
  const materials: { type: MaterialType; pct: number }[] = [
    { type: 'vicuna', pct: product.materialVicunaPct },
    { type: 'cashmere', pct: product.materialCashmerePct },
    { type: 'alpaca', pct: product.materialAlpacaPct },
    { type: 'camel_hair', pct: product.materialCamelHairPct },
    { type: 'yak', pct: product.materialYakPct ?? 0 },
    { type: 'guanaco', pct: product.materialGuanacoPct ?? 0 },
    { type: 'qiviut', pct: product.materialQiviutPct ?? 0 },
    { type: 'llama', pct: product.materialLlamaPct ?? 0 },
    { type: 'mohair', pct: product.materialMohairPct ?? 0 },
    { type: 'wool', pct: product.materialWoolPct },
    { type: 'silk', pct: product.materialSilkPct },
  ];
  
  const sorted = materials.filter(m => m.pct > 0 || m.pct === -1).sort((a, b) => b.pct - a.pct);
  return sorted.length > 0 ? sorted[0].type : null;
}

export function getMaterialColor(material: MaterialType): string {
  const colors: Record<MaterialType, string> = {
    vicuna: 'text-amber-700 bg-amber-100 border-amber-300',
    cashmere: 'text-rose-700 bg-rose-100 border-rose-300',
    alpaca: 'text-emerald-700 bg-emerald-100 border-emerald-300',
    camel_hair: 'text-amber-800 bg-amber-100 border-amber-400',
    yak: 'text-stone-800 bg-stone-100 border-stone-400',
    guanaco: 'text-orange-800 bg-orange-100 border-orange-400',
    qiviut: 'text-slate-800 bg-slate-100 border-slate-400',
    llama: 'text-yellow-800 bg-yellow-100 border-yellow-400',
    mohair: 'text-violet-800 bg-violet-100 border-violet-300',
    wool: 'text-slate-700 bg-slate-100 border-slate-300',
    silk: 'text-purple-700 bg-purple-100 border-purple-300',
  };
  return colors[material] || 'text-gray-700 bg-gray-100 border-gray-300';
}

export function getMaterialIcon(material: MaterialType): string {
  const icons: Record<MaterialType, string> = {
    vicuna: '🦙',
    cashmere: '🐐',
    alpaca: '🦙',
    camel_hair: '🐫',
    yak: '🐂',
    guanaco: '🦙',
    qiviut: '🐃',
    llama: '🦙',
    mohair: '🧶',
    wool: '🐑',
    silk: '🧵',
  };
  return icons[material] || '🧶';
}

export function getConditionColor(condition: string | null): string {
  if (!condition) return 'text-gray-600 bg-gray-100 border-gray-300';
  
  const normalized = condition.toLowerCase();
  if (normalized.includes('new') || normalized.includes('unused')) {
    return 'text-emerald-700 bg-emerald-100 border-emerald-300';
  }
  if (normalized.includes('like new') || normalized.includes('excellent')) {
    return 'text-green-700 bg-green-100 border-green-300';
  }
  if (normalized.includes('good')) {
    return 'text-blue-700 bg-blue-100 border-blue-300';
  }
  if (normalized.includes('fair')) {
    return 'text-amber-700 bg-amber-100 border-amber-300';
  }
  if (normalized.includes('poor') || normalized.includes('worn')) {
    return 'text-red-700 bg-red-100 border-red-300';
  }
  return 'text-gray-700 bg-gray-100 border-gray-300';
}

export function getScoreColor(score: number): string {
  if (score >= 0.8) return 'text-emerald-700 bg-emerald-100';
  if (score >= 0.6) return 'text-green-700 bg-green-100';
  if (score >= 0.4) return 'text-amber-700 bg-amber-100';
  if (score >= 0.2) return 'text-orange-700 bg-orange-100';
  return 'text-red-700 bg-red-100';
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length).trim() + '...';
}

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

export function classNames(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function cn(...inputs: (string | number | boolean | Record<string, boolean | undefined> | undefined | null)[]): string {
  return inputs
    .flatMap(input => {
      if (typeof input === 'string' || typeof input === 'number') return [String(input)];
      if (input && typeof input === 'object') {
        return Object.entries(input)
          .filter(([, value]) => value)
          .map(([key]) => key);
      }
      return [];
    })
    .join(' ');
}