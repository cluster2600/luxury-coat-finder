import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from '../../types';

/**
 * The one way listing photos are shown. Tries each candidate URL in order —
 * our /img thumbnail, our /img copies, then the platform originals — and
 * only shows `fallback` once every candidate has failed to load, so a
 * broken photo never leaves a broken-image icon on the page.
 */
export const ProductImage = ({
  product,
  alt,
  className,
  fallback = null,
  eager = false,
}: {
  product: Product;
  alt?: string;
  className?: string;
  fallback?: ReactNode;
  eager?: boolean;
}) => {
  const candidates = useMemo(
    () => [
      ...new Set(
        [product.thumbnailUrl, ...(product.imageUrls ?? []), ...(product.sourceImageUrls ?? [])].filter(
          (url): url is string => Boolean(url),
        ),
      ),
    ],
    [product.thumbnailUrl, product.imageUrls, product.sourceImageUrls],
  );
  const [index, setIndex] = useState(0);

  // A different listing (or refreshed URLs) starts again from the first candidate.
  useEffect(() => {
    setIndex(0);
  }, [product.id, candidates[0]]); // eslint-disable-line react-hooks/exhaustive-deps

  if (index >= candidates.length) return <>{fallback}</>;

  return (
    <img
      src={candidates[index]}
      alt={alt ?? product.title}
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      onError={() => setIndex(current => current + 1)}
    />
  );
};

export default ProductImage;
