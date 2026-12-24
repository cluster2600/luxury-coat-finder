import { dateArmani } from '../utils/armani';
import type { Env } from '../types';
import { MAX_ATTEMPTS } from './attempts';
import { runAi } from '../utils/ai';
import { extractMaterials, isWomenOnlyBrand, MATERIAL_KEYS, MATERIAL_PRESENT_UNKNOWN, normaliseBrand, parseLengthSuffix, parseExplicitEuSize, parseSizeField, productionTicketSize } from '../utils/parse';
import { brandFamily, isGenericBrand, scoreHiddenGem } from '../utils/gem';
import { fetchPhotoBytes, parseStoredPhotos, photoKey, storedPhotoDataUri, storedPhotoIndex } from './photos';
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
  /** Neck-label line words exactly as printed ("PURPLE LABEL", "POLO RALPH LAUREN"). */
  line_text: string | null;
  /** Origin line exactly as printed ("Made in Italy", "MADE IN MEXICO OF USA FABRIC"). */
  origin_text: string | null;
  /** Fit/model tab words exactly as printed ("Custom Slim Fit", "Kent"). */
  model_text: string | null;
  /** Every label transcription joined, so boutique names are not lost. */
  text: string;
  /** 1-based photo numbers (in listing order) that showed a label. */
  photos: number[];
  readings?: { photo: number; text: string; reviewed?: boolean }[];
  conflict?: boolean;
  size_photos?: number[];
  composition_photos?: number[];
}

export interface LabelCorrection {
  field: 'materials' | 'size_length' | 'size_eu' | 'brand' | 'gender' | 'vicuna_hidden' | 'milano_vice' | 'rl_line' | 'rl_origin' | 'rl_fit';
  from: unknown;
  to: unknown;
  photos?: number[];
}

const PROMPT = `These are photos of ONE second-hand garment. Some may show sewn-in labels: brand label, size label, composition/care label.
Transcribe only text that is actually printed or shown in the photo: label text, tags, stamps, and any other legible printed or overlaid text (as a label with kind "other"). Never guess from the garment itself, and never describe the garment. Reply with JSON only:
{"labels": [{"photo": number, "kind": "brand"|"size"|"composition"|"care"|"other", "text": string}],
 "composition_text": string|null, "size_text": string|null, "brand_text": string|null,
 "line_text": string|null, "origin_text": string|null, "model_text": string|null}
- photo: the photo's number as given below.
- composition_text: the OUTER fabric composition exactly as printed, with percentages (e.g. "90% wool 10% cashmere"). Leave out lining, padding and trims. null if no composition label is legible.
- size_text: the size exactly as printed (e.g. "IT 52", "50", "42R", "L"), all systems if several. null if no size label is legible.
- brand_text: the brand name on the label, or null.
- line_text: the line words on the neck label exactly as printed, every word (e.g. "PURPLE LABEL", "POLO RALPH LAUREN", "LAUREN RALPH LAUREN", "RRL", "CHAPS"). null if no neck label is legible.
- origin_text: the country-of-origin line exactly as printed, including any qualifier (e.g. "Made in Italy", "MADE IN U.S.A.", "Made in Mexico of USA fabric"). Transcribe codes exactly as printed too (RN, supplier/material/style numbers) in the labels list. null if no origin line is legible — never infer a country from the garment or the seller's text.
- model_text: any fit or model words on a tab next to the neck label exactly as printed (e.g. "Custom Slim Fit", "Classic Fit", "Kent", "Anthony"). null if none is legible.
Look closely for any label naming vicuña (also spelled vicuna, vigogne, vikunja, vigogna), e.g. a woven cloth label "Pure Vicuña" or a mill label: copy it into composition_text even without percentages.
Look closely for a boutique label reading "MILANO VICE" (e.g. "G. Armani exclusive for MILANO VICE"): copy that exact wording into brand_text.
If no photo shows a legible label, return {"labels": [], "composition_text": null, "size_text": null, "brand_text": null, "line_text": null, "origin_text": null, "model_text": null}.`;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** A listing photo at 1024 px (labels need the resolution), as a JPEG data URI. */
export async function labelPhoto(env: Pick<Env, 'IMAGES'>, url: string): Promise<string | null> {
  const fetched = await fetchPhotoBytes(url, MAX_IMAGE_BYTES, { cf: { cacheTtl: 86400 } } as RequestInit);
  if (!fetched) return null;
  const bytes = new Uint8Array(fetched.bytes);
  try {
    const stream = new Blob([bytes], { type: fetched.type }).stream() as ReadableStream<Uint8Array>;
    const result = await env.IMAGES.input(stream as any)
      .transform({ width: 1024, height: 1024, fit: 'scale-down' })
      .output({ format: 'image/jpeg', quality: 80 });
    return `data:image/jpeg;base64,${toBase64(new Uint8Array(await result.response().arrayBuffer()))}`;
  } catch {
    // Images transform unavailable: the model can read the fetched photo
    // as-is (CDN renditions are already sized) instead of getting nothing.
    return `data:${fetched.type};base64,${toBase64(bytes)}`;
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() && value.trim().toLowerCase() !== 'null' ? value.trim().slice(0, 200) : null;
}

export function outerFabric(text: string): string {
  return text.split(/\b(?:lining|fodera|doublure|forro|futter|padding|trim)\b/i)[0];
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
  if (!value || typeof value !== 'object' || !Array.isArray(value.labels)) return null;
  const labels = (Array.isArray(value.labels) ? value.labels : [])
    .filter((label: any) => photoNumbers.includes(Number(label?.photo)) && text(label?.text));
  // The model sometimes supplies a brand or fibre in its summary when only
  // a size is legible. Require a matching transcription from a supplied photo.
  const words = (s: string) => ' ' + s.toLowerCase().replace(/[^\p{L}\d%]+/gu, ' ').trim() + ' ';
  const printed = (raw: unknown, shell = false) => {
    const claim = text(raw);
    return claim && labels.some((l: any) => words(shell ? outerFabric(l.text) : l.text).includes(words(claim))) ? claim : null;
  };
  const composition = labels.find((l: any) => l.kind === 'composition');
  const photos = labels.map((label: any) => Number(label.photo));
  const sizes = new Set<string>(), suffixes = new Set<string>();
  const brands = new Set<string>(), fabrics = new Set<string>();
  let printedSize: string | null = null;
  for (const label of labels) {
    const reading = text(label.text);
    if (!reading) continue;
    const brand = label.kind === 'brand' ? brandFamily(reading) : null;
    const fabric = label.kind === 'composition' ? compositionFromLabel(outerFabric(reading)) : null;
    if (brand) brands.add(brand);
    if (fabric) fabrics.add(JSON.stringify(fabric));
    const ticket = productionTicketSize(reading);
    if (!ticket && label.kind !== 'size') continue;
    const raw = ticket ?? reading;
    const size = sizeFromLabel(raw);
    const suffix = parseLengthSuffix(raw ?? '');
    if (size?.exact) sizes.add(size.sizeEu);
    if (suffix) suffixes.add(suffix);
    if (size?.exact && (suffix || !printedSize)) printedSize = raw;
  }
  return {
    ...(sizes.size > 1 || suffixes.size > 1 || brands.size > 1 || fabrics.size > 1 ? { conflict: true } : {}),
    composition_text: printed(value.composition_text, true) ?? text(outerFabric(composition?.text ?? '')),
    size_text: printedSize ?? printed(value.size_text),
    brand_text: printed(value.brand_text),
    line_text: printed(value.line_text),
    origin_text: printed(value.origin_text),
    model_text: printed(value.model_text),
    text: labels.map((label: any) => text(label?.text)).filter(Boolean).join(' | '),
    photos: [...new Set<number>(photos)],
    readings: labels.map((l: any) => ({ photo: Number(l.photo), text: text(l.text) ?? '' })),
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
  const exact = Boolean(parseLengthSuffix(sizeText)) || /\b(?:IT|EU|FR|D|DE|I)?\s*\d{2}\b|\b\d{2}\s*[RLS]\b/i.test(sizeText);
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

/**
 * Ralph Lauren men's line from transcribed label text
 * (docs/ralph-lauren-mens-identification.md §1–2). Keyed on exact first words,
 * most specific first: "LAUREN RALPH LAUREN" (Lauren first, on any ground) is
 * the department-store Lauren line, never Black Label; a bare "RALPH LAUREN"
 * neck label with no POLO/PURPLE/sub-line word is Black Label. Wording alone
 * gives no gender for Lauren (most Lauren stock is women's) — the listing's
 * gender comes from its section, not this parser.
 */
export type RalphLaurenLine = 'purple_label' | 'black_label' | 'polo' | 'rrl' | 'rlx' | 'rugby' | 'lauren' | 'chaps';

export function rlLineFromLabel(...texts: (string | null | undefined)[]): RalphLaurenLine | null {
  const joined = texts.filter(Boolean).join(' ').toUpperCase().replace(/\s+/g, ' ');
  if (!joined) return null;
  if (/\bPURPLE\s+LABEL\b/.test(joined)) return 'purple_label';
  if (/\bDOUBLE\s+RL\b/.test(joined) || /\bRRL\b/.test(joined)) return 'rrl';
  if (/\bLAUREN\s+RALPH\s+LAUREN\b/.test(joined)) return 'lauren';
  if (/\bCHAPS\b/.test(joined)) return 'chaps';
  if (/\bRLX\b/.test(joined)) return 'rlx';
  if (/\bRUGBY\b/.test(joined) && /\bRALPH\s+LAUREN\b/.test(joined)) return 'rugby';
  if (/\bPOLO\b/.test(joined)) return 'polo';
  // Bare RALPH LAUREN (no Polo/Purple/sub-line above): Black Label in menswear.
  // Women's "Ralph Lauren Collection" must not land here.
  if (/\bRALPH\s+LAUREN\b/.test(joined) && !/\bCOLLECTION\b/.test(joined)) return 'black_label';
  return null;
}

export interface LabelOrigin {
  /** Normalised country as sewn ("Italy", "USA", "UK", "Mexico"…). */
  country: string;
  /** "Made in Mexico of USA fabric": sewn abroad from US cloth — not USA-made. */
  ofUsaFabric: boolean;
  /** The origin line exactly as transcribed. */
  raw: string;
}

/**
 * Country of origin from a printed "Made in …" line only — never inferred
 * (docs/ralph-lauren-mens-identification.md §4.5). England / Great Britain /
 * United Kingdom normalise to "UK". RN numbers and supplier/style digits are
 * never decoded into a country: Ralph Lauren publishes no such key.
 */
export function countryFromLabel(...texts: (string | null | undefined)[]): LabelOrigin | null {
  for (const value of texts) {
    if (!value) continue;
    const match = value.match(/made\s+in\s+([A-Za-z][A-Za-z .'-]{0,40})/i);
    if (!match) continue;
    // Stop at a qualifier ("… of USA fabric", "… of imported components")
    // and at trailing label codes ("China RN 41381"): at most three words,
    // cut before the first code-like token after the first word.
    let rawCountry = match[1].split(/\.\s+|\s+(?:of|with|from|size|taglia|statura|taille|model(?:lo)?|articolo|lining|dry|wash|composition|composizione)\b/i)[0].replace(/[\s.,;]+$/, '').trim();
    const words = rawCountry.split(/\s+/);
    const kept: string[] = [];
    for (const word of words) {
      if (kept.length > 0 && (/^(rn|ca|supplier#?|material#?|po#?)$/i.test(word) || /^\d+$/.test(word))) break;
      if (kept.length === 3) break;
      kept.push(word);
    }
    rawCountry = kept.join(' ');
    if (!rawCountry) continue;
    const ofUsaFabric = /\bof\s+usa\s+fabric\b/i.test(value) || /\bfabric\s+(?:made\s+)?in\s+usa\b/i.test(value);
    const upper = rawCountry.toUpperCase().replace(/\s+/g, ' ');
    let country: string;
    if (/^(U\.?S\.?A\.?|UNITED STATES(?: OF AMERICA)?)$/.test(upper)) country = 'USA';
    else if (/^(U\.?K\.?|UNITED KINGDOM|GREAT BRITAIN|ENGLAND|SCOTLAND|WALES)$/.test(upper)) country = 'UK';
    else country = rawCountry.toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase()).replace(/\s+/g, ' ');
    // "Made in USA of imported components" is a genuine USA origin; the
    // qualifier only bites when a foreign country is named with US fabric.
    return { country, ofUsaFabric: ofUsaFabric && country !== 'USA', raw: match[0].trim() };
  }
  return null;
}

/** Fit/model tab words ("Custom Slim Fit", "Kent"…), most specific first. */
export function rlFitFromLabel(...texts: (string | null | undefined)[]): string | null {
  const joined = texts.filter(Boolean).join(' ').toUpperCase().replace(/\s+/g, ' ');
  if (!joined) return null;
  for (const fit of ['CUSTOM SLIM FIT', 'POLO SOFT', 'CLASSIC FIT', 'TAILORED FIT', 'SLIM FIT', 'MODERN FIT', 'REGULAR FIT', 'STANDARD FIT'] as const) {
    if (joined.includes(fit)) return fit.toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase());
  }
  return null;
}

export interface LabelRow {
  gallery_version?: number;
  id: string;
  title: string;
  brand: string | null;
  gender: string | null;
  size_eu: string | null;
  rl_line?: string | null;
  label_origin?: string | null;
  label_origin_of_usa_fabric?: number | null;
  rl_fit?: string | null;
  image_urls: string | null;
  thumbnail_url?: string | null;
  stored_photos?: string | null;
  [key: string]: unknown;
}

/** Reads the labels of one listing and applies the corrections. */
export async function applyLabelCheck(env: Pick<Env, 'AI' | 'DB' | 'IMAGES' | 'METRICS' | 'PHOTOS'>, productId: string, retryMissing = false): Promise<LabelCorrection[]> {
  const row = await env.DB.prepare(`
    SELECT id, title, brand, gender, size_eu, gallery_version, label_checked_at, label_failures, rl_line, label_origin, label_origin_of_usa_fabric, rl_fit, image_urls, thumbnail_url, stored_photos, ${MATERIAL_KEYS.map(k => `material_${k}_pct`).join(', ')}
    FROM products WHERE id = ?
  `).bind(productId).first<LabelRow>();
  if (!row) return [];
  if (retryMissing) {
    // Reserve before fetching any images. Reset only after a complete read;
    // simultaneous deliveries cannot both claim the same remaining attempt.
    const claim = await env.DB.prepare(`UPDATE products SET label_failures = label_failures + 1
      WHERE id = ? AND gallery_version = ? AND label_checked_at IS NULL
        AND label_failures = ? AND label_failures < ?`)
      .bind(productId, row.gallery_version, row.label_failures, MAX_ATTEMPTS).run();
    if (!claim.meta.changes) return [];
  }

  let urls: string[] = [];
  try {
    urls = JSON.parse(row.image_urls || '[]');
  } catch {
    urls = [];
  }
  if (urls.length === 0 && row.thumbnail_url) urls = [row.thumbnail_url];

  // Every photo is read, latest first: labels are usually among the last
  // photos, but photo 1 (and single-photo listings) are included too.
  // Stored R2 copies are preferred — platform CDNs may refuse the fetch
  // (Vestiaire 403s) even though we hold the photo.
  const storedByIndex = new Map<number, string>();
  for (const key of parseStoredPhotos(row.stored_photos)) {
    const index = storedPhotoIndex(key);
    if (index !== null) storedByIndex.set(index, key);
  }
  const indexes = [...new Set([...urls.map((_, i) => i), ...storedByIndex.keys()])].sort((a, b) => a - b);
  const numbered = indexes
    .map(index => ({ n: index + 1, url: urls[index] as string | undefined, key: storedByIndex.get(index) ?? photoKey(productId, index, row.gallery_version) }))
    .reverse();
  const uriForPhoto = async (p: { url?: string; key: string }): Promise<string | null> =>
    (await storedPhotoDataUri(env, p.key, 1024)) ?? (p.url ? await labelPhoto(env, p.url) : null);

  const facts: LabelFacts = { composition_text: null, size_text: null, brand_text: null, line_text: null, origin_text: null, model_text: null, text: '', photos: [] };
  // Whether any photo actually reached the model. When none did (every fetch
  // refused), the listing must NOT be marked checked: it stays queued and is
  // retried once its photos are stored.
  let attempted = false;
  let incomplete = false;
  facts.readings = [];
  // Armani candidates keep reading batches: the boutique label is often not in
  // the first photos read, and stopping at composition+size would miss it.
  // Ralph Lauren candidates likewise keep going until line + origin are read:
  // the care label carrying "Made in …" is rarely among the first photos.
  const armaniCandidate = /armani/i.test(`${row.title} ${row.brand || ''}`);
  const ralphCandidate = /ralph\s*lauren|purple\s+label/i.test(`${row.title} ${row.brand || ''}`);
  for (let b = 0; b < MAX_BATCHES && b * BATCH < numbered.length; b++) {
    const milanoFound = hasMilanoViceLabel(facts.brand_text, facts.composition_text, facts.text);
    const rlFound = Boolean(
      rlLineFromLabel(facts.line_text, facts.brand_text, facts.text)
      && countryFromLabel(facts.origin_text, facts.text),
    );
    if (facts.brand_text && facts.composition_text && facts.size_text && (milanoFound || !armaniCandidate) && (rlFound || !ralphCandidate)) break;
    const batch = numbered.slice(b * BATCH, (b + 1) * BATCH);
    const images = (await Promise.all(batch.map(async p => ({ n: p.n, uri: await uriForPhoto(p) }))))
      .filter((p): p is { n: number; uri: string } => Boolean(p.uri));
    if (images.length !== batch.length) incomplete = true;
    if (images.length === 0) continue;
    attempted = true;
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
      if (!answer) {
        incomplete = true;
        continue;
      }
      if (!answer.photos.length) continue;
      facts.readings.push(...(answer.readings ?? []));
      const priorSize = sizeFromLabel(facts.size_text);
      const nextSize = sizeFromLabel(answer.size_text);
      const priorLength = parseLengthSuffix(facts.size_text ?? '');
      const nextLength = parseLengthSuffix(answer.size_text ?? '');
      if (answer.conflict || (priorSize?.exact && nextSize?.exact && (priorSize.sizeEu !== nextSize.sizeEu ||
          (priorLength && nextLength && priorLength !== nextLength))) ||
          (facts.brand_text && answer.brand_text && brandFamily(facts.brand_text) !== brandFamily(answer.brand_text)) ||
          (compositionFromLabel(facts.composition_text) && compositionFromLabel(answer.composition_text) &&
            JSON.stringify(compositionFromLabel(facts.composition_text)) !== JSON.stringify(compositionFromLabel(answer.composition_text)))) {
        facts.conflict = true;
      }
      facts.composition_text ??= answer.composition_text;
      if (!facts.size_text || (nextSize?.exact && (!priorSize?.exact || (!priorLength && nextLength)))) {
        facts.size_text = answer.size_text;
      }
      facts.brand_text ??= answer.brand_text;
      facts.line_text ??= answer.line_text;
      facts.origin_text ??= answer.origin_text;
      facts.model_text ??= answer.model_text;
      if (answer.text) facts.text = facts.text ? `${facts.text} | ${answer.text}` : answer.text;
      facts.photos.push(...answer.photos);
    } catch (error) {
      incomplete = true;
      console.warn('Label check failed:', error);
    }
  }

  // An empty answer only means unreadable if every attempted batch worked.
  // Never apply a correction that a missing batch could contradict.
  if ((attempted && incomplete) || (!attempted && retryMissing)) {
    await markLabelFailure(env, productId, row.gallery_version ?? 0, retryMissing);
    throw new Error(attempted ? 'Label inference failed' : 'No photo available');
  }
  if (!attempted) {
    console.warn(`Label check for ${productId}: no photo could be loaded, leaving it unchecked for a later retry`);
    return [];
  }

  return saveLabelFacts(env, productId, facts, row.gallery_version);
}

export async function saveLabelFacts(env: Pick<Env, 'DB'>, productId: string, facts: LabelFacts, version?: number) {
  const row = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(productId).first<LabelRow>();
  if (!row || (version !== undefined && version !== row.gallery_version)) return [];
  const readable = facts.photos.length && (facts.text || facts.size_text || facts.brand_text || facts.composition_text || facts.line_text);
  // A worse read is not evidence against a readable ticket from the same gallery.
  if (!readable && row.label_status === 'read') return [];
  const existing: LabelFacts | null = row.label_facts ? JSON.parse(String(row.label_facts)) : null;
  if (existing && existing.readings?.some(r => r.reviewed && !facts.readings?.some(next => next.reviewed && next.photo === r.photo))) return [];
  const { updates, corrections } = readable ? reconcileLabel(row, facts) : {
    updates: {
      label_checked_at: new Date().toISOString(), label_status: 'unreadable', label_failures: 0,
      review_reason: 'No legible label',
    }, corrections: [],
  };
  // New label evidence can move a listing to a different diffusion line,
  // even if the normalised brand is unchanged.
  if (readable && row.label_facts !== updates.label_facts) {
    Object.assign(updates, { comparable_cents: null, comparable_count: null, embedded_at: null });
  }
  const keys = Object.keys(updates);
  const result = await env.DB.prepare(`UPDATE products SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ? AND gallery_version = ?`)
    .bind(...Object.values(updates), productId, row.gallery_version ?? 0).run();
  return result.meta.changes ? corrections : [];
}

export async function markLabelFailure(env: Pick<Env, 'DB'>, id: string, version: number, reserved = false) {
  await env.DB.prepare(`UPDATE products SET label_status = 'failed', label_failures = MIN(?, label_failures + ?),
      review_reason = 'Photo processing failed'
    WHERE id = ? AND gallery_version = ? AND label_checked_at IS NULL`)
    .bind(MAX_ATTEMPTS, reserved ? 0 : 1, id, version).run();
}

// Legacy rows may already contain corrected values. Recover the original claim
// only from recorded corrections, never infer a missing brand from a score.
export function sellerFacts(row: Record<string, unknown>): Record<string, unknown> {
  if (row.seller_facts) return JSON.parse(String(row.seller_facts));
  const original: Record<string, unknown> = {};
  for (const key of ['brand', 'size_eu', 'size_length', 'gender', ...MATERIAL_KEYS.map(k => `material_${k}_pct`)]) {
    original[key] = row[key] ?? null;
  }
  for (const { field, from } of JSON.parse(String(row.label_corrections || '[]')) as LabelCorrection[]) {
    if (field === 'materials') {
      for (const k of MATERIAL_KEYS) original[`material_${k}_pct`] = (from as Record<string, number>)?.[k] ?? 0;
    } else if (Object.hasOwn(original, field)) original[field] = from ?? null;
  }
  return original;
}

// A marketplace field can be truncated even when the title is explicit.
// Keep the actual field in seller_facts; a title is not a photographed label.
export function listingBrand(brand: string | null, title: string) {
  return /^giorgio$/i.test(brand ?? '') && /^\s*giorgio\s+armani\b(?![\s-]*(?:style|inspired|look|type)\b)/i.test(title)
    ? 'Giorgio Armani' : brand;
}

export function reconcileLabel(current: LabelRow, facts: LabelFacts) {
  const original = sellerFacts(current);
  const row = { ...current, ...original, title: current.title, description: current.description,
    rl_line: null, label_origin: null, label_origin_of_usa_fabric: 0, rl_fit: null } as LabelRow;
  row.brand = listingBrand(row.brand, row.title);
  const corrections: LabelCorrection[] = [];
  const updates: Record<string, unknown> = {
    seller_facts: JSON.stringify(original), label_checked_at: new Date().toISOString(),
    label_facts: JSON.stringify(facts), label_status: 'read', label_failures: 0, review_reason: facts.conflict ? 'Conflicting label readings' : null,
    armani_date: JSON.stringify(dateArmani([row.title, row.brand, row.description].join(' '), { ...facts }, String(row.url ?? ''))),
  };

  // Rebuild derived fields from the seller baseline. A replacement ticket can
  // clear an earlier correction or restore a value that now agrees with the ad.
  for (const key of ['brand', 'gender', 'size_eu', 'size_length', ...MATERIAL_KEYS.map(k => `material_${k}_pct`)]) {
    if (row[key] !== current[key]) updates[key] = row[key];
  }
  Object.assign(updates, { vicuna_hidden: 0, milano_vice: 0, rl_line: null, rl_fit: null,
    label_origin: null, label_origin_of_usa_fabric: 0 });
  if (facts.conflict) {
    // Keep the transcriptions for review. Do not apply even a plausible
    // correction to a listing whose photos may show two different garments.
    return { updates: { ...updates, label_corrections: '[]', hidden_gem_score: 0, hidden_gem_reasons: '[]' }, corrections };
  }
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
  // Ralph Lauren line / printed origin / fit tab, off the transcription only:
  // a seller title saying "Made in Italy" never sets these. The origin is
  // stored normalised ("Italy", "USA", "UK", "Mexico"…); the exact wording,
  // including an "of USA fabric" qualifier, stays in origin_text.
  const rlLine = rlLineFromLabel(facts.line_text, facts.brand_text, facts.model_text, facts.text);
  if (rlLine && rlLine !== (row.rl_line ?? null)) {
    updates.rl_line = rlLine;
    corrections.push({ field: 'rl_line', from: row.rl_line ?? null, to: rlLine });
  }
  const rlOrigin = countryFromLabel(facts.origin_text, facts.text);
  if (rlOrigin && (rlOrigin.country !== (row.label_origin ?? null) || Number(rlOrigin.ofUsaFabric) !== Number(row.label_origin_of_usa_fabric ?? 0))) {
    updates.label_origin = rlOrigin.country;
    updates.label_origin_of_usa_fabric = rlOrigin.ofUsaFabric ? 1 : 0;
    corrections.push({ field: 'rl_origin', from: row.label_origin ?? null, to: rlOrigin.country });
  }
  const rlFit = rlFitFromLabel(facts.model_text, facts.line_text, facts.text);
  if (rlFit && rlFit !== (row.rl_fit ?? null)) {
    updates.rl_fit = rlFit;
    corrections.push({ field: 'rl_fit', from: row.rl_fit ?? null, to: rlFit });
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

  const suffix = parseLengthSuffix(facts.size_text ?? '');
  if (size?.exact && (suffix || size.sizeEu !== row.size_eu) && suffix !== row.size_length) {
    updates.size_length = suffix;
    corrections.push({ field: 'size_length', from: row.size_length ?? null, to: suffix });
  }

  const labelBrand = normaliseBrand(facts.brand_text);
  if (labelBrand) {
    if (!row.brand || isGenericBrand(row.brand)) {
      // No seller brand claim to contradict: filling it in is a find, not a mislabel.
      if (labelBrand !== row.brand) {
        updates.brand = labelBrand;
        corrections.push({ field: 'brand', from: null, to: labelBrand });
      }
    } else if (brandFamily(labelBrand) !== brandFamily(row.brand)) {
      // The photo label contradicts the ad's brand: the label wins.
      updates.brand = labelBrand;
      corrections.push({ field: 'brand', from: row.brand, to: labelBrand });
    } else if (labelBrand !== row.brand) {
      updates.brand = labelBrand; // same-house line precision, not a contradiction
    }
  }
  if (labelBrand && isWomenOnlyBrand(labelBrand) && row.gender !== 'women') {
    updates.gender = 'women';
    corrections.push({ field: 'gender', from: row.gender, to: 'women' });
  }

  // Link a correction to the transcription that actually contains the evidence.
  for (const correction of corrections) {
    const field = correction.field;
    const needle = field === 'brand' || field === 'gender' ? facts.brand_text
      : field.startsWith('size_') ? facts.size_text
      : field === 'rl_origin' ? facts.origin_text : field === 'rl_fit' ? facts.model_text
      : field === 'rl_line' ? facts.line_text : field === 'milano_vice' ? 'milano vice' : facts.composition_text;
    const parsed = field.startsWith('size_') ? facts.size_photos
      : field === 'materials' || field === 'vicuna_hidden' ? facts.composition_photos : undefined;
    const matches = parsed ?? facts.readings?.filter(r => {
      if (field.startsWith('size_') && needle && productionTicketSize(r.text) === needle) return true;
      if (field === 'rl_origin') return countryFromLabel(r.text)?.country === correction.to;
      if (field === 'rl_line') return rlLineFromLabel(r.text) === correction.to;
      if (field === 'rl_fit') return rlFitFromLabel(r.text) === correction.to;
      if (field === 'milano_vice') return hasMilanoViceLabel(r.text);
      return needle && r.text.toLowerCase().includes(needle.toLowerCase());
    }).map(r => r.photo);
    if (matches?.length) correction.photos = [...new Set(matches)];
    else if (facts.photos.length === 1) correction.photos = facts.photos;
  }
  updates.label_corrections = JSON.stringify(corrections);

  // Hidden-gem score: premium label truth + fine fibres vs what the ad claimed.
  const gemMaterials = materials ?? {};
  const hiddenFibre = Object.entries(gemMaterials).some(([k, amount]) =>
    ['cashmere', 'vicuna', 'alpaca', 'guanaco', 'qiviut', 'yak', 'camel_hair', 'mohair'].includes(k)
      && amount > 0 && !Number(row[`material_${k}_pct`]));
  const gem = scoreHiddenGem({
    sellerBrand: row.brand && !isGenericBrand(row.brand) ? row.brand
      : labelBrand && [row.title, row.description].join(' ').toLowerCase().includes(brandFamily(labelBrand) ?? labelBrand.toLowerCase()) ? labelBrand : row.brand,
    trueBrand: labelBrand,
    hiddenFibre,
    materials: gemMaterials,
    sizeEu: (updates.size_eu as string | undefined) ?? row.size_eu,
  });
  updates.hidden_gem_score = gem.score;
  updates.hidden_gem_reasons = JSON.stringify(gem.reasons);

  return { updates, corrections };
}
