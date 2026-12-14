import type { Env } from '../types';
import { runAi } from '../utils/ai';
import { extractMaterials, isWomenOnlyBrand, MATERIAL_KEYS, MATERIAL_PRESENT_UNKNOWN, normaliseBrand, parseExplicitEuSize, parseSizeField } from '../utils/parse';
import { largeImageUrl } from './photos';
import { VISION_MODEL } from './visual-check';

/**
 * Reads the sewn-in labels in a listing's photos (composition, size, brand) and
 * corrects what the seller wrote. Sellers often get these wrong: "100%
 * cashmere" on a 10% cashmere blend, "52" on an IT 50, a women's Max Mara
 * listed as menswear.
 *
 * The model only transcribes; our own parsers turn the text into facts, so a
 * correction needs label text that actually says it.
 */

/** Photos per model call, and calls per listing. */
const BATCH = 4;
const MAX_BATCHES = 3;
const MAX_IMAGE_BYTES = 6_000_000;

export interface LabelFacts {
  /** Outer fabric only, as printed ("90% wool 10% cashmere"). */
  composition_text: string | null;
  /** Size as printed ("IT 52", "42R", "L"). */
  size_text: string | null;
  brand_text: string | null;
  /** Every label transcription joined, so boutique names are not lost. */
  text: string;
  /** 1-based photo numbers (in listing order) that showed a label. */
  photos: number[];
}

export interface LabelCorrection {
  field: 'materials' | 'size_eu' | 'brand' | 'gender' | 'vicuna_hidden' | 'milano_vice';
  from: unknown;
  to: unknown;
}

const PROMPT = `These are photos of ONE second-hand garment. Some may show sewn-in labels: brand label, size label, composition/care label.
Transcribe only what is printed on labels. Never guess from the garment itself. Reply with JSON only:
{"labels": [{"photo": number, "kind": "brand"|"size"|"composition"|"care"|"other", "text": string}],
 "composition_text": string|null, "size_text": string|null, "brand_text": string|null}
- photo: the photo's number as given below.
- composition_text: the OUTER fabric composition exactly as printed, with percentages (e.g. "90% wool 10% cashmere"). Leave out lining, padding and trims. null if no composition label is legible.
- size_text: the size exactly as printed (e.g. "IT 52", "50", "42R", "L"), all systems if several. null if no size label is legible.
- brand_text: the brand name on the label, or null.
Look closely for any label naming vicuña (also spelled vicuna, vigogne, vikunja, vigogna), e.g. a woven cloth label "Pure Vicuña" or a mill label: copy it into composition_text even without percentages.
Look closely for a boutique label reading "MILANO VICE" (e.g. "G. Armani exclusive for MILANO VICE"): copy that exact wording into brand_text.
If no photo shows a legible label, return {"labels": [], "composition_text": null, "size_text": null, "brand_text": null}.`;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** A listing photo at 1024 px (labels need the resolution), as a JPEG data URI. */
export async function labelPhoto(env: Pick<Env, 'IMAGES'>, url: string): Promise<string | null> {
  try {
    const response = await fetch(largeImageUrl(url), {
      headers: { Accept: 'image/jpeg,image/png,image/webp,image/*;q=0.8' },
      cf: { cacheTtl: 86400 },
    } as RequestInit);
    if (!response.ok || !response.body) return null;
    if (!(response.headers.get('content-type') || 'image/').startsWith('image/')) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
    const type = (response.headers.get('content-type') || 'image/jpeg').split(';')[0];
    try {
      const result = await env.IMAGES.input(new Blob([bytes], { type }) as any)
        .transform({ width: 1024, height: 1024, fit: 'scale-down' })
        .output({ format: 'image/jpeg', quality: 80 });
      return `data:image/jpeg;base64,${toBase64(new Uint8Array(await result.response().arrayBuffer()))}`;
    } catch {
      // Images transform unavailable: the model can read the fetched photo
      // as-is (CDN renditions are already sized) instead of getting nothing.
      return `data:${type};base64,${toBase64(bytes)}`;
    }
  } catch {
    return null;
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() && value.trim().toLowerCase() !== 'null' ? value.trim().slice(0, 200) : null;
}

export function parseLabelAnswer(raw: unknown, photoNumbers: number[]): LabelFacts | null {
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
  const labels = (Array.isArray(value.labels) ? value.labels : [])
    .filter((label: any) => photoNumbers.includes(Number(label?.photo)));
  const photos = labels.map((label: any) => Number(label.photo));
  return {
    composition_text: text(value.composition_text),
    size_text: text(value.size_text),
    brand_text: text(value.brand_text),
    text: labels.map((label: any) => text(label?.text)).filter(Boolean).join(' | '),
    photos: [...new Set<number>(photos)],
  };
}

/**
 * Label composition → material percentages, only when the label gives
 * explicit percentages that add up to about 100 (a whole outer-fabric label).
 */
export function compositionFromLabel(compositionText: string | null): Record<string, number> | null {
  if (!compositionText) return null;
  const materials = extractMaterials(compositionText);
  const values = Object.values(materials);
  if (values.length === 0 || values.some(v => v === MATERIAL_PRESENT_UNKNOWN)) return null;
  // Fibres we don't track (polyamide, viscose…) make up the rest.
  const declared = [...compositionText.matchAll(/(\d{1,3})\s*%/g)].reduce((sum, m) => sum + Number(m[1]), 0);
  if (declared < 95 || declared > 105) return null;
  return materials;
}

/**
 * Label size → EU size. A numeric label (IT 52, 42R) overrides the listing; a
 * letter size (L, XL) is only approximate, so it fills a gap and never
 * replaces a size the seller gave.
 */
export function sizeFromLabel(sizeText: string | null): { sizeEu: string; exact: boolean } | null {
  if (!sizeText) return null;
  const sizeEu = parseExplicitEuSize(sizeText) ?? parseSizeField(sizeText);
  if (!sizeEu) return null;
  const exact = /\b(?:IT|EU|FR|D|DE|I)?\s*\d{2}\b|\b\d{2}\s*[RLS]\b/i.test(sizeText);
  return { sizeEu, exact };
}

/**
 * Vicuña on a label the seller never mentioned: the coat is sold as plain
 * wool (or as nothing at all). These are the finds; there is no price cap.
 */
export function isHiddenVicuna(materials: Record<string, number> | null, row: Record<string, unknown>): boolean {
  return Boolean(materials?.vicuna) && Number(row.material_vicuna_pct ?? 0) === 0;
}

/**
 * Cloth and maker labels often say "Pure Vicuña" or just "Vicuña" with no
 * percentage. That is enough to flag the coat.
 */
export function vicunaFromLabel(text: string | null): Record<string, number> | null {
  if (!text) return null;
  const materials = extractMaterials(text);
  if (!materials.vicuna) return null;
  if (materials.vicuna !== MATERIAL_PRESENT_UNKNOWN) return null;
  return { vicuna: /\b(?:pure|pura|puro|pur|rein|100)\b/i.test(text) ? 100 : MATERIAL_PRESENT_UNKNOWN };
}

/**
 * The "G. Armani exclusive for MILANO VICE" boutique label. Sellers almost
 * never write it in the listing text — it only exists in a label photo — so
 * it is read off the transcription and flagged like hidden vicuña.
 */
export function hasMilanoViceLabel(...texts: (string | null | undefined)[]): boolean {
  return texts.some(textValue => textValue && /\bmilano[\s-]*vice\b/i.test(textValue));
}

interface LabelRow {
  id: string;
  title: string;
  brand: string | null;
  gender: string | null;
  size_eu: string | null;
  image_urls: string | null;
  [key: string]: unknown;
}

/** Reads the labels of one listing and applies the corrections. */
export async function applyLabelCheck(env: Pick<Env, 'AI' | 'DB' | 'IMAGES' | 'METRICS'>, productId: string): Promise<LabelCorrection[]> {
  const row = await env.DB.prepare(`
    SELECT id, title, brand, gender, size_eu, image_urls, ${MATERIAL_KEYS.map(k => `material_${k}_pct`).join(', ')}
    FROM products WHERE id = ?
  `).bind(productId).first<LabelRow>();
  if (!row) return [];

  let urls: string[] = [];
  try {
    urls = JSON.parse(row.image_urls || '[]');
  } catch {
    urls = [];
  }
  // Photo 1 is the garment; labels are usually among the last photos.
  const numbered = urls.map((url, i) => ({ url, n: i + 1 })).slice(1).reverse();

  const facts: LabelFacts = { composition_text: null, size_text: null, brand_text: null, text: '', photos: [] };
  // Armani candidates keep reading batches: the boutique label is often not in
  // the first photos read, and stopping at composition+size would miss it.
  const armaniCandidate = /armani/i.test(`${row.title} ${row.brand || ''}`);
  for (let b = 0; b < MAX_BATCHES && b * BATCH < numbered.length; b++) {
    const milanoFound = hasMilanoViceLabel(facts.brand_text, facts.composition_text, facts.text);
    if (facts.composition_text && facts.size_text && (milanoFound || !armaniCandidate)) break;
    const batch = numbered.slice(b * BATCH, (b + 1) * BATCH);
    const images = (await Promise.all(batch.map(async p => ({ n: p.n, uri: await labelPhoto(env, p.url) }))))
      .filter((p): p is { n: number; uri: string } => Boolean(p.uri));
    if (images.length === 0) continue;
    try {
      const result = await runAi(env, VISION_MODEL, {
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: `${PROMPT}\n\nPhotos, in order: ${images.map(p => `photo ${p.n}`).join(', ')}.` },
            ...images.map(p => ({ type: 'image_url', image_url: { url: p.uri } })),
          ],
        }],
        max_tokens: 400,
        temperature: 0,
      }, { kind: 'label', productId });
      const answer = parseLabelAnswer(result?.response, images.map(p => p.n));
      if (!answer) continue;
      facts.composition_text ??= answer.composition_text;
      facts.size_text ??= answer.size_text;
      facts.brand_text ??= answer.brand_text;
      if (answer.text) facts.text = facts.text ? `${facts.text} | ${answer.text}` : answer.text;
      facts.photos.push(...answer.photos);
    } catch (error) {
      console.warn('Label check failed:', error);
    }
  }

  const corrections: LabelCorrection[] = [];
  const updates: Record<string, unknown> = { label_checked_at: new Date().toISOString(), label_facts: JSON.stringify(facts) };

  // A full composition replaces everything; a bare "Vicuña" label only adds vicuña.
  const full = compositionFromLabel(facts.composition_text);
  const vicunaOnly = full ? null : vicunaFromLabel(facts.composition_text);
  const materials = full ?? (vicunaOnly && {
    ...Object.fromEntries(MATERIAL_KEYS.map(k => [k, Number(row[`material_${k}_pct`] ?? 0)])),
    ...vicunaOnly,
  });
  if (isHiddenVicuna(materials, row)) {
    updates.vicuna_hidden = 1;
    corrections.push({ field: 'vicuna_hidden', from: null, to: true });
  }
  if (hasMilanoViceLabel(facts.brand_text, facts.composition_text, facts.text)) {
    updates.milano_vice = 1;
    corrections.push({ field: 'milano_vice', from: null, to: true });
  }
  if (materials) {
    const before = Object.fromEntries(MATERIAL_KEYS.map(k => [k, Number(row[`material_${k}_pct`] ?? 0)]).filter(([, v]) => v !== 0));
    const after = Object.fromEntries(MATERIAL_KEYS.map(k => [k, materials[k] ?? 0]).filter(([, v]) => v !== 0));
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      for (const key of MATERIAL_KEYS) updates[`material_${key}_pct`] = materials[key] ?? 0;
      corrections.push({ field: 'materials', from: before, to: after });
    }
  }

  const size = sizeFromLabel(facts.size_text);
  if (size && size.sizeEu !== row.size_eu && (size.exact || !row.size_eu)) {
    updates.size_eu = size.sizeEu;
    corrections.push({ field: 'size_eu', from: row.size_eu, to: size.sizeEu });
  }

  const labelBrand = normaliseBrand(facts.brand_text);
  if (labelBrand && !row.brand) {
    updates.brand = labelBrand;
    corrections.push({ field: 'brand', from: null, to: labelBrand });
  }
  if (labelBrand && isWomenOnlyBrand(labelBrand) && row.gender !== 'women') {
    updates.gender = 'women';
    corrections.push({ field: 'gender', from: row.gender, to: 'women' });
  }

  if (corrections.length) updates.label_corrections = JSON.stringify(corrections);
  const keys = Object.keys(updates);
  await env.DB.prepare(`UPDATE products SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...Object.values(updates), productId)
    .run();
  return corrections;
}
