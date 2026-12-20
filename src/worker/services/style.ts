import type { Env } from '../types';
import { reserveAttempt } from './attempts';
import { runAi } from '../utils/ai';
import { detectBelted, detectClosure, detectWorkingCuffs } from '../utils/parse';
import { labelPhoto } from './labels';
import { parseStoredPhotos, photoKey, storedPhotoDataUri, storedPhotoIndex } from './photos';
import { VISION_MODEL } from './visual-check';

/**
 * Coat style for the filters (double/single-breasted, belted, fur, working
 * cuffs). The listing text wins; the photos fill what the text doesn't say.
 */

export interface StyleFacts {
  closure: 'double' | 'single' | null;
  belted: boolean | null;
  furCollar?: boolean | null;
  furLining?: boolean | null;
  /** Working (surgeon's) cuffs: a cuff vent visibly open / button unbuttoned through a real cut hole. */
  workingCuffs?: boolean | null;
  confidence: number;
}

export function stylePrompt(garment: string | null) {
  const subject = garment === 'suit'
    ? 'Inspect only the actual suit jacket. Ignore trousers, waistcoats, outerwear and catalogue or runway reference images. Return null if the jacket front is obscured or ambiguous. A single fastening button on an overlapping double-breasted front does not mean single-breasted.'
    : 'These photos show ONE coat from a second-hand listing.';
  return `${subject} Reply with JSON only:
{"closure": "double"|"single"|null, "belted": true|false|null, "fur_collar": true|false|null, "fur_lining": true|false|null, "working_cuffs": true|false|null, "confidence": number}
- fur_collar: true if the collar is made of fur (mink, fox, astrakhan, beaver…), false if clearly not.
- fur_lining: true if fur is visible inside the garment (lining or trim at the opening), false if the inside is visible and has none, null otherwise.
- closure: "double" if the front overlaps with two vertical rows of buttons (double-breasted), "single" if one row of buttons or a hidden/fly front (single-breasted). null if the front is not visible.
- belted: true if the garment has a belt (worn, tied, or hanging from belt loops), false if clearly none, null if you cannot tell.
- working_cuffs: true ONLY if a sleeve end is close enough to see AND the cuff vent is visibly open or a cuff button is visibly unbuttoned — the overlapping flap separates and a real cut buttonhole is open. Buttons merely sewn onto a closed sleeve tube, with stitched or printed buttonhole outlines and no opening, are false. A cuff that is open but whose lowest buttonhole is a dummy still counts as true. Unfinished sleeves with no buttons yet are null, not true. null if no sleeve end is visible clearly enough to tell.
- confidence: 0 to 1, how sure you are about closure and working_cuffs.`;
}

export function parseStyleAnswer(raw: unknown): StyleFacts | null {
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
    closure: value.closure === 'double' || value.closure === 'single' ? value.closure : null,
    belted: typeof value.belted === 'boolean' ? value.belted : null,
    furCollar: typeof value.fur_collar === 'boolean' ? value.fur_collar : null,
    furLining: typeof value.fur_lining === 'boolean' ? value.fur_lining : null,
    workingCuffs: typeof value.working_cuffs === 'boolean' ? value.working_cuffs : null,
    confidence: Number.isFinite(confidence) ? Math.min(Math.max(confidence, 0), 1) : 0,
  };
}

/** Text facts for a batch of rows; returns only rows where something was found. */
export function styleFromText(rows: { id: string; title: string; description: string | null; closure: string | null; belted: number | null; working_cuffs?: number | null }[]) {
  const updates: { id: string; closure: string | null; belted: number | null; workingCuffs: number | null }[] = [];
  for (const row of rows) {
    const text = `${row.title} ${row.description || ''}`;
    const closure = row.closure ?? detectClosure(text);
    const beltedValue = detectBelted(text);
    const belted = row.belted ?? (beltedValue === null ? null : beltedValue ? 1 : 0);
    const cuffsValue = detectWorkingCuffs(text);
    const workingCuffs = (row.working_cuffs ?? null) ?? (cuffsValue === null ? null : cuffsValue ? 1 : 0);
    if (closure !== row.closure || belted !== row.belted || workingCuffs !== (row.working_cuffs ?? null)) {
      updates.push({ id: row.id, closure, belted, workingCuffs });
    }
  }
  return updates;
}

/** Photo check: fills closure/belt/fur/working-cuffs the text left empty. */
export async function applyStyleCheck(env: Pick<Env, 'AI' | 'DB' | 'IMAGES' | 'METRICS' | 'PHOTOS'>, productId: string, minConfidence = 0.6): Promise<StyleFacts | null> {
  const row = await env.DB.prepare('SELECT id, garment, closure, belted, fur_collar, fur_lining, fur_kind, working_cuffs, image_urls, stored_photos, gallery_version FROM products WHERE id = ?')
    .bind(productId)
    .first<{ id: string; garment: string | null; closure: string | null; belted: number | null; fur_collar: number | null; fur_lining: number | null; fur_kind: string | null; working_cuffs: number | null; image_urls: string | null; stored_photos?: string | null; gallery_version: number }>();
  if (!row || !await reserveAttempt(env, productId, row.gallery_version, 'style')) return null;
  let urls: string[] = [];
  try {
    urls = JSON.parse(row.image_urls || '[]');
  } catch {
    urls = [];
  }
  // Up to six photos, stored R2 copies first: cuff close-ups are rarely among
  // the first two photos, and platform CDNs may refuse the fetch (Vestiaire).
  const storedByIndex = new Map<number, string>();
  for (const key of parseStoredPhotos(row.stored_photos)) {
    const index = storedPhotoIndex(key);
    if (index !== null) storedByIndex.set(index, key);
  }
  const indexes = [...new Set([...urls.map((_, i) => i), ...storedByIndex.keys()])].sort((a, b) => a - b).slice(0, 6);
  const images = (await Promise.all(indexes.map(async index => {
    let stored: string | null = null;
    try {
      stored = await storedPhotoDataUri(env, storedByIndex.get(index) ?? photoKey(productId, index, row.gallery_version), 1024);
    } catch {
      stored = null;
    }
    return stored ?? (urls[index] ? await labelPhoto(env, urls[index]) : null);
  }))).filter((uri): uri is string => Boolean(uri));

  let facts: StyleFacts | null = null;
  if (images.length) {
    try {
      const result = await runAi(env, VISION_MODEL, {
        messages: [{ role: 'user', content: [{ type: 'text', text: stylePrompt(row.garment) }, ...images.map(url => ({ type: 'image_url', image_url: { url } }))] }],
        max_tokens: 120,
        temperature: 0,
      }, { kind: 'style', productId });
      facts = parseStyleAnswer(result?.response);
    } catch (error) {
      console.warn('Style check failed:', error);
    }
  }

  if (!facts) throw new Error('No usable style response');
  const updates: Record<string, unknown> = { style_checked_at: new Date().toISOString() };
  if (facts && !row.closure && facts.closure && facts.confidence >= minConfidence) {
    updates.closure = facts.closure;
    updates.style_source = 'photo';
  }
  if (facts && row.belted === null && facts.belted !== null) updates.belted = facts.belted ? 1 : 0;
  // Fur: the photo only fills what the text left unknown.
  if (facts && row.fur_collar === null && typeof facts.furCollar === 'boolean') updates.fur_collar = facts.furCollar ? 1 : 0;
  if (facts && row.fur_lining === null && typeof facts.furLining === 'boolean') updates.fur_lining = facts.furLining ? 1 : 0;
  // Working cuffs: only a visibly open vent counts, so "true" needs stronger
  // evidence than the closure default; never overwrites a text verdict.
  const cuffConfidence = facts?.workingCuffs ? Math.max(minConfidence, 0.8) : minConfidence;
  if (facts && (row.working_cuffs === null || row.working_cuffs === undefined)
    && typeof facts.workingCuffs === 'boolean' && facts.confidence >= cuffConfidence) {
    updates.working_cuffs = facts.workingCuffs ? 1 : 0;
  }
  if ((updates.fur_collar === 1 || updates.fur_lining === 1) && !row.fur_kind) updates.fur_kind = 'fur';
  const keys = Object.keys(updates);
  const result = await env.DB.prepare(`UPDATE products SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ? AND gallery_version = ?`)
    .bind(...Object.values(updates), productId, row.gallery_version)
    .run();
  return result.meta.changes ? facts : null;
}
