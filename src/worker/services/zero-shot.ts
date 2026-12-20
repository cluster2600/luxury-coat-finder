import type { Env } from '../types';
import { runAi } from '../utils/ai';
import { parseStoredPhotos, storedPhotoDataUris } from './photos';
import { smallImageUrl } from './visual-check';

/**
 * Zero-shot garment checks with Workers AI multimodal embeddings: embed the
 * listing photo and short descriptions of each class into the same space, and
 * pick the class whose descriptions sit closest to the photo (CLIP-style).
 * Experimental: evaluated against listings with measured lengths before use.
 */
export const MULTIMODAL_MODEL = '@cf/google/embeddinggemma-2';

/** Several phrasings per class; a class scores its best-matching phrase. */
export const LENGTH_PROMPTS: Record<'short' | 'mid' | 'long', string[]> = {
  short: [
    'a photo of a short jacket that ends at the hips',
    'a photo of a hip-length coat',
    'a photo of a short pea coat',
    'a photo of a cropped jacket',
  ],
  mid: [
    'a photo of a knee-length overcoat',
    'a photo of a coat that ends just above the knee',
    'a photo of a classic mid-length topcoat',
  ],
  long: [
    'a photo of a long overcoat that ends below the knee',
    'a photo of an ankle-length coat',
    'a photo of a full-length maxi coat',
    'a photo of a long coat reaching the calves',
  ],
};

export const GARMENT_PROMPTS: Record<'coat' | 'blazer' | 'other', string[]> = {
  coat: ['a photo of an overcoat', 'a photo of a winter coat'],
  blazer: ['a photo of a suit jacket', 'a photo of a blazer'],
  other: ['a photo of a sweater', 'a photo of a scarf', 'a photo of a pair of shoes'],
};

type Vector = number[];

async function embedConversations(env: Pick<Env, 'AI'>, conversations: unknown[][], productId?: string): Promise<Vector[]> {
  const result = await runAi(env, MULTIMODAL_MODEL, { messages: conversations }, { kind: 'zero-shot', productId });
  const raw = (result?.data ?? result?.response ?? []) as unknown[];
  // Either plain float arrays or OpenAI-style { embedding: [...] } objects.
  const vectors = Array.isArray(raw)
    ? raw.map(item => (Array.isArray(item) ? item : (item as { embedding?: Vector })?.embedding)) as Vector[]
    : [];
  if (vectors.length !== conversations.length || !vectors.every(vector => Array.isArray(vector) && vector.length > 0)) {
    throw new Error(`Unexpected multimodal output: ${JSON.stringify(result).slice(0, 200)}`);
  }
  return vectors;
}

function cosine(a: Vector, b: Vector): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

/** Prompt embeddings are the same for every listing: compute them once per isolate. */
let promptCache: { length: Record<string, Vector[]>; garment: Record<string, Vector[]> } | null = null;

async function promptVectors(env: Pick<Env, 'AI'>) {
  if (promptCache) return promptCache;
  const entries = [
    ...Object.entries(LENGTH_PROMPTS).map(([label, prompts]) => ({ group: 'length' as const, label, prompts })),
    ...Object.entries(GARMENT_PROMPTS).map(([label, prompts]) => ({ group: 'garment' as const, label, prompts })),
  ];
  const flat = entries.flatMap(entry => entry.prompts);
  const vectors = await embedConversations(env, flat.map(text => [{ role: 'user', content: text }]));
  const cache = { length: {} as Record<string, Vector[]>, garment: {} as Record<string, Vector[]> };
  let offset = 0;
  for (const entry of entries) {
    cache[entry.group][entry.label] = vectors.slice(offset, offset + entry.prompts.length);
    offset += entry.prompts.length;
  }
  promptCache = cache;
  return cache;
}

function scoreClasses(image: Vector, classes: Record<string, Vector[]>): Record<string, number> {
  return Object.fromEntries(Object.entries(classes).map(([label, vectors]) => [
    label,
    Math.round(Math.max(...vectors.map(vector => cosine(image, vector))) * 1000) / 1000,
  ]));
}

export interface ZeroShotResult {
  lengthClass: 'short' | 'mid' | 'long';
  lengthScores: Record<string, number>;
  /** Gap between the best and second-best length class. */
  lengthMargin: number;
  garment: string;
  garmentScores: Record<string, number>;
}

export async function imageDataUri(env: Pick<Env, 'PHOTOS' | 'IMAGES'>, storedPhotos: string | null, sourceUrls: string[]): Promise<string | null> {
  const stored = parseStoredPhotos(storedPhotos);
  if (stored.length > 0) {
    const [uri] = await storedPhotoDataUris(env, stored, 1).catch(() => []);
    if (uri) return uri;
  }
  for (const source of sourceUrls.slice(0, 2)) {
    try {
      const response = await fetch(smallImageUrl(source), { headers: { Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8' } });
      const type = (response.headers.get('content-type') || '').split(';')[0];
      if (!response.ok || !type.startsWith('image/')) continue;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length === 0 || bytes.length > 1_500_000) continue;
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:${type};base64,${btoa(binary)}`;
    } catch {
      // try the next photo
    }
  }
  return null;
}

/** Classifies a listing's main photo. Null when no photo could be loaded. */
export async function zeroShotCheck(
  env: Pick<Env, 'AI' | 'PHOTOS' | 'IMAGES'>,
  listing: { id: string; stored_photos: string | null; image_urls: string | null; thumbnail_url: string | null },
): Promise<ZeroShotResult | null> {
  let sources: string[] = [];
  try {
    sources = JSON.parse(listing.image_urls || '[]');
  } catch {
    sources = [];
  }
  if (sources.length === 0 && listing.thumbnail_url) sources = [listing.thumbnail_url];
  const uri = await imageDataUri(env, listing.stored_photos, sources);
  if (!uri) return null;

  const prompts = await promptVectors(env);
  const [image] = await embedConversations(env, [[{ role: 'user', content: [{ type: 'image_url', image_url: { url: uri } }] }]], listing.id);
  const lengthScores = scoreClasses(image, prompts.length);
  const garmentScores = scoreClasses(image, prompts.garment);
  const rankedLength = Object.entries(lengthScores).sort((a, b) => b[1] - a[1]);
  const rankedGarment = Object.entries(garmentScores).sort((a, b) => b[1] - a[1]);
  return {
    lengthClass: rankedLength[0][0] as ZeroShotResult['lengthClass'],
    lengthScores,
    lengthMargin: Math.round((rankedLength[0][1] - rankedLength[1][1]) * 1000) / 1000,
    garment: rankedGarment[0][0],
    garmentScores,
  };
}


// ---------------------------------------------------------------------------
// Option B: Marqo FashionSigLIP in a Cloudflare Container (src/worker/fashion-model.ts)
// ---------------------------------------------------------------------------

interface ContainerClassification {
  scores: Record<string, number>;
  cosines: Record<string, number>;
  best: string;
  margin: number;
}

async function classifyWithFashionModel(env: Pick<Env, 'FASHION_MODEL'>, images: string[], classes: Record<string, string[]>): Promise<ContainerClassification[]> {
  if ('LOCAL_MODE' in env && env.LOCAL_MODE) throw new Error('Cloud containers disabled in local mode');
  const response = await env.FASHION_MODEL.fetch('http://fashion-model/classify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ images, classes }),
  });
  if (!response.ok) throw new Error(`Fashion model HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
  const body = await response.json() as { results: ContainerClassification[] };
  return body.results;
}

/** Same question as zeroShotCheck, answered by the fashion-trained model. */
export async function fashionModelCheck(
  env: Pick<Env, 'FASHION_MODEL' | 'PHOTOS' | 'IMAGES'>,
  listing: { id: string; stored_photos: string | null; image_urls: string | null; thumbnail_url: string | null },
) {
  let sources: string[] = [];
  try {
    sources = JSON.parse(listing.image_urls || '[]');
  } catch {
    sources = [];
  }
  if (sources.length === 0 && listing.thumbnail_url) sources = [listing.thumbnail_url];
  const uri = await imageDataUri(env, listing.stored_photos, sources);
  if (!uri) return null;
  const [length] = await classifyWithFashionModel(env, [uri], LENGTH_PROMPTS);
  const [garment] = await classifyWithFashionModel(env, [uri], GARMENT_PROMPTS);
  return { length, garment };
}

/**
 * A photo hides a listing only when "short" wins clearly. Below this, the first
 * production run flagged doubtful ones (a Burberrys overcoat at 0.15).
 */
export const PHOTO_SHORT_MIN_MARGIN = 0.25;

/**
 * Pipeline step: length from the main photo for a candidate with no measured
 * length. A "short" verdict hides the listing (cut = 'short'); on 32 measured
 * listings it was never wrong (6/6), while mid and long are often confused, so
 * the photo never marks a coat long. Throws on model errors so the queue retries.
 */
export async function applyPhotoLength(env: Pick<Env, 'DB' | 'FASHION_MODEL' | 'PHOTOS' | 'IMAGES'>, productId: string): Promise<'short' | 'mid' | 'long' | null> {
  const row = await env.DB.prepare(`
    SELECT id, stored_photos, image_urls, thumbnail_url, gallery_version FROM products
    WHERE id = ? AND is_active = 1 AND is_sold = 0 AND length_cm IS NULL AND (cut IS NULL OR cut <> 'short')
  `).bind(productId).first<{ id: string; stored_photos: string | null; image_urls: string | null; thumbnail_url: string | null; gallery_version: number }>();
  if (!row) return null;

  const result = await fashionModelCheck(env, row);
  const now = new Date().toISOString();
  const best = result?.length?.best as 'short' | 'mid' | 'long' | undefined;
  const facts = result ? JSON.stringify({ length: result.length, garment: result.garment }) : null;
  if (best === 'short' && (result?.length?.margin ?? 0) >= PHOTO_SHORT_MIN_MARGIN) {
    await env.DB.prepare(`UPDATE products SET photo_length = ?, photo_length_checked_at = ?, cut = 'short' WHERE id = ? AND gallery_version = ? AND length_cm IS NULL`)
      .bind(facts, now, productId, row.gallery_version).run();
  } else {
    await env.DB.prepare(`UPDATE products SET photo_length = ?, photo_length_checked_at = ? WHERE id = ? AND gallery_version = ? AND length_cm IS NULL`)
      .bind(facts, now, productId, row.gallery_version).run();
  }
  return best ?? null;
}