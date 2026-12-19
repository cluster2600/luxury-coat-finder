import { useEffect, useState } from 'react';
import { ExternalLink, Heart, Loader2, Trash2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmationBadges } from '../components/product/ProductCard';
import { ProductDetailModal } from '../components/product/ProductDetailModal';
import { ProductImage } from '../components/product/ProductImage';
import { SignedOutNotice } from '../components/layout/SignedOutNotice';
import { useOwner } from '../hooks/useOwner';
import { displayPrice, formatRelativeTime, getMaterialLabels, sourcePrice } from '../utils/format';
import type { Product } from '../types';

export const Saved = () => {
  const owner = useOwner();
  const [selected, setSelected] = useState<Product | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  // Refresh when the page opens so sold/updated listings are current.
  useEffect(() => {
    if (owner.authenticated) owner.refreshSaved();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner.authenticated]);

  const remove = async (id: string) => {
    setRemoving(id);
    await owner.unsave(id);
    setRemoving(null);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <h1 className="mb-2 font-serif text-3xl font-bold text-luxury-900">Saved items</h1>
      <p className="mb-8 text-luxury-500">Watch coats and suits for price drops and changes in availability.</p>

      {owner.authenticated === false && <SignedOutNotice what="Saved items" />}

      {owner.authenticated === null && (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-luxury-400" /></div>
      )}

      {owner.authenticated && (
        <>
          {owner.savedError && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{owner.savedError}</div>
          )}
          {owner.savedLoading && owner.saved.length === 0 ? (
            <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-luxury-400" /></div>
          ) : owner.saved.length === 0 ? (
            <div className="py-16 text-center">
              <Heart className="mx-auto mb-4 h-10 w-10 text-luxury-300" />
              <p className="text-luxury-500">Nothing saved yet. Use the heart on a search result to watch it.</p>
            </div>
          ) : (
            <ul className="divide-y divide-luxury-200 rounded-2xl border border-luxury-200 bg-white" role="list">
              {owner.saved.map(product => {
                const source = sourcePrice(product);
                return (
                  <li key={product.id} className="flex gap-4 p-4">
                    <button type="button" onClick={() => setSelected(product)} className="h-24 w-20 flex-shrink-0 overflow-hidden rounded-lg bg-luxury-100">
                      <ProductImage product={product} alt="" className="h-full w-full object-cover" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => setSelected(product)} className="block text-left">
                        <h2 className="truncate font-medium text-luxury-900 hover:text-luxury-700">{product.title}</h2>
                      </button>
                      <p className="text-sm text-luxury-500">
                        {product.platform?.displayName || product.platformId}
                        {product.savedAt && ` · saved ${formatRelativeTime(product.savedAt)}`}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {!product.isSold && product.isActive === false && <Badge variant="warning" size="sm">Availability unconfirmed</Badge>}
                        {product.isSold && <Badge variant="danger" size="sm">sold</Badge>}
                        {getMaterialLabels(product).slice(0, 2).map(label => (
                          <Badge key={label} variant="material" size="sm">{label}</Badge>
                        ))}
                        {product.sizeEu && <Badge size="sm">EU {product.sizeEu}{product.sizeLength ?? ''}</Badge>}
                        {product.lengthCm && <Badge size="sm">{product.lengthCm} cm</Badge>}
                        <ConfirmationBadges product={product} />
                      </div>
                      {product.notes && <p className="mt-2 text-sm italic text-luxury-500">{product.notes}</p>}
                    </div>
                    <div className="flex flex-col items-end justify-between gap-2">
                      <div className="text-right">
                        <p className="font-serif text-lg font-semibold text-luxury-900">{displayPrice(product)}</p>
                        {source && <p className="text-xs text-luxury-400">{source}</p>}
                      </div>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <a href={product.url} target="_blank" rel="noopener noreferrer" aria-label="Open listing">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => remove(product.id)}
                          loading={removing === product.id}
                          aria-label="Remove from saved"
                          className="text-luxury-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {selected && <ProductDetailModal product={selected} onClose={() => setSelected(null)} />}
    </div>
  );
};

export default Saved;
