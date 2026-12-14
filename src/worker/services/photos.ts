import type { Env } from '../types';

/**
 * Listing photos are copied into R2 once a listing is a real candidate, then
 * served resized through the Images binding at /img/<productId>/<n>?w=<px>.
 * Thumbnails stop breaking when a listing expires or a CDN blocks hotlinking,
 * and the photo check reads our copies instead of the platforms' CDNs.
 */

export const MAX_STORED_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5_000_000;

export const photoKey = (productId: string, index: number) => `photos/${productId}/${index}`;
export const photoPath = (productId: string, index: number, width: number) =>
  // v= busts browser caches that kept broken responses for a week; bump it
  // if broken photos ever get cached again (v3: /img returned 500s).
  `/img/${encodeURIComponent(productId)}/${index}?w=${width}&v=3`;

/** Ask the source CDN for a large rendition where its URL format allows it. */
export function largeImageUrl(url: string): string {
  if (url.includes('images.vestiairecollective.com/images/resized/')) {
    return url.replace(/\/resized\/[^/]*\/produit\//, '/resized/w=1024,q=80,f=auto,/produit/');
  }
  if (url.includes('media-assets.grailed.com')) {
    const u = new URL(url);
    u.search = '?w=1024';
    return u.toString();
  }
  if (/images\d*\.vinted\.net/.test(url)) return url.replace(/\/\d+x\d+\//, '/f800/');
  return url;
}

export function parseStoredPhotos(value: unknown): string[] {
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Copies up to MAX_STORED_PHOTOS of a listing's photos into R2. Returns the stored keys. */
export async function storePhotos(env: Pick<Env, 'PHOTOS' | 'DB'>, productId: string, sourceUrls: string[]): Promise<string[]> {
  const keys: string[] = [];
  for (const [index, source] of sourceUrls.slice(0, MAX_STORED_PHOTOS).entries()) {
    try {
      const response = await fetch(largeImageUrl(source), {
        headers: { Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8' },
      });
      const type = (response.headers.get('content-type') || '').split(';')[0];
      if (!response.ok || !type.startsWith('image/')) continue;
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_PHOTO_BYTES) continue;
      const key = photoKey(productId, index);
      await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: type }, customMetadata: { source } });
      keys.push(key);
    } catch (error) {
      console.warn(`Photo ${index} of ${productId} not stored:`, error);
    }
  }
  if (keys.length > 0) {
    await env.DB.prepare('UPDATE products SET stored_photos = ?, photos_stored_at = ? WHERE id = ?')
      .bind(JSON.stringify(keys), new Date().toISOString(), productId)
      .run();
  }
  return keys;
}

/** Backfill job: store photos for one listing from its known image URLs. */
export async function storePhotosForProduct(env: Pick<Env, 'PHOTOS' | 'DB'>, productId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT image_urls, thumbnail_url, stored_photos FROM products WHERE id = ?')
    .bind(productId)
    .first<{ image_urls: string | null; thumbnail_url: string | null; stored_photos: string | null }>();
  if (!row || parseStoredPhotos(row.stored_photos).length > 0) return 0;
  let sources = parseStoredPhotos(row.image_urls);
  if (sources.length === 0 && row.thumbnail_url) sources = [row.thumbnail_url];
  return (await storePhotos(env, productId, sources)).length;
}

/**
 * Small JPEG renditions (max 512 px) of the stored photos, as data URIs for
 * the vision model. Empty when nothing is stored.
 */
export async function storedPhotoDataUris(env: Pick<Env, 'PHOTOS' | 'IMAGES'>, keys: string[], limit = 2): Promise<string[]> {
  const uris: string[] = [];
  for (const key of keys.slice(0, limit)) {
    const object = await env.PHOTOS.get(key);
    if (!object) continue;
    const original = new Uint8Array(await object.arrayBuffer());
    const toDataUri = (bytes: Uint8Array, type: string) => {
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:${type};base64,${btoa(binary)}`;
    };
    try {
      const result = await env.IMAGES.input(new Blob([original], { type: object.httpMetadata?.contentType ?? 'image/jpeg' }) as any)
        .transform({ width: 512, height: 512, fit: 'scale-down' })
        .output({ format: 'image/jpeg', quality: 80 });
      uris.push(toDataUri(new Uint8Array(await result.response().arrayBuffer()), 'image/jpeg'));
    } catch {
      // Resizing failed (e.g. Images transform unavailable): the vision model
      // can read the stored original instead of getting no photo at all.
      uris.push(toDataUri(original, object.httpMetadata?.contentType ?? 'image/jpeg'));
    }
  }
  return uris;
}

/** GET /img/:productId/:index?w= — a stored photo, resized to WebP and cached for a week. */
export async function servePhoto(request: Request, env: Pick<Env, 'PHOTOS' | 'IMAGES'>, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/img\/([^/]+)\/(\d)$/);
  if (!match) return new Response('Not found', { status: 404 });
  const productId = decodeURIComponent(match[1]);
  const index = Number(match[2]);
  const width = Math.min(Math.max(Number(url.searchParams.get('w')) || 480, 64), 1600);

  const cache = (caches as any).default as Cache;
  const cacheKey = new Request(`${url.origin}${photoPath(productId, index, width)}`);
  const cached = await cache.match(cacheKey);
  // A cached response has immutable headers; copy it so middleware (secureHeaders)
  // can add its own. Returning it as-is made every repeat view of a photo a 500.
  if (cached) return new Response(cached.body, cached);

  const object = await env.PHOTOS.get(photoKey(productId, index));
  if (!object) return new Response('Not found', { status: 404 });

  const headers = {
    'Cache-Control': 'public, max-age=604800, immutable',
    'Content-Type': object.httpMetadata?.contentType ?? 'image/jpeg',
  };
  try {
    const bytes = await object.arrayBuffer();
    const result = await env.IMAGES.input(new Blob([bytes], { type: headers['Content-Type'] }) as any)
      .transform({ width, fit: 'scale-down' })
      .output({ format: 'image/webp', quality: 82 });
    const transformed = result.response({ headers }) as unknown as Response;
    // Copy so downstream middleware (secureHeaders) can set headers: responses
    // from the Images binding can carry immutable headers, and returning one
    // as-is made /img answer 500 for every stored photo.
    const response = new Response(transformed.body, transformed);
    ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => undefined));
    return response;
  } catch (error) {
    // Resizing is an optimisation, never a reason to break the photo: serve
    // the stored original when the transform (or cache) fails.
    console.warn(`Photo resize failed for ${productId}/${index}; serving original:`, error);
    const bytes = await object.arrayBuffer().catch(() => null);
    if (!bytes) return new Response('Not found', { status: 404 });
    return new Response(bytes, { headers });
  }
}
