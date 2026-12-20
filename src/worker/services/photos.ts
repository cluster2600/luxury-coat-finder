import type { Env } from '../types';

/**
 * Listing photos are copied into R2 once a listing is a real candidate, then
 * served resized through the Images binding at /img/<productId>/<n>?w=<px>.
 * Thumbnails stop breaking when a listing expires or a CDN blocks hotlinking,
 * and the photo check reads our copies instead of the platforms' CDNs.
 */

export const MAX_STORED_PHOTOS = 3;
const MAX_PHOTO_BYTES = 5_000_000;

export const photoKey = (productId: string, index: number, version = 0) => `photos/${productId}/${version ? `v${version}/` : ''}${index}`;
export const photoPath = (productId: string, index: number, width: number, version = 0) =>
  // v= busts browser caches that kept broken responses for a week; bump it
  // if broken photos ever get cached again (v3: /img returned 500s;
  // v5-v6: photos served unresized — the Images binding needs a paid
  // subscription and Blob inputs fail; v7-v8 resize via cf.image / /cdn-cgi/image/).
  `/img/${encodeURIComponent(productId)}/${index}?w=${width}&v=8${version ? `&g=${version}` : ''}`;

/**
 * The source-photo index encoded at the end of a stored key
 * (`photos/<id>/<index>`). Storing is per-index, so a failed photo 0 leaves a
 * sparse list like `["photos/<id>/1"]` — URLs must use the real index, not
 * the position in the stored list.
 */
export function storedPhotoIndex(key: string): number | null {
  const match = /\/(\d+)$/.exec(key);
  return match ? Number(match[1]) : null;
}

/** The real image type from magic bytes, when it can be told apart. */
export function sniffImageType(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (
    bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) return 'image/webp';
  if (bytes.length >= 4 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  if (
    bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
    && bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x66
  ) return 'image/avif';
  return null;
}

// Vinted cards and galleries use different sizes, hosts and signatures
// for the same immutable photo. Only collapse known Vinted asset paths.
export function photoIdentity(url: string): string {
  const id = /^https:\/\/images\d*\.vinted\.net\/t\/([\w-]+)\//i.exec(url)?.[1];
  return id ? 'vinted:' + id : url;
}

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
  if (url.includes('i.ebayimg.com')) return url.replace(/\bs-l\d+\b/, 's-l1600');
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

/**
 * Fetches one listing photo, asking the CDN for a large rendition first and
 * falling back to the URL as scraped. Null when neither yields an image.
 */
export async function fetchPhotoBytes(
  source: string,
  maxBytes = MAX_PHOTO_BYTES,
  init?: RequestInit,
): Promise<{ bytes: ArrayBuffer; type: string } | null> {
  let large = source;
  try {
    large = largeImageUrl(source);
  } catch {
    large = source;
  }
  for (const url of [...new Set([large, source])]) {
    try {
      const response = await fetch(url, {
        headers: { Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8' },
        ...(init ?? {}),
      } as RequestInit);
      if (!response.ok) continue;
      const headerType = (response.headers.get('content-type') || '').split(';')[0];
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) continue;
      // CDNs sometimes label the bytes wrongly; the sniffed type is the truth
      // (a wrong stored type later makes the Images transform refuse the blob).
      const type = sniffImageType(new Uint8Array(bytes)) ?? headerType;
      if (!type.startsWith('image/')) continue;
      return { bytes, type };
    } catch {
      continue;
    }
  }
  return null;
}

/** Copies up to MAX_STORED_PHOTOS of a listing's photos into R2. Returns the stored keys. */
export async function storePhotos(env: Pick<Env, 'PHOTOS' | 'DB'>, productId: string, sourceUrls: string[], version: number): Promise<string[]> {
  const keys: string[] = [];
  // Cache the cover and tail first: care and size tickets are usually last.
  const order = [...new Set([0, ...sourceUrls.map((_, i) => i).reverse()])].slice(0, MAX_STORED_PHOTOS).sort((a,b) => a - b);
  for (const index of order) {
    const source = sourceUrls[index];
    if (!source) continue;
    try {
      const fetched = await fetchPhotoBytes(source);
      if (!fetched) continue;
      const key = photoKey(productId, index, version);
      await env.PHOTOS.put(key, fetched.bytes, { httpMetadata: { contentType: fetched.type }, customMetadata: { source } });
      keys.push(key);
    } catch (error) {
      console.warn(`Photo ${index} of ${productId} not stored:`, error);
    }
  }
  if (keys.length > 0) {
    await env.DB.prepare('UPDATE products SET stored_photos = ?, photos_stored_at = ? WHERE id = ? AND gallery_version = ?')
      .bind(JSON.stringify(keys), new Date().toISOString(), productId, version)
      .run();
  }
  return keys;
}

/** Backfill job: store photos for one listing from its known image URLs. */
export async function storePhotosForProduct(env: Pick<Env, 'PHOTOS' | 'DB'>, productId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT image_urls, thumbnail_url, stored_photos, gallery_version FROM products WHERE id = ?')
    .bind(productId)
    .first<{ image_urls: string | null; thumbnail_url: string | null; stored_photos: string | null; gallery_version: number }>();
  if (!row || parseStoredPhotos(row.stored_photos).length > 0) return 0;
  let sources = parseStoredPhotos(row.image_urls);
  if (sources.length === 0 && row.thumbnail_url) sources = [row.thumbnail_url];
  return (await storePhotos(env, productId, sources, row.gallery_version)).length;
}

function toDataUri(bytes: Uint8Array, type: string): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/**
 * One stored photo as a JPEG data URI capped at `width` px, for a vision
 * model. Resizing is best-effort: on failure the stored original is used.
 */
export async function storedPhotoDataUri(env: Pick<Env, 'PHOTOS' | 'IMAGES'>, key: string, width = 512): Promise<string | null> {
  const object = await env.PHOTOS.get(key).catch(() => null);
  if (!object) return null;
  const type = object.httpMetadata?.contentType ?? 'image/jpeg';
  let original: Uint8Array<ArrayBuffer>;
  try {
    original = new Uint8Array(await object.arrayBuffer());
  } catch {
    return null;
  }
  try {
    const stream = new Blob([original], { type }).stream() as ReadableStream<Uint8Array>;
    const result = await env.IMAGES.input(stream as any)
      .transform({ width, height: width, fit: 'scale-down' })
      .output({ format: 'image/jpeg', quality: 80 });
    return toDataUri(new Uint8Array(await result.response().arrayBuffer()), 'image/jpeg');
  } catch {
    // Resizing failed (e.g. Images transform unavailable): the vision model
    // can read the stored original instead of getting no photo at all.
    return toDataUri(original, type);
  }
}

/**
 * Small JPEG renditions (max 512 px) of the stored photos, as data URIs for
 * the vision model. Empty when nothing is stored.
 */
export async function storedPhotoDataUris(env: Pick<Env, 'PHOTOS' | 'IMAGES'>, keys: string[], limit = 2): Promise<string[]> {
  const uris: string[] = [];
  for (const key of keys.slice(0, limit)) {
    const uri = await storedPhotoDataUri(env, key);
    if (uri) uris.push(uri);
  }
  return uris;
}

/**
 * On-demand backfill for one photo: when R2 has no copy (the listing was
 * never queued for photo storage, or that index failed to store), fetch the
 * platform URL, keep our copy in R2, and hand back the bytes to serve. This
 * is what lets every /img URL resolve even before the photos queue catches
 * up — browsers never have to hotlink a platform CDN (Vestiaire 403s those).
 */
async function fetchAndStorePhoto(
  env: Pick<Env, 'PHOTOS' | 'DB'>,
  productId: string,
  index: number,
  requestedVersion: number,
): Promise<{ bytes: ArrayBuffer; type: string; source: string } | null> {
  if (!env.DB) return null;
  const row = await env.DB.prepare('SELECT image_urls, thumbnail_url, stored_photos, gallery_version FROM products WHERE id = ?')
    .bind(productId)
    .first<{ image_urls: string | null; thumbnail_url: string | null; stored_photos: string | null; gallery_version: number }>()
    .catch(() => null);
  if (!row) return null;
  const version = row.gallery_version ?? 0;
  if (version !== requestedVersion) return null;
  const sources = parseStoredPhotos(row.image_urls);
  const source = sources[index] || (index === 0 ? row.thumbnail_url : null);
  if (!source) return null;
  const fetched = await fetchPhotoBytes(source);
  if (!fetched) return null;
  const key = photoKey(productId, index, version);
  try {
    await env.PHOTOS.put(key, fetched.bytes, { httpMetadata: { contentType: fetched.type }, customMetadata: { source } });
  } catch {
    // Serving the fetched bytes still beats a broken image; storing is a bonus.
    return { ...fetched, source };
  }
  try {
    const keys = parseStoredPhotos(row.stored_photos);
    if (!keys.includes(key)) keys.push(key);
    const sorted = keys.sort((a, b) => (storedPhotoIndex(a) ?? 0) - (storedPhotoIndex(b) ?? 0));
    await env.DB.prepare('UPDATE products SET stored_photos = ?, photos_stored_at = ? WHERE id = ? AND gallery_version = ?')
      .bind(JSON.stringify(sorted), new Date().toISOString(), productId, version)
      .run();
  } catch {
    // The photo is stored and served; the DB list catches up next backfill.
  }
  return { ...fetched, source };
}

/** GET /img/:productId/:index?w= — a stored photo, resized to WebP and cached for a week. */
export async function servePhoto(
  request: Request,
  env: Pick<Env, 'PHOTOS' | 'DB'>,
  ctx?: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/img\/([^/]+)\/(\d+)$/);
  if (!match) return new Response('Not found', { status: 404 });
  let productId: string;
  try {
    productId = decodeURIComponent(match[1]);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const index = Number(match[2]);
  const version = Number(url.searchParams.get('g')) || 0;
  const width = Math.min(Math.max(Number(url.searchParams.get('w')) || 480, 64), 1600);

  // The cache is an optimisation only: any cache failure falls through to R2.
  let cache: Cache | undefined;
  let cacheKey: Request | undefined;
  try {
    cache = (caches as any)?.default as Cache | undefined;
    cacheKey = new Request(`${url.origin}${photoPath(productId, index, width, version)}`);
    const cached = cache ? await cache.match(cacheKey) : null;
    // A cached response has immutable headers; copy it so middleware (secureHeaders)
    // can add its own. Returning it as-is made every repeat view of a photo a 500.
    if (cached) return new Response(cached.body, cached);
  } catch {
    cache = undefined;
    cacheKey = undefined;
  }

  let bytes: ArrayBuffer | null = null;
  let type = 'image/jpeg';
  let source: string | undefined;
  const object = await env.PHOTOS.get(photoKey(productId, index, version)).catch(() => null);
  if (object) {
    type = object.httpMetadata?.contentType ?? 'image/jpeg';
    source = object.customMetadata?.source || undefined;
    try {
      bytes = await object.arrayBuffer();
    } catch {
      bytes = null;
    }
  }
  if (!bytes || bytes.byteLength === 0) {
    const healed = await fetchAndStorePhoto(env, productId, index, version).catch(() => null);
    if (!healed) return new Response('Not found', { status: 404 });
    bytes = healed.bytes;
    type = healed.type;
    source = healed.source;
  }

  // The stored content type can disagree with the actual bytes (older copies
  // took the CDN header at face value); the sniffed type is the truth.
  const sniffed = sniffImageType(new Uint8Array(bytes));
  const headers = {
    'Cache-Control': 'public, max-age=604800, immutable',
    'Content-Type': sniffed ?? type,
  };

  // Resize via the /cdn-cgi/image/ URL transform path: the IMAGES *binding*
  // requires a paid Images subscription (every transform threw here, so
  // photos were silently served at full size), and cf.image fetch options
  // to the source CDN were silently ignored on this hostname. The URL
  // transform works on workers.dev and counts against the free unique-
  // transform allowance; beyond it we fall back to the stored original.
  // Responses are copied because downstream middleware (secureHeaders)
  // cannot mutate origin-immutable headers.
  try {
    if (!source) throw new Error('no source URL to transform');
    let transformUrl = source;
    try {
      transformUrl = largeImageUrl(source);
    } catch {
      transformUrl = source;
    }
    const transformed = await fetch(
      `${url.origin}/cdn-cgi/image/width=${width},fit=scale-down,format=webp,quality=82/${transformUrl}`,
    );
    const transformedType = transformed.headers.get('content-type') || '';
    if (!transformed.ok || !transformedType.startsWith('image/')) {
      throw new Error(`cf.image fetch ${transformed.status} ${transformedType}`);
    }
    const response = new Response(transformed.body, {
      status: transformed.status,
      headers: { ...headers, 'Content-Type': transformedType },
    });
    if (cache && cacheKey) {
      const put = cache.put(cacheKey, response.clone()).catch(() => undefined);
      if (ctx && typeof ctx.waitUntil === 'function') {
        try {
          ctx.waitUntil(put);
        } catch {
          await put;
        }
      } else {
        await put;
      }
    }
    return response;
  } catch (error) {
    // Resizing is an optimisation, never a reason to break the photo: serve
    // the stored original when the transform (or cache) fails.
    console.warn(`Photo resize failed for ${productId}/${index}; serving original:`, error);
    return new Response(bytes, { headers });
  }
}
