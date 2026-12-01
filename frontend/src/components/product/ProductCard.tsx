import { useState } from 'react';
import { Image, X } from 'lucide-react';
import { Card, CardContent, CardFooter } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge, MaterialBadge, ScoreBadge } from '../ui/Badge';
import { formatPrice, formatRelativeTime, getMaterialLabels, getConditionColor, truncate } from '../../utils/format';
import { cn } from '../../utils/format';
import type { Product, ProductCardProps } from '../../types';

export const ProductCard = ({ 
  product, 
  isSaved = false, 
  onSave, 
  onUnsave, 
  onClick, 
  variant = 'default' 
}: ProductCardProps) => {
  const [imageError, setImageError] = useState(false);
  const [hovered, setHovered] = useState(false);
  
  const materialLabels = getMaterialLabels(product);
  const primaryMaterial = materialLabels[0]?.split(' ')[0].toLowerCase() || '';
  const conditionColor = getConditionColor(product.condition);
  
  const handleImageClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onClick?.(product);
  };

  const handleSaveClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (isSaved) {
      onUnsave?.(product.id);
    } else {
      onSave?.(product.id);
    }
  };

  const discount = product.priceOriginalCents && product.priceCurrentCents 
    ? Math.round(((product.priceOriginalCents - product.priceCurrentCents) / product.priceOriginalCents) * 100)
    : 0;

  const imageUrl = product.thumbnailUrl || product.imageUrls?.[0] || '/placeholder-coat.svg';

  if (variant === 'compact') {
    return (
      <div 
        className="flex gap-4 p-3 hover:bg-luxury-50 rounded-lg transition-colors cursor-pointer"
        onClick={() => onClick?.(product)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <div className="relative w-20 h-20 flex-shrink-0 rounded-lg overflow-hidden bg-luxury-100">
          {!imageError && (
            <img
              src={imageUrl}
              alt={product.title}
              className="w-full h-full object-cover"
              onError={() => setImageError(true)}
              loading="lazy"
            />
          )}
          {imageError && (
            <div className="w-full h-full flex items-center justify-center bg-luxury-100">
              <Image className="w-8 h-8 text-luxury-400" />
            </div>
          )}
          {discount > 0 && (
            <Badge variant="danger" size="sm" className="absolute top-1 left-1">
              -{discount}%
            </Badge>
          )}
        </div>
        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <h4 className="font-medium text-luxury-900 truncate">{product.title}</h4>
            <p className="text-sm text-luxury-500 truncate">{product.brand}</p>
            <div className="flex flex-wrap gap-1 mt-1">
              {materialLabels.slice(0, 2).map((label, i) => (
                <Badge key={i} variant="material" size="sm">{label}</Badge>
              ))}
              {materialLabels.length > 2 && (
                <Badge variant="default" size="sm">+{materialLabels.length - 2}</Badge>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="font-semibold text-luxury-900">{formatPrice(product.priceCurrentCents, product.priceCurrency)}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleSaveClick}
              className={isSaved ? 'text-red-500' : 'text-luxury-400 hover:text-red-500'}
              aria-label={isSaved ? 'Remove from saved' : 'Save'}
            >
              <svg className={cn('w-4 h-4', isSaved ? 'fill-current' : '')} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
              </svg>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Card 
      variant="elevated" 
      hover 
      className="group flex flex-col h-full"
      onClick={() => onClick?.(product)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-t-xl bg-luxury-100">
        {!imageError && (
          <img
            src={imageUrl}
            alt={product.title}
            className={cn(
              'w-full h-full object-cover transition-transform duration-500',
              hovered && 'scale-105'
            )}
            onError={() => setImageError(true)}
            loading="lazy"
          />
        )}
        {imageError && (
          <div className="w-full h-full flex items-center justify-center bg-luxury-100">
            <Image className="w-16 h-16 text-luxury-300" />
          </div>
        )}

        {/* Badges overlay */}
        <div className="absolute top-3 left-3 right-3 flex flex-col gap-1.5">
          <div className="flex justify-between">
            <div className="flex gap-1.5">
              {discount > 0 && (
                <Badge variant="danger" size="sm">-{discount}%</Badge>
              )}
              {product.materialVicunaPct > 0 && (
                <Badge variant="gold" size="sm" dot>Vicuña {product.materialVicunaPct}%</Badge>
              )}
              {product.materialCashmerePct > 0 && product.materialCashmerePct >= 50 && (
                <Badge variant="material" size="sm" dot>Cashmere {product.materialCashmerePct}%</Badge>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                'p-1.5 bg-white/90 backdrop-blur-sm',
                isSaved ? 'text-red-500' : 'text-luxury-400 hover:text-red-500'
              )}
              onClick={handleSaveClick}
              aria-label={isSaved ? 'Remove from saved' : 'Save to watchlist'}
            >
              <svg className={cn('w-5 h-5', isSaved ? 'fill-current' : '')} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
              </svg>
            </Button>
          </div>
          
          {/* Platform badge */}
          <div className="flex justify-end">
            <Badge variant="luxury" size="sm" className="px-2 py-1">
              {product.platform?.displayName || product.platformId}
            </Badge>
          </div>
        </div>

        {/* Condition badge bottom */}
        {product.condition && (
          <div className="absolute bottom-3 left-3">
            <Badge variant="default" size="sm" className={conditionColor}>
              {product.condition}
            </Badge>
          </div>
        )}
      </div>

      <CardContent className="flex-1 flex flex-col">
        <div className="mb-3">
          <h3 className="font-serif text-lg font-semibold text-luxury-900 line-clamp-2 group-hover:text-luxury-700 transition-colors">
            {product.title}
          </h3>
          {product.brand && (
            <p className="text-sm text-luxury-500 mt-1 truncate">{product.brand}</p>
          )}
        </div>

        {/* Material badges */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          {materialLabels.slice(0, 3).map((label, i) => (
            <MaterialBadge key={i} material={label.split(' ')[0]} percentage={parseInt(label.split(' ')[1]?.replace('%', '') || '0')} size="sm" />
          ))}
          {materialLabels.length > 3 && (
            <Badge variant="default" size="sm">+{materialLabels.length - 3} more</Badge>
          )}
        </div>

        {/* Specs */}
        <div className="flex flex-wrap items-center gap-3 text-sm text-luxury-600 mb-3">
          {product.sizeEu && (
            <span className="flex items-center gap-1 px-2 py-1 bg-luxury-100 rounded-full">
              <span className="font-medium">EU {product.sizeEu}</span>
            </span>
          )}
          {product.lengthCm && (
            <span className="flex items-center gap-1">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
              {product.lengthCm}cm
            </span>
          )}
          {product.totalScore > 0 && (
            <ScoreBadge score={product.totalScore} label="Match" size="sm" />
          )}
        </div>
      </CardContent>

      <CardFooter className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-serif text-xl font-semibold text-luxury-900">
            {formatPrice(product.priceCurrentCents, product.priceCurrency)}
          </span>
          {product.priceOriginalCents && product.priceCurrentCents != null && product.priceOriginalCents > product.priceCurrentCents && (
            <span className="text-sm text-luxury-400 line-through">
              {formatPrice(product.priceOriginalCents, product.priceCurrency)}
            </span>
          )}
        </div>
        
        <div className="flex items-center gap-2 text-xs text-luxury-500">
          {product.sellerLocation && (
            <span className="flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
              {truncate(product.sellerLocation, 20)}
            </span>
          )}
          {product.listedAt && (
            <span className="flex items-center gap-1">
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {formatRelativeTime(product.listedAt)}
            </span>
          )}
        </div>
      </CardFooter>
    </Card>
  );
};

export const ProductGrid = ({ 
  products, 
  onProductClick, 
  onSave, 
  onUnsave, 
  savedIds = new Set<string>(),
  variant = 'default',
  columns = { base: 1, sm: 2, lg: 3, xl: 4 }
}: {
  products: Product[];
  onProductClick?: (product: Product) => void;
  onSave?: (id: string) => void;
  onUnsave?: (id: string) => void;
  savedIds?: Set<string>;
  variant?: ProductCardProps['variant'];
  columns?: Record<string, number>;
}) => {
  if (products.length === 0) {
    return (
      <div className="col-span-full py-16 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-luxury-100 mb-4">
          <Image className="w-8 h-8 text-luxury-400" />
        </div>
        <h3 className="font-serif text-xl text-luxury-700 mb-2">No coats found</h3>
        <p className="text-luxury-500">Try adjusting your filters or search terms</p>
      </div>
    );
  }

  return (
    <div 
      className={cn(
        'grid gap-6',
        'grid-cols-1',
        columns.sm && 'sm:grid-cols-2',
        columns.lg && 'lg:grid-cols-3',
        columns.xl && 'xl:grid-cols-4'
      )}
      role="list"
      aria-label="Coat listings"
    >
      {products.map((product, index) => (
        <ProductCard
          key={product.id}
          product={product}
          isSaved={savedIds.has(product.id)}
          onSave={onSave}
          onUnsave={onUnsave}
          onClick={onProductClick}
          variant={variant}
          style={{ animationDelay: `${index * 50}ms` }}
        />
      ))}
    </div>
  );
};