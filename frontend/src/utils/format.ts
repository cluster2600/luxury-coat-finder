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

export function getMaterialLabels(product: Product): string[] {
  const labels: string[] = [];
  
  if (product.materialVicunaPct > 0) {
    labels.push(`Vicuña ${product.materialVicunaPct}%`);
  }
  if (product.materialCashmerePct > 0) {
    labels.push(`Cashmere ${product.materialCashmerePct}%`);
  }
  if (product.materialAlpacaPct > 0) {
    labels.push(`Alpaca ${product.materialAlpacaPct}%`);
  }
  if (product.materialCamelHairPct > 0) {
    labels.push(`Camel Hair ${product.materialCamelHairPct}%`);
  }
  if (product.materialWoolPct > 0) {
    labels.push(`Wool ${product.materialWoolPct}%`);
  }
  if (product.materialSilkPct > 0) {
    labels.push(`Silk ${product.materialSilkPct}%`);
  }
  if (product.materialOther && product.materialOther.length > 0) {
    labels.push(...product.materialOther);
  }
  
  return labels;
}

export function getPrimaryMaterial(product: Product): MaterialType | null {
  const materials: { type: MaterialType; pct: number }[] = [
    { type: 'vicuna', pct: product.materialVicunaPct },
    { type: 'cashmere', pct: product.materialCashmerePct },
    { type: 'alpaca', pct: product.materialAlpacaPct },
    { type: 'camel_hair', pct: product.materialCamelHairPct },
    { type: 'wool', pct: product.materialWoolPct },
    { type: 'silk', pct: product.materialSilkPct },
  ];
  
  const sorted = materials.filter(m => m.pct > 0).sort((a, b) => b.pct - a.pct);
  return sorted.length > 0 ? sorted[0].type : null;
}

export function getMaterialColor(material: MaterialType): string {
  const colors: Record<MaterialType, string> = {
    vicuna: 'text-amber-700 bg-amber-100 border-amber-300',
    cashmere: 'text-rose-700 bg-rose-100 border-rose-300',
    alpaca: 'text-emerald-700 bg-emerald-100 border-emerald-300',
    camel_hair: 'text-amber-800 bg-amber-100 border-amber-400',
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