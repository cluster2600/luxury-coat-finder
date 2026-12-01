import type { SearchFilters } from '../types';

export function buildSearchQuery(filters: SearchFilters): { query: string; params: unknown[] } {
  const conditions: string[] = ['is_active = 1', 'is_sold = 0'];
  const params: unknown[] = [];

  // Free-text query (title, brand, description)
  if (filters.q) {
    const like = `%${filters.q}%`;
    conditions.push('(title LIKE ? OR brand LIKE ? OR description LIKE ?)');
    params.push(like, like, like);
  }

  // Materials
  if (filters.materials && filters.materials.length > 0) {
    const materialConditions = filters.materials.map(m => {
      switch (m) {
        case 'cashmere':
          return 'material_cashmere_pct > 0';
        case 'alpaca':
          return 'material_alpaca_pct > 0';
        case 'camel_hair':
          return 'material_camel_hair_pct > 0';
        case 'vicuna':
          return 'material_vicuna_pct > 0';
        case 'wool':
          return 'material_wool_pct > 0';
        case 'silk':
          return 'material_silk_pct > 0';
        default:
          return '1=0';
      }
    });
    conditions.push(`(${materialConditions.join(' OR ')})`);
  }

  // Excluded colors (black by default)
  const excludedColors = filters.excludedColors?.length ? filters.excludedColors : ['black'];
  for (const color of excludedColors) {
    conditions.push("LOWER(COALESCE(color_primary, '')) NOT LIKE ?");
    params.push(`%${color.toLowerCase()}%`);
    if (color.toLowerCase() === 'black') conditions.push('is_black = 0');
  }

  // Size
  if (filters.targetSizeEu) {
    // Match both exact EU sizes and inclusive ranges such as "50-52".
    conditions.push(`(
      size_eu = ? OR (
        size_eu LIKE '%-%'
        AND CAST(substr(size_eu, 1, instr(size_eu, '-') - 1) AS INTEGER) <= ?
        AND CAST(substr(size_eu, instr(size_eu, '-') + 1) AS INTEGER) >= ?
      )
    )`);
    params.push(filters.targetSizeEu, Number(filters.targetSizeEu), Number(filters.targetSizeEu));
  }

  // Minimum length
  if (filters.minLengthCm) {
    conditions.push('length_cm >= ?');
    params.push(filters.minLengthCm);
  }

  // Max price
  if (filters.maxPriceCents) {
    conditions.push('price_current_cents <= ?');
    params.push(filters.maxPriceCents);
  }

  // Preferred brands
  if (filters.preferredBrands && filters.preferredBrands.length > 0) {
    const placeholders = filters.preferredBrands.map(() => '?').join(',');
    conditions.push(`brand IN (${placeholders})`);
    params.push(...filters.preferredBrands);
  }

  // Preferred conditions
  if (filters.preferredConditions && filters.preferredConditions.length > 0) {
    const placeholders = filters.preferredConditions.map(() => '?').join(',');
    conditions.push(`condition IN (${placeholders})`);
    params.push(...filters.preferredConditions);
  }

  // Ships to country (SQLite/D1 JSON1)
  if (filters.shipsToCountry) {
    conditions.push('EXISTS (SELECT 1 FROM json_each(products.ships_to) WHERE json_each.value = ?)');
    params.push(filters.shipsToCountry);
  }

  // Platforms
  if (filters.platforms && filters.platforms.length > 0) {
    const placeholders = filters.platforms.map(() => '?').join(',');
    conditions.push(`platform_id IN (${placeholders})`);
    params.push(...filters.platforms);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  
  return {
    query: `SELECT * FROM products ${whereClause}`,
    params,
  };
}

export function calculateScores(product: any, filters: SearchFilters) {
  let materialScore = 0;
  let sizeScore = 0;
  let lengthScore = 0;
  let colorScore = 1; // Default 1 if not black

  // Material score
  if (filters.materials && filters.materials.length > 0) {
    let matchedMaterials = 0;
    let totalMaterialPct = 0;
    
    for (const material of filters.materials) {
      let pct = 0;
      switch (material) {
        case 'vicuna':
          pct = product.materialVicunaPct || 0;
          break;
        case 'cashmere':
          pct = product.materialCashmerePct || 0;
          break;
        case 'alpaca':
          pct = product.materialAlpacaPct || 0;
          break;
        case 'camel_hair':
          pct = product.materialCamelHairPct || 0;
          break;
        case 'wool':
          pct = product.materialWoolPct || 0;
          break;
        case 'silk':
          pct = product.materialSilkPct || 0;
          break;
      }
      
      if (pct > 0) {
        matchedMaterials++;
        totalMaterialPct += pct;
      }
    }
    
    materialScore = matchedMaterials / filters.materials.length * 0.7 + (totalMaterialPct / 100) * 0.3;
  }

  // Size score
  if (filters.targetSizeEu && product.sizeEu) {
    const targetSize = parseInt(filters.targetSizeEu);
    const range = String(product.sizeEu).match(/^(\d{2})\s*[-–]\s*(\d{2})$/);
    if (range && !isNaN(targetSize)) {
      const lower = Number(range[1]);
      const upper = Number(range[2]);
      const diff = targetSize < lower ? lower - targetSize : targetSize > upper ? targetSize - upper : 0;
      sizeScore = Math.max(0, 1 - diff / 4);
    } else {
      const productSize = parseInt(product.sizeEu);
      if (!isNaN(targetSize) && !isNaN(productSize)) {
        const diff = Math.abs(targetSize - productSize);
        sizeScore = Math.max(0, 1 - diff / 4); // Perfect match = 1, 4 sizes off = 0
      }
    }
  }

  // Length score
  if (filters.minLengthCm && product.lengthCm) {
    if (product.lengthCm >= filters.minLengthCm) {
      lengthScore = Math.min(1, product.lengthCm / filters.minLengthCm);
    } else {
      lengthScore = product.lengthCm / filters.minLengthCm;
    }
  }

  // Color score (0 if black, 1 otherwise)
  colorScore = product.isBlack ? 0 : 1;

  // Total score (weighted)
  const totalScore = 
    materialScore * 0.4 +
    sizeScore * 0.25 +
    lengthScore * 0.2 +
    colorScore * 0.15;

  return {
    materialScore: Math.round(materialScore * 100) / 100,
    sizeScore: Math.round(sizeScore * 100) / 100,
    lengthScore: Math.round(lengthScore * 100) / 100,
    colorScore,
    totalScore: Math.round(totalScore * 100) / 100,
  };
}

export function parsePrice(priceStr: string): { original: number | null; current: number; currency: string } | null {
  if (!priceStr) return null;
  
  // Match patterns like "€1,295", "$1,295.00", "£1,295", "1 295 €", etc.
  const priceRegex = /([€$£¥]?)\s*([\d\s,.]+)\s*([€$£¥]?)?/;
  const match = priceStr.match(priceRegex);
  
  if (!match) return null;
  
  const currencySymbol = match[1] || match[3] || '';
  const currencyCode = priceStr.match(/\b(CHF|EUR|USD|GBP|JPY|CAD|AUD)\b/i)?.[1]?.toUpperCase();
  const amountStr = match[2].replace(/[,\s]/g, '').replace(/\.(?=\d{3})/g, '');
  const amount = parseFloat(amountStr);

  if (isNaN(amount)) return null;

  const currencyMap: Record<string, string> = {
    '€': 'EUR',
    '$': 'USD',
    '£': 'GBP',
    '¥': 'JPY',
  };

  return {
    original: null,
    current: Math.round(amount * 100),
    currency: currencyCode || currencyMap[currencySymbol] || 'EUR',
  };
}

export function parseSize(sizeStr: string): { eu: string | null; us: string | null; uk: string | null; it: string | null; fr: string | null; jp: string | null } {
  if (!sizeStr) return { eu: null, us: null, uk: null, it: null, fr: null, jp: null };
  
  const normalized = sizeStr.toUpperCase().trim();
  
  // EU sizes
  const euMatch = normalized.match(/(?:EU|EUR|IT|FR|DE)?\s*(\d{2})/);
  const eu = euMatch ? euMatch[1] : null;
  
  // US sizes
  const usMatch = normalized.match(/(?:US|USA)?\s*(\d{1,2})/);
  const us = usMatch ? usMatch[1] : null;
  
  // UK sizes
  const ukMatch = normalized.match(/(?:UK|GB)?\s*(\d{1,2})/);
  const uk = ukMatch ? ukMatch[1] : null;
  
  // IT sizes (same as EU typically)
  const it = eu;
  
  // FR sizes (same as EU typically)
  const fr = eu;
  
  // JP sizes
  const jpMatch = normalized.match(/(?:JP|JPN)?\s*(\d{2,3})/);
  const jp = jpMatch ? jpMatch[1] : null;
  
  return { eu, us, uk, it, fr, jp };
}

export function detectColor(text: string): { primary: string | null; secondary: string | null; hex: string | null; isBlack: boolean } {
  if (!text) return { primary: null, secondary: null, hex: null, isBlack: false };
  
  const lowerText = text.toLowerCase();
  
  // Color keywords mapping
  const colorKeywords: Record<string, { primary: string; hex: string }> = {
    black: { primary: 'Black', hex: '#000000' },
    white: { primary: 'White', hex: '#FFFFFF' },
    navy: { primary: 'Navy', hex: '#000080' },
    blue: { primary: 'Blue', hex: '#0000FF' },
    grey: { primary: 'Grey', hex: '#808080' },
    gray: { primary: 'Grey', hex: '#808080' },
    charcoal: { primary: 'Charcoal', hex: '#36454F' },
    brown: { primary: 'Brown', hex: '#A52A2A' },
    tan: { primary: 'Tan', hex: '#D2B48C' },
    beige: { primary: 'Beige', hex: '#F5F5DC' },
    camel: { primary: 'Camel', hex: '#C19A6B' },
    cream: { primary: 'Cream', hex: '#FFFDD0' },
    ivory: { primary: 'Ivory', hex: '#FFFFF0' },
    red: { primary: 'Red', hex: '#FF0000' },
    burgundy: { primary: 'Burgundy', hex: '#800020' },
    maroon: { primary: 'Maroon', hex: '#800000' },
    green: { primary: 'Green', hex: '#008000' },
    olive: { primary: 'Olive', hex: '#808000' },
    khaki: { primary: 'Khaki', hex: '#F0E68C' },
    pink: { primary: 'Pink', hex: '#FFC0CB' },
    purple: { primary: 'Purple', hex: '#800080' },
    violet: { primary: 'Violet', hex: '#EE82EE' },
    orange: { primary: 'Orange', hex: '#FFA500' },
    yellow: { primary: 'Yellow', hex: '#FFFF00' },
    gold: { primary: 'Gold', hex: '#FFD700' },
    silver: { primary: 'Silver', hex: '#C0C0C0' },
  };
  
  // Check for exact color matches
  for (const [keyword, color] of Object.entries(colorKeywords)) {
    if (lowerText.includes(keyword)) {
      return {
        primary: color.primary,
        secondary: null,
        hex: color.hex,
        isBlack: keyword === 'black',
      };
    }
  }
  
  return { primary: null, secondary: null, hex: null, isBlack: false };
}

export function extractMaterials(text: string): Record<string, number> {
  if (!text) return {};
  
  const lowerText = text.toLowerCase();
  const materials: Record<string, number> = {};
  
  // Material patterns with percentages
  const patterns = [
    { regex: /(\d+)%\s*(?:cashmere|cachemire|kaschmir|cachemira|cashmere wool|kashmir)/gi, key: 'cashmere' },
    { regex: /(\d+)%\s*(?:alpaca|alpaga|baby alpaca|royal alpaca|suri alpaca|huacaya alpaca)/gi, key: 'alpaca' },
    { regex: /(\d+)%\s*(?:camel hair|camelhair|poil de chameau|kamelhaar|pelo di cammello|pelo de camello|ラクダ毛|骆驼毛|낙타털)/gi, key: 'camel_hair' },
    { regex: /(\d+)%\s*(?:vicuna|vicuña|vigogne|vikunja|vigogna|ビクーニャ|维库纳|비쿠냐)/gi, key: 'vicuna' },
    { regex: /(\d+)%\s*(?:wool|laine|wolle|lana|lana|ウール|羊毛|울)/gi, key: 'wool' },
    { regex: /(\d+)%\s*(?:silk|soie|seide|seta|seda|シルク|丝绸|실크)/gi, key: 'silk' },
  ];
  
  for (const pattern of patterns) {
    const matches = [...lowerText.matchAll(pattern.regex)];
    if (matches.length > 0) {
      // Take the highest percentage found
      const maxPct = Math.max(...matches.map(m => parseInt(m[1])));
      materials[pattern.key] = maxPct;
    }
  }
  
  // If no percentages found but material mentioned, assume 100%
  const materialKeywords = {
    cashmere: ['cashmere', 'cachemire', 'kaschmir', 'cachemira', 'kashmir'],
    alpaca: ['alpaca', 'alpaga', 'baby alpaca', 'royal alpaca'],
    camel_hair: ['camel hair', 'camelhair', 'poil de chameau', 'kamelhaar'],
    vicuna: ['vicuna', 'vicuña', 'vigogne', 'vikunja', 'vigogna'],
    wool: ['wool', 'laine', 'wolle', 'lana'],
    silk: ['silk', 'soie', 'seide', 'seta', 'seda'],
  };
  
  for (const [key, keywords] of Object.entries(materialKeywords)) {
    if (!materials[key] && keywords.some(k => lowerText.includes(k))) {
      materials[key] = 100;
    }
  }
  
  return materials;
}