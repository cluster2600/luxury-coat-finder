import { useState } from 'react';
import { Image } from 'lucide-react';
import { Card, CardContent, CardFooter } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge, ScoreBadge } from '../ui/Badge';
import { ProductImage } from './ProductImage';
import {
  displayPrice,
  sourcePrice,
  formatRelativeTime,
  getMaterialLabels,
  getConditionColor,
  truncate,
  cn,
} from '../../utils/format';
import { useOwner } from '../../hooks/useOwner';
import type { Product, ProductCardProps } from '../../types';

const HEART_PATH =
  'M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z';

const MISLABELED_FIELD_LABELS: Record<string, string> = {
  materials: 'composition',
  size_eu: 'size',
  size_length: 'tailoring length',
  brand: 'brand',
  gender: 'gender',
  vicuna_hidden: 'hidden vicuña',
};

/** Red "mislabeled" tag: the label read in the photos contradicts the seller. */
export const MislabeledBadge = ({ product, size = 'sm' }: { product: Product; size?: 'sm' | 'md' }) => {
  if (!product.mislabeled) return null;
  const fields = (product.labelCorrections ?? [])
    .map(correction => MISLABELED_FIELD_LABELS[correction.field])
    .filter(Boolean);
  const title = fields.length > 0
    ? `Seller mislabeled it — corrected from the label in the photos: ${fields.join(', ')}`
    : 'Seller mislabeled it — corrected from the label in the photos';
  return (
    <Badge variant="danger" size={size} dot title={title}>
      mislabeled
    </Badge>
  );
};

/** Gold "hidden gem" tag: label photos reveal more value than the ad claims. */
export const HiddenGemBadge = ({ product, size = 'sm' }: { product: Product; size?: 'sm' | 'md' }) => {
  const score = product.hiddenGemScore ?? 0;
  if (score < 50) return null;
  const reasons = (product.hiddenGemReasons ?? []).join('; ');
  return (
    <Badge variant="gold" size={size} dot title={reasons ? `Hidden gem ${Math.round(score)}/100 — ${reasons}` : `Hidden gem ${Math.round(score)}/100`}>
      hidden gem {Math.round(score)}
    </Badge>
  );
};

/** "size unconfirmed" / "length unconfirmed" chips for listings we couldn't verify. */
export const ConfirmationBadges = ({ product, size = 'sm' }: { product: Product; size?: 'sm' | 'md' }) => {
  const sizeUnknown = product.sizeConfirmed === false;
  const lengthUnknown = product.lengthConfirmed === false;
  return (
    <>
      {product.garment === 'suit' && <Badge size={size}>{product.suitSet === 'complete' ? 'Set stated' : 'Set unconfirmed'}</Badge>}
      {!product.listingChecked && <Badge size={size} variant="warning">Stock unverified</Badge>}
      {product.armaniDate?.candidate && <Badge variant="gold" size={size}>1980–85 lead</Badge>}
      {product.armaniDate?.reissue && <Badge variant="warning" size={size}>Possible reissue</Badge>}
      {(product.belowMarketPct ?? 0) > 0 && <Badge size={size}>{product.belowMarketPct}% below median ask</Badge>}
      {sizeUnknown && (
        <Badge variant="warning" size={size} title="The listing does not state a size we could verify">
          size unconfirmed
        </Badge>
      )}
      {lengthUnknown && (
        <Badge variant="warning" size={size} title="The listing does not state a length we could verify">
          length unconfirmed
        </Badge>
      )}
    </>
  );
};

export const ProductCard = ({
  product,
  isSaved = false,
  onSave,
  onUnsave,
  onClick,
  variant = 'default',
}: ProductCardProps) => {
  const [hovered, setHovered] = useState(false);
  const [busy, setBusy] = useState(false);

  const materialLabels = getMaterialLabels(product);
  const conditionColor = getConditionColor(product.condition);
  const canSave = Boolean(onSave && onUnsave);
  const price = displayPrice(product);
  const source = sourcePrice(product);

  const handleSaveClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      if (isSaved) await onUnsave?.(product.id);
      else await onSave?.(product.id);
    } finally {
      setBusy(false);
    }
  };

  const discount = product.priceOriginalCents && product.priceCurrentCents
    ? Math.round(((product.priceOriginalCents - product.priceCurrentCents) / product.priceOriginalCents) * 100)
    : 0;

  const heart = canSave && (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleSaveClick}
      disabled={busy}
      className={cn(
        variant === 'compact' ? '' : 'p-1.5 bg-white/90 backdrop-blur-sm',
        isSaved ? 'text-red-500' : 'text-luxury-400 hover:text-red-500'
      )}
      aria-label={isSaved ? 'Remove from saved' : 'Save'}
      aria-pressed={isSaved}
    >
      <svg className={cn(variant === 'compact' ? 'w-4 h-4' : 'w-5 h-5', isSaved ? 'fill-current' : '')} fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={HEART_PATH} />
      </svg>
    </Button>
  );

  if (variant === 'compact') {
    return (
      <div
        className="flex gap-4 p-3 hover:bg-luxury-50 rounded-lg transition-colors cursor-pointer"
        onClick={() => onClick?.(product)}
        role="listitem"
      >
        <div className="relative w-20 h-20 flex-shrink-0 rounded-lg overflow-hidden bg-luxury-100">
          <ProductImage
            product={product}
            className="w-full h-full object-cover"
            fallback={(
              <div className="w-full h-full flex items-center justify-center bg-luxury-100">
                <Image className="w-8 h-8 text-luxury-400" />
              </div>
            )}
          />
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
              {materialLabels.slice(0, 2).map(label => (
                <Badge key={label} variant="material" size="sm">{label}</Badge>
              ))}
              {product.sizeEu && <Badge size="sm">EU {product.sizeEu}{product.sizeLength ?? ''}</Badge>}
              {product.lengthCm && <Badge size="sm">{product.lengthCm} cm</Badge>}
              <MislabeledBadge product={product} />
              <HiddenGemBadge product={product} />
              <ConfirmationBadges product={product} />
            </div>
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="font-semibold text-luxury-900">
              {price}
              {source && <span className="ml-2 text-xs font-normal text-luxury-400">{source}</span>}
            </span>
            {heart}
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
      role="listitem"
    >
      <div className="relative aspect-[3/4] overflow-hidden rounded-t-xl bg-luxury-100">
        <ProductImage
          product={product}
          className={cn('w-full h-full object-cover transition-transform duration-500', hovered && 'scale-105')}
          fallback={(
            <div className="w-full h-full flex items-center justify-center bg-luxury-100">
              <Image className="w-16 h-16 text-luxury-300" />
            </div>
          )}
        />

        <div className="absolute top-3 left-3 right-3 flex flex-col gap-1.5">
          <div className="flex justify-between">
            <div className="flex gap-1.5">
              {discount > 0 && <Badge variant="danger" size="sm">-{discount}%</Badge>}
              <MislabeledBadge product={product} />
              <HiddenGemBadge product={product} />
              {(product.materialVicunaPct > 0 || product.materialVicunaPct === -1) && (
                <Badge variant="gold" size="sm" dot title={product.vicunaHidden ? 'Read on the label; the seller does not mention vicuña' : undefined}>
                  {product.vicunaHidden ? 'Hidden vicuña' : 'Vicuña'}
                </Badge>
              )}
              {product.milanoVice && (
                <Badge variant="gold" size="sm" dot title="Read on the label in the photos: G. Armani exclusive for MILANO VICE">
                  Milano Vice
                </Badge>
              )}
              {product.rlLine === 'purple_label' && (
                <Badge variant="gold" size="sm" dot title="Ralph Lauren Purple Label read on the neck label in the photos">
                  Purple Label
                </Badge>
              )}
              {product.workingCuffs && (
                <Badge variant="gold" size="sm" dot title="Working (surgeon's) cuffs: the sleeve buttons really unbutton">
                  Working cuffs
                </Badge>
              )}
              {(product.labelOrigin === 'Italy' || product.labelOrigin === 'USA' || product.labelOrigin === 'UK') && (
                <Badge variant="luxury" size="sm" title={`Printed on the care label in the photos: Made in ${product.labelOrigin}`}>
                  Made in {product.labelOrigin}
                </Badge>
              )}
              {(product.furCollar || product.furLining) && product.furKind !== 'faux' && (
                <Badge variant="luxury" size="sm" title={product.furKind ?? 'fur'}>
                  {product.furCollar ? 'Fur collar' : 'Fur lined'}{product.furKind && product.furKind !== 'fur' ? ` · ${product.furKind}` : ''}
                </Badge>
              )}
            </div>
            {heart}
          </div>
          <div className="flex justify-end">
            <Badge variant="luxury" size="sm" className="px-2 py-1">
              {product.platform?.displayName || product.platformId}
            </Badge>
          </div>
        </div>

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
          {product.brand && <p className="text-sm text-luxury-500 mt-1 truncate">{product.brand}</p>}
        </div>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {materialLabels.slice(0, 3).map(label => (
            <Badge key={label} variant="material" size="sm">{label}</Badge>
          ))}
          {materialLabels.length > 3 && (
            <Badge variant="default" size="sm">+{materialLabels.length - 3} more</Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm text-luxury-600 mb-3">
          {product.sizeEu && (
            <span className="px-2 py-1 bg-luxury-100 rounded-full font-medium">EU {product.sizeEu}{product.sizeLength ?? ''}</span>
          )}
          {product.lengthCm && (
            <span className="px-2 py-1 bg-luxury-100 rounded-full font-medium">{product.lengthCm} cm</span>
          )}
          <ConfirmationBadges product={product} />
          {product.totalScore > 0 && <ScoreBadge score={product.totalScore} label="Match" size="sm" />}
        </div>
      </CardContent>

      <CardFooter className="flex items-center justify-between">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="font-serif text-xl font-semibold text-luxury-900">{price}</span>
            {product.formattedOriginalPrice && discount > 0 && (
              <span className="text-sm text-luxury-400 line-through">{product.formattedOriginalPrice}</span>
            )}
          </div>
          {source && <span className="text-xs text-luxury-400">{source} on {product.platform?.displayName || product.platformId}</span>}
        </div>

        <div className="flex items-center gap-2 text-xs text-luxury-500">
          {product.sellerLocation && <span>{truncate(product.sellerLocation, 20)}</span>}
          {product.listedAt && <span>{formatRelativeTime(product.listedAt)}</span>}
        </div>
      </CardFooter>
    </Card>
  );
};

export const ProductGrid = ({
  products,
  onProductClick,
  variant = 'default',
}: {
  products: Product[];
  onProductClick?: (product: Product) => void;
  variant?: ProductCardProps['variant'];
}) => {
  const owner = useOwner();
  const canSave = owner.authenticated === true;

  if (products.length === 0) {
    return (
      <div className="col-span-full py-16 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-luxury-100 mb-4">
          <Image className="w-8 h-8 text-luxury-400" />
        </div>
        <h3 className="font-serif text-xl text-luxury-700 mb-2">No listings found</h3>
        <p className="text-luxury-500">Try adjusting your filters or search terms</p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'grid gap-6',
        variant === 'compact' ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
      )}
      role="list"
      aria-label="Garment listings"
    >
      {products.map(product => (
        <ProductCard
          key={product.id}
          product={product}
          isSaved={owner.savedIds.has(product.id)}
          onSave={canSave ? owner.save : undefined}
          onUnsave={canSave ? owner.unsave : undefined}
          onClick={onProductClick}
          variant={variant}
        />
      ))}
    </div>
  );
};
