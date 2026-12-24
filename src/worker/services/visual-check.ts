import type { Env } from '../types';
import { detectColor } from '../utils/parse';
import { runAi } from '../utils/ai';
import { parseStoredPhotos, storedPhotoDataUris, storePhotos } from './photos';

/** Multimodal model on Workers AI. Images must be sent as base64 data URIs. */
export const VISION_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

export type LengthClass = 'hip' | 'thigh' | 'knee' | 'below_knee' | 'ankle';

export interface VisualFacts {
  is_coat: boolean | null;
  garment_type: string | null;
  length_class: LengthClass | null;
  presentation: 'worn' | 'mannequin' | 'hanger' | 'flat' | 'other' | null;
  color: string | null;
  cut_gender: 'men' | 'women' | 'unisex' | null;
  confidence: number;
}

const LENGTH_CLASSES: LengthClass[] = ['hip', 'thigh', 'knee', 'below_knee', 'ankle'];

const PROMPT = `You check photos of ONE second-hand listing for a buyer who wants a men's long overcoat.
Reply with JSON only:
{"is_coat": true|false|null, "garment_type": string, "length_class": "hip"|"thigh"|"knee"|"below_knee"|"ankle"|null, "presentation": "worn"|"mannequin"|"hanger"|"flat"|"other", "color": string|null, "cut_gender": "men"|"women"|"unisex"|null, "confidence": number}- is_coat: true for coats and overcoats (incl. trench, parka, topcoat). false for jackets, blazers, knitwear, accessories, shoes.
- length_class: where the hem falls on an adult of average height. If worn or on a mannequin, read it directly. If flat or on a hanger, judge from proportions: body length about equal to the shoulder width or less = hip; about 1.3x = thigh; about 1.6x = knee; 1.9x or more = below_knee. null if you cannot tell.
- color: the main colour in plain English.
- cut_gender: from the cut (button side, waist shaping, shoulders), null if unclear.
- confidence: 0 to 1, how sure you are about length_class.`;

/** Asks the image CDN for a smaller rendition where the URL format allows it. */
export function smallImageUrl(url: string): string {
  if (url.includes('images.vestiairecollective.com/images/resized/')) {
    return url.replace(/\/resized\/[^/]*\/produit\//, '/resized/w=512,q=75,f=auto,/produit/');
  }
  if (url.includes('media-assets.grailed.com')) {
    const u = new URL(url);
    u.search = '?w=512';
    return u.toString();
  }
  if (/images\d*\.vinted\.net/.test(url)) {
    return url.replace(/\/\d+x\d+\//, '/f800/');
  }
  return url;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function fetchImageDataUri(url: string): Promise<string | null> {
  try {
    const response = await fetch(smallImageUrl(url), {
      headers: { Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8' },
      cf: { cacheTtl: 86400 },
    } as RequestInit);
    if (!response.ok) return null;
    const type = (response.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!type.startsWith('image/')) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    // Keep requests small; skip anything unexpectedly large.
    if (bytes.length === 0 || bytes.length > 1_500_000) return null;
    return `data:${type};base64,${toBase64(bytes)}`;
  } catch {
    return null;
  }
}

function parseFacts(raw: unknown): VisualFacts | null {
  let value: any = raw;
  if (typeof value === 'string') {
    const json = value.match(/\{[\s\S]*\}/)?.[0];
    if (!json) return null;
    try {
      value = JSON.parse(json);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const confidence = Number(value.confidence);
  return {
    is_coat: typeof value.is_coat === 'boolean' ? value.is_coat : null,
    garment_type: typeof value.garment_type === 'string' ? value.garment_type : null,
    length_class: LENGTH_CLASSES.includes(value.length_class) ? value.length_class : null,
    presentation: ['worn', 'mannequin', 'hanger', 'flat', 'other'].includes(value.presentation) ? value.presentation : null,
    color: typeof value.color === 'string' && value.color.trim() ? value.color.trim().slice(0, 40) : null,
    cut_gender: ['men', 'women', 'unisex'].includes(value.cut_gender) ? value.cut_gender : null,
    confidence: Number.isFinite(confidence) ? Math.min(Math.max(confidence, 0), 1) : 0,
  };
}

/**
 * Looks at up to two listing photos. Returns null when no photo could be
 * fetched or the model's answer is unusable; callers then keep text facts.
 */
export async function visualCheck(env: Pick<Env, 'AI'>, imageUrls: string[], title: string, productId?: string, preloaded: string[] = []): Promise<VisualFacts | null> {
  // Stored copies (R2) first; the platform CDN only when nothing is stored.
  const images = preloaded.length > 0
    ? preloaded.slice(0, 2)
    : (await Promise.all(imageUrls.slice(0, 2).map(fetchImageDataUri))).filter((uri): uri is string => Boolean(uri));
  if (images.length === 0) return null;
  try {
    const result = await runAi(env, VISION_MODEL, {
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: `${PROMPT}\n\nListing title: ${title}` },
          ...images.map(url => ({ type: 'image_url', image_url: { url } })),
        ],
      }],
      max_tokens: 250,
      temperature: 0,
    }, { kind: 'visual', productId });
    return parseFacts(result?.response);
  } catch (error) {
    console.warn('Visual check failed:', error);
    return null;
  }
}

/**
 * Photo check for a listing already in the database, from its stored photos
 * (no page read). Used to backfill listings enriched before photo checks
 * existed. Applies the same gates and rules as the enrichment step.
 */
export async function applyVisualCheck(env: Pick<Env, 'AI' | 'DB' | 'PHOTOS' | 'IMAGES' | 'METRICS'>, productId: string): Promise<boolean> {
  const row = await env.DB.prepare(`
    SELECT id, title, image_urls, thumbnail_url, color_primary, stored_photos, gallery_version FROM products
    WHERE id = ? AND is_active = 1 AND is_sold = 0 AND (is_coat IS NULL OR is_coat = 1)
      AND (gender IS NULL OR gender <> 'women') AND (cut IS NULL OR cut <> 'short')
      AND length_cm IS NULL AND is_black = 0
  `).bind(productId).first<{ id: string; title: string; image_urls: string | null; thumbnail_url: string | null; color_primary: string | null; stored_photos: string | null; gallery_version: number }>();
  if (!row) return false;

  let photos: string[] = [];
  try {
    photos = JSON.parse(row.image_urls || '[]');
  } catch {
    photos = [];
  }
  if (photos.length === 0 && row.thumbnail_url) photos = [row.thumbnail_url];

  const now = new Date().toISOString();
  let stored = parseStoredPhotos(row.stored_photos);
  if (stored.length === 0 && photos.length > 0) stored = await storePhotos(env, row.id, photos, row.gallery_version);
  const preloaded = stored.length > 0 ? await storedPhotoDataUris(env, stored).catch(() => []) : [];
  const facts = photos.length > 0 || preloaded.length > 0 ? await visualCheck(env, photos, row.title, row.id, preloaded) : null;
  const updates: Record<string, unknown> = { visual_checked_at: now, visual_facts: facts ? JSON.stringify(facts) : null };
  if (cutFromVisual(facts) === 'short') updates.cut = 'short';
  if (isBookPhoto(facts)) {
    updates.is_coat = 0;
    updates.cut = 'short';
  }
  if (!row.color_primary && facts?.color) {
    const colour = detectColor(facts.color);
    updates.color_primary = colour.primary ?? facts.color;
    updates.color_hex = colour.hex;
    updates.is_black = colour.isBlack ? 1 : 0;
    updates.color_score = colour.isBlack ? 0 : 1;
  }
  const keys = Object.keys(updates);
  const result = await env.DB.prepare(`UPDATE products SET ${keys.map(key => `${key} = ?`).join(', ')}
    WHERE id = ? AND gallery_version = ? AND length_cm IS NULL`)
    .bind(...Object.values(updates), productId, row.gallery_version).run();
  return Boolean(result.meta.changes) && updates.cut === 'short';
}

/**
 * Photo verdict → coat cut. Evaluated on 35 listings with measured lengths
 * (01.12.2026): every "hip"/"thigh" or "not a coat" verdict was a real short
 * garment (< 77 cm), but the model calls almost everything else "below_knee",
 * 82 cm jackets included. So photos may only ever mark a listing short,
 * never long.
 */
const BOOK_GARMENT = /book|buch|magazine|zeitschrift|poster|dvd|blu-?ray|vinyl|schallplatte|comic|kalender|calendar/i;

/**
 * The photos show a book/media object, not a garment at all — typically a
 * book *about* coats ("Männer in Kamelhaar-Mänteln": the cover shows a man
 * in a camel-hair coat, so the model may even judge the length). The length
 * confidence is meaningless here (the model returns 0 when there is no
 * garment length to judge), so this verdict does not depend on it.
 */
export function isBookPhoto(facts: VisualFacts | null): boolean {
  return Boolean(facts?.garment_type && BOOK_GARMENT.test(facts.garment_type));
}

export function cutFromVisual(facts: VisualFacts | null, minConfidence = 0.7): 'short' | null {
  if (!facts || facts.confidence < minConfidence) return null;
  if (facts.length_class === 'hip' || facts.length_class === 'thigh') return 'short';
  if (facts.is_coat === false) return 'short';
  return null;
}
