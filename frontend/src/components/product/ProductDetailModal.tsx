import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { signInUrl } from '../layout/SignedOutNotice';
import { ExternalLink, Heart, Package, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { ConfirmationBadges, MislabeledBadge } from './ProductCard';
import { ProductImage } from './ProductImage';
import { api } from '../../utils/api';
import { cn, displayPrice, formatDate, formatPrice, getMaterialLabels, sourcePrice } from '../../utils/format';
import { useOwner } from '../../hooks/useOwner';
import type { Product } from '../../types';

interface Props {
  product: Product;
  onClose: () => void;
}

export const ProductDetailModal = ({ product, onClose }: Props) => {
  const owner = useOwner();
  const [history, setHistory] = useState<Array<{ price_cents: number; currency: string; recorded_at: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const isSaved = owner.savedIds.has(product.id);
  const materialLabels = getMaterialLabels(product);
  const source = sourcePrice(product);
  const platformName = product.platform?.displayName || product.platformId;

  // Text transcribed from the listing photos. The joined transcription
  // repeats the dedicated fields, so only its extra pieces are listed apart.
  const labelFacts = product.labelFacts;
  const date = product.armaniDate;
  const labelFieldValues = [labelFacts?.composition_text, labelFacts?.size_text, labelFacts?.brand_text, labelFacts?.line_text, labelFacts?.origin_text, labelFacts?.model_text].filter(Boolean) as string[];
  const labelTextLines = (labelFacts?.text || '')
    .split(' | ')
    .map(line => line.trim())
    .filter(line => line && !labelFieldValues.includes(line));

  // Photo gallery: each displayed photo with its own fallback chain
  // (our /img copy first, then that photo's platform original).
  const galleryUrls = product.imageUrls?.length ? product.imageUrls : (product.sourceImageUrls ?? []);
  const activePhoto = galleryUrls.length > 0 ? Math.min(photoIndex, galleryUrls.length - 1) : 0;
  const photoProduct = (index: number): Product => ({
    ...product,
    thumbnailUrl: galleryUrls[index] ?? null,
    imageUrls: galleryUrls[index] ? [galleryUrls[index]] : [],
    sourceImageUrls: product.sourceImageUrls?.[index] ? [product.sourceImageUrls[index]] : [],
  });

  useEffect(() => {
    let cancelled = false;
    api.getPriceHistory(product.id).then(res => {
      if (!cancelled && Array.isArray(res.data)) setHistory(res.data);
    });
    return () => { cancelled = true; };
  }, [product.id]);

  useEffect(() => {
    setPhotoIndex(0);
  }, [product.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggleSave = async () => {
    setBusy(true);
    try {
      if (isSaved) await owner.unsave(product.id);
      else await owner.save(product.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.title}
    >
      <div
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white animate-slide-up"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex flex-col md:flex-row">
          <div className="relative md:w-1/2">
            <div className="aspect-[3/4] bg-luxury-100">
              <ProductImage
                product={photoProduct(activePhoto)}
                eager
                className="h-full w-full object-cover"
                fallback={(
                  <div className="flex h-full items-center justify-center">
                    <Package className="h-12 w-12 text-luxury-300" />
                  </div>
                )}
              />
            </div>
            {galleryUrls.length > 1 && (
              <div className="flex gap-2 overflow-x-auto bg-white p-3" aria-label="Listing photos">
                {galleryUrls.map((url, i) => (
                  <button
                    key={`${url}-${i}`}
                    type="button"
                    onClick={() => setPhotoIndex(i)}
                    aria-label={`Photo ${i + 1}`}
                    aria-pressed={i === activePhoto}
                    className={cn(
                      'h-16 w-12 flex-shrink-0 overflow-hidden rounded-md',
                      i === activePhoto ? 'ring-2 ring-luxury-800' : 'opacity-60 hover:opacity-100',
                    )}
                  >
                    <ProductImage
                      product={photoProduct(i)}
                      alt=""
                      className="h-full w-full object-cover"
                      fallback={(
                        <div className="flex h-full w-full items-center justify-center bg-luxury-100">
                          <Package className="h-4 w-4 text-luxury-300" />
                        </div>
                      )}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-y-auto p-6 md:w-1/2 md:p-8">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant="luxury">{platformName}</Badge>
                  <MislabeledBadge product={product} size="md" />
                </div>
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

            <div className="mb-6">
              <div className="flex items-baseline gap-4">
                <span className="font-serif text-3xl font-semibold text-luxury-950">{displayPrice(product)}</span>
                {product.formattedOriginalPrice && product.discountLabel && (
                  <>
                    <span className="text-xl text-luxury-400 line-through">{product.formattedOriginalPrice}</span>
                    <Badge variant="danger">{product.discountLabel}</Badge>
                  </>
                )}
              </div>
              {source && <p className="mt-1 text-sm text-luxury-500">Listed at {source} on {platformName}</p>}
            </div>

            {product.comparableCents && (
              <p className="mb-5 text-sm text-luxury-700">
                Median asking price: CHF {(product.comparableCents / 100).toFixed(2)} across {product.comparableCount} other active listings
                of this brand, line, garment, condition and gender. This is an asking-price comparison, not a sale valuation.
              </p>
            )}
            {product.garment === 'suit' && (
              <p className="mb-3 text-sm text-luxury-700">
                {product.suitSet === 'complete' ? 'Matching trousers stated in listing.' : product.suitSet === 'jacket' ? 'Jacket only.' : product.suitSet === 'trousers' ? 'Trousers only.' : 'Matching trousers unconfirmed.'}
                {product.closure && (
                  <> {product.closure === 'double' ? 'Double-breasted' : 'Single-breasted'}
                    {product.styleSource === 'photo' ? ' (photo estimate).' : product.styleSource === 'text' ? ' (listing text).' : '.'}</>
                )}
                {product.sizeEu === '52' && (!product.sizeLength || product.sizeLength === 'R') && (product.lengthCm ?? 0) >= 79
                  ? ' Measured alternative; Long not confirmed.' : ''}
              </p>
            )}
            {date && (
              <section className="mb-6 space-y-2 rounded-lg bg-luxury-50 p-4 text-sm text-luxury-700">
                <h3 className="font-medium text-luxury-950">Armani dating · {date.from ? (date.to ? `${date.from}–${date.to}` : `${date.from} or later`) : 'Unknown'}</h3>
                <p>Confidence: {date.confidence}. {date.reissue ? 'Possible re-edition.' : 'Original production unconfirmed.'}</p>
                {date.claimed && <p>Seller’s date: {date.claimed}</p>}
                {date.bounds.length > 0 && <p>Dating clues{date.photos.length ? ` · photo ${date.photos.join(', ')}` : ''}: {date.bounds.join(' · ')}</p>}
                {date.cues.length > 0 && <p>Compatible features (including seller claims): {date.cues.join(' · ')}</p>}
                {date.conflicts.map(reason => <p key={reason} className="text-amber-900">{reason}</p>)}
                {date.candidate && <p>1980–85 candidate. Check the manufacturer and size tags before relying on this match.</p>}
              </section>
            )}
            {product.reviewReason && <p className="mb-3 text-sm text-amber-900">Review: {product.reviewReason}</p>}
            {product.visualLeads?.map(({ photo, lead }) => (
              <p key={photo} className="mb-2 text-xs text-luxury-600">Photo {photo} · visual suggestion: {lead}</p>
            ))}
            {product.isActive === false && <p className="mb-3 text-sm text-amber-900">
              {product.isSold ? 'No longer available.' : 'This listing has gone stale. Availability unconfirmed.'}
            </p>}
            {product.seller && <p className="mb-3 text-xs text-luxury-600">
              {product.seller.source === 'inventory' ? 'Dealer inventory' : product.seller.source === 'detail' || product.seller.source === 'unverified' ? 'Listing details' : product.seller.source === 'legacy' ? 'Earlier listing' : 'Search card'} · {product.listingChecked && product.enrichedAt
                ? 'Checked ' + new Date(product.enrichedAt).toLocaleDateString() : 'Stock unverified'} · Seller: {product.seller.brand || 'No brand stated'} · {product.seller.raw_size ||
                (product.seller.size_eu ? `EU ${product.seller.size_eu}${product.seller.size_length ?? ''}` : 'No size stated')}
            </p>}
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

            {(labelFacts?.composition_text || labelFacts?.size_text || labelFacts?.brand_text || labelFacts?.line_text || labelFacts?.origin_text || labelFacts?.model_text || labelTextLines.length > 0 || (product.labelCorrections?.length ?? 0) > 0) && (
              <div className="mb-6 border-t border-luxury-200 pt-6">
                <h3 className="mb-1 text-sm font-medium text-luxury-700">Text read from photos</h3>
                <p className="mb-3 text-xs text-luxury-500">Transcribed from the listing photos — sewn-in labels first, then any other legible text.</p>
                <div className="space-y-2 text-sm text-luxury-700">
                  {labelFacts?.photos?.map(n => <button type="button" className="mr-3 underline" key={n} onClick={() => setPhotoIndex(n - 1)}>Photo {n}</button>)}
                  {labelFacts?.brand_text && <p><span className="font-medium text-luxury-900">Brand label:</span> {labelFacts.brand_text}</p>}
                  {labelFacts?.line_text && <p><span className="font-medium text-luxury-900">Line label:</span> {labelFacts.line_text}</p>}
                  {labelFacts?.origin_text && <p><span className="font-medium text-luxury-900">Origin label:</span> {labelFacts.origin_text}</p>}
                  {labelFacts?.model_text && <p><span className="font-medium text-luxury-900">Fit/model label:</span> {labelFacts.model_text}</p>}
                  {labelFacts?.composition_text && <p><span className="font-medium text-luxury-900">Composition label:</span> {labelFacts.composition_text}</p>}
                  {labelFacts?.size_text && <p><span className="font-medium text-luxury-900">Size label:</span> {labelFacts.size_text}</p>}
                  {(product.labelCorrections ?? []).map((correction, i) => (
                    <p key={i}>
                      <span className="font-medium text-luxury-900">Photo correction · {CORRECTION_FIELD_LABELS[correction.field] ?? correction.field}:</span>{' '}
                      {formatCorrectionValue(correction.from)} → {formatCorrectionValue(correction.to)}
                      {correction.photos?.map(n => <button type="button" key={n} onClick={() => setPhotoIndex(n - 1)} className="ml-2 underline">Photo {n}</button>)}
                    </p>
                  ))}
                  {labelFacts?.readings?.length ? labelFacts.readings.map(({ photo, text, reviewed }, i) => (
                    <p key={i} className="break-words">Photo {photo}{reviewed ? ' · reviewed' : ''}: {text}</p>
                  )) : labelTextLines.map((line, i) => (
                    <p key={i} className="break-words">{line}</p>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-4 grid grid-cols-2 gap-4 border-t border-luxury-200 pt-6">
              <Spec label="Size" value={product.sizeEu ? `EU ${product.sizeEu}${product.sizeLength ?? ''}` : 'Unknown'} />
              <Spec label="Length" value={product.lengthCm ? `${product.lengthCm} cm` : 'Unknown'} />
              {product.chestCm ? <Spec label="Chest" value={`${product.chestCm} cm`} /> : null}
              {product.workingCuffs !== null && product.workingCuffs !== undefined ? <Spec label="Cuffs" value={product.workingCuffs ? 'Working (surgeon’s)' : 'Faux'} /> : null}
              {product.colorPrimary ? <Spec label="Colour" value={product.colorPrimary} /> : null}
              {product.condition ? <Spec label="Condition" value={product.condition} /> : null}
            </div>
            <div className="mb-6 flex flex-wrap gap-2">
              <ConfirmationBadges product={product} size="md" />
              {product.garment !== 'suit' && product.isCoat === false && <Badge variant="danger">may not be a coat</Badge>}
            </div>

            {history.length > 1 && (
              <div className="mb-6 border-t border-luxury-200 pt-6">
                <h3 className="mb-3 text-sm font-medium text-luxury-700">Price history</h3>
                <ul className="space-y-1 text-sm text-luxury-600">
                  {history.slice(0, 8).map(h => (
                    <li key={h.recorded_at} className="flex justify-between">
                      <span>{formatDate(h.recorded_at)}</span>
                      <span className="font-medium text-luxury-800">{formatPrice(h.price_cents, h.currency)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap gap-3 border-t border-luxury-200 pt-6">
              <Button size="lg" asChild className="flex-1 sm:flex-none">
                <a href={product.url} target="_blank" rel="noopener noreferrer" className="gap-2">
                  <ExternalLink className="h-5 w-5" />
                  View on {platformName}
                </a>
              </Button>
              {owner.authenticated ? (
                <Button
                  variant="outline"
                  size="lg"
                  className="flex-1 gap-2 sm:flex-none"
                  onClick={toggleSave}
                  loading={busy}
                  aria-pressed={isSaved}
                >
                  <Heart className="h-5 w-5" fill={isSaved ? 'currentColor' : 'none'} />
                  {isSaved ? 'Saved' : 'Save'}
                </Button>
              ) : (
                <a href={signInUrl()} className="self-center text-sm text-luxury-500 underline-offset-2 hover:underline">
                  Sign in to save items
                </a>
              )}
            </div>

            {product.sellerLocation && (
              <p className="mt-6 border-t border-luxury-200 pt-6 text-sm text-luxury-500">
                Seller location: {product.sellerLocation}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const CORRECTION_FIELD_LABELS: Record<string, string> = {
  materials: 'composition',
  size_eu: 'size',
  size_length: 'tailoring length',
  brand: 'brand',
  gender: 'gender',
  vicuna_hidden: 'vicuña',
  milano_vice: 'boutique label',
  rl_line: 'line',
  rl_origin: 'origin',
  rl_fit: 'fit',
};

function formatCorrectionValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== 0 && v !== null && v !== undefined)
      .map(([k, v]) => (typeof v === 'number' && v < 0 ? k : `${k} ${v}%`));
    return parts.length > 0 ? parts.join(', ') : '—';
  }
  return String(value);
}

const Spec = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl bg-luxury-50 p-3">
    <p className="text-xs uppercase tracking-wide text-luxury-500">{label}</p>
    <p className="font-semibold text-luxury-900">{value}</p>
  </div>
);

export default ProductDetailModal;
