import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { markLabelFailure, outerFabric, saveLabelFacts } from '../../src/worker/services/labels';
import { evaluateAfterLabelCheck } from '../../src/worker/services/alerts';
import { parseSizeField, parseLengthSuffix, productionTicketSize } from '../../src/worker/utils/parse';

const dir = '.cache/finder/photos';
const python = existsSync('.cache/discovery-venv/bin/python') ? '.cache/discovery-venv/bin/python' : 'python3';
const mode = ['vision_model_quantized.onnx', 'text_model_quantized.onnx', 'tokenizer.json']
  .every(file => existsSync('.cache/fashion/' + file)) ? 'visual' : 'ocr';
const engine = mode === 'visual' ? 'fashion-v3' : 'ocr-v3';

async function processImages(args, bytes) {
  const child = spawn(python, ['scripts/local/photo.py', ...args], { timeout: 120000 });
  const output = [];
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.stdout.on('data', chunk => output.push(chunk));
    child.stderr.on('data', chunk => console.warn(String(chunk).slice(-250)));
    child.stdin.on('error', reject);
    child.stdin.end(bytes);
    child.on('close', code => code === 0 ? resolve(Buffer.concat(output)) : reject(Error('Photo processing failed')));
  });
}

const imageHost = /^(?:cdn\.shopify\.com|images\d*\.vinted\.net|images\.vestiairecollective\.com|media-assets\.grailed\.com|img\.ricardostatic\.ch|c\.tutti\.ch|i\.ebayimg\.com)$/i;
export async function localPhoto(db, source) {
  const url = new URL(source);
  if (url.protocol !== 'https:' || url.port || !imageHost.test(url.hostname)) return null;
  const cached = db.prepare('SELECT digest FROM images WHERE url=?').get(source);
  if (cached && existsSync(dir + '/' + cached.digest)) return readFile(dir + '/' + cached.digest);
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 8000000) return null;
    chunks.push(chunk);
  }
  const bytes = await processImages(['convert'], Buffer.concat(chunks));
  const digest = createHash('sha256').update(bytes).digest('hex');
  await mkdir(dir, { recursive: true });
  await writeFile(dir + '/' + digest, bytes);
  db.prepare('INSERT OR IGNORE INTO images(url,digest) VALUES (?,?)').run(source, digest);
  return bytes;
}

export function readTickets(readings) {
  const brands = new Set(), sizes = new Map(), fabrics = new Map(), labels = [];
  const sizePhotos = [], compositionPhotos = [];
  for (const { photo, text, reviewed } of readings) {
    const brand = text.match(/\b(?:Giorgio\s+Armani(?:\s+Le\s*Collezioni)?|Emporio\s+Armani|Armani\s+(?:Collezioni|Exchange|Jeans|Priv[eé])|Loro Piana|Brioni|Kiton|Ermenegildo Zegna|Ralph Lauren|Marks (?:and|&) Spencer|Brunello Cucinelli|Belvest|Canali|Hugo Boss|Corneliani|Tom Ford|Burberry|Cesare Attolini|Herm[eè]s|Isaia|Gucci|Prada)\b/i)?.[0];
    const size = productionTicketSize(text) ?? text.match(/\b(?:(?:size|IT|EU|US|UK|taglia|taille)\s*[:. -]?\s*\d{2}(?:\s?(?:L|R|S|Long|Reg|Regular|Short))?|\d{2}(?:R|L|S|REG))\b/i)?.[0];
    // A multilingual ticket repeats each fibre after a slash, e.g.
    // "70% WOOL/LAINE/LANA 20% NYLON/POLYAMIDE/NILON 10% CASHMERE".
    const outer = outerFabric(text)
      .replace(/(?:\/[A-ZÀ-Ü]+(?: AMIDE)?)+/gi, '');
    const composition = outer.match(/\b(?:\d{1,3}\s*%\s*(?:(?:pure new |virgin )?wool|cashmere|lana|vicu[ñn]a|alpaca|silk|mohair|rayon|nylon|polyester|viscose|polyamide)\b[\s,/]*)+/i)?.[0].trim();
    if (brand) brands.add(brand.replace(/\s+/g, ' ').toUpperCase());
    const eu = parseSizeField(size);
    if (eu) {
      const suffix = parseLengthSuffix(size);
      // IT 52 and US 42L agree. Only two *different* explicit suffixes conflict.
      if (suffix) sizes.delete(eu);
      if (suffix || ![...sizes.keys()].some(key => key.startsWith(eu))) {
        sizes.set(eu + (suffix ?? ''), size.toUpperCase());
      }
      sizePhotos.push(photo);
    }
    const cloth = composition ?? outer.match(/\b(?:pure |pura )?vicu[ñn]a\b/i)?.[0];
    if (cloth) {
      const normalized = cloth.toUpperCase().replace(/(?:PURE NEW |VIRGIN )?WOOL|LANA/g, 'WOOL')
        .replace(/POLYAMIDE/g, 'NYLON').replace(/[ ,/]+/g, '');
      fabrics.set(normalized, cloth.toUpperCase());
      compositionPhotos.push(photo);
    }
    if (brand || size || composition || /vicu[ñn]a|borgonuovo|borgo\s*21\s*s\.?[pr]|milano[- ]vice|certilogo|\bCLG[ :-]*\d|\bG[MW]\d{6}|_RED2026|le\s*collezioni|vestimenta|\bG\.?F\.?T\b|made in (?:italy|usa|england)/i.test(text)) {
      labels.push({ photo, text, ...(reviewed && { reviewed: true }) });
    }
  }
  const conflict = brands.size > 1 || sizes.size > 1 || fabrics.size > 1;
  const facts = {
    ...(conflict && { conflict }),
    photos: labels.map(l => l.photo), readings: labels, text: labels.map(l => l.text).join(' | '),
    brand_text: brands.size === 1 ? [...brands][0] : null,
    size_text: sizes.size === 1 ? [...sizes.values()][0] : null,
    size_photos: sizePhotos, composition_photos: compositionPhotos,
    line_text: null, model_text: null, origin_text: null, composition_text: fabrics.size === 1 ? [...fabrics.values()][0] : null,
  };
  return { facts, conflict };
}

async function inspect(env, row) {
  const { db } = env;
  const urls = JSON.parse(row.image_urls);
  const indices = [...new Set([0, ...urls.map((_, i) => i).reverse()])].slice(0, 12);
  const photos = [];
  const missing = [];
  const lookup = db.prepare('SELECT digest FROM images WHERE url=?');
  for (const i of indices) {
    const url = urls[i];
    const bytes = await localPhoto(db, url).catch(() => null);
    if (!bytes) continue;
    const image = lookup.get(url);
    const cached = db.prepare("SELECT analysis FROM images WHERE digest=? AND json_extract(analysis,'$.model')=? LIMIT 1").get(image.digest, engine);
    if (cached) photos.push({ ...JSON.parse(cached.analysis), photo: i+1 });
    else missing.push({ url, photo: i+1, path: dir + '/' + image.digest });
  }
  if (missing.length) {
    const results = JSON.parse(await processImages([mode, ...missing.map(p => p.path)]));
    for (const [i, result] of results.entries()) {
      const { url, photo } = missing[i];
      result.model = engine;
      db.prepare('UPDATE images SET hash=?,analysis=? WHERE url=?').run(result.hash, JSON.stringify(result), url);
      photos.push({ ...result, photo });
    }
  }
  if (!photos.length) throw Error('No readable photographs');
  // A repeated image can be a dealer watermark. Never merge garments by hash.
  const unique = photos.filter((p,i) => photos.findIndex(q => q.hash === p.hash) === i);
  // A better model may trigger a reread. Reviewed text for this gallery
  // outranks OCR and can also concern a photo outside the automatic sample.
  const current = db.prepare('SELECT label_facts FROM products WHERE id=? AND gallery_version=?').get(row.id, row.gallery_version);
  if (!current) return;
  const reviewed = (JSON.parse(current.label_facts || '{}').readings ?? []).filter(r => r.reviewed);
  const { facts, conflict } = readTickets([...reviewed, ...unique.filter(p => !reviewed.some(r => r.photo === p.photo))]);
  const fuzzy = unique.some(p => /armani|armany|borgonuovo|vestimenta|statura/i.test(p.text));
  if (!facts.photos.length && photos.length < indices.length) throw Error('Incomplete gallery');
  await saveLabelFacts(env, row.id, facts, row.gallery_version);
  const signals = unique.filter(p => !facts.photos.includes(p.photo) && p.lead && !/unrelated|detail of fabric|clothing label|tape measure/.test(p.lead))
    .map(({ photo, lead }) => ({ photo, lead }));
  const repeated = db.prepare(`SELECT 1 FROM products p, json_each(p.image_urls) j JOIN images i ON i.url=j.value
    WHERE p.id<>? AND p.is_active=1 AND p.is_sold=0 AND i.hash IN
      (SELECT hash FROM images WHERE url IN (SELECT value FROM json_each(?)) AND hash NOT IN ('0000000000000000','ffffffffffffffff'))
    LIMIT 1`).get(row.id, row.image_urls);
  const reason = conflict ? 'Conflicting label readings' : repeated ? 'Similar photo on another listing; check for duplicate'
    : !facts.brand_text && fuzzy ? 'Possible tailoring ticket; verify the text in photos'
    : !facts.brand_text && signals.length ? 'Visual lead; brand unverified' : null;
  db.prepare('UPDATE products SET visual_facts=?, visual_checked_at=?, review_reason=COALESCE(?,review_reason) WHERE id=? AND gallery_version=?')
    .run(JSON.stringify({ signals, engine }), new Date().toISOString(), reason, row.id, row.gallery_version);
  if (!conflict) await evaluateAfterLabelCheck(env, row.id);
}

// Save a human transcription against a specific photo version. Reuse the same
// parser as OCR, retain readings from other photos, and invalidate on changes.
export async function transcribe(env, id, version, photo, text) {
  const row = env.db.prepare('SELECT * FROM products WHERE id=?').get(id);
  if (!row || row.gallery_version !== version || !Number.isInteger(photo) || photo < 1 ||
      !JSON.parse(row.image_urls || '[]')[photo-1] || !text?.trim()) {
    throw Error('Expected current listing id, gallery version, 1-based photo number and ticket text');
  }
  const others = (JSON.parse(row.label_facts || '{}').readings ?? []).filter(r => r.photo !== photo);
  const { facts, conflict } = readTickets([...others, { photo, text, reviewed: true }]);
  if (!facts.photos.includes(photo)) throw Error('No recognised ticket evidence');
  await saveLabelFacts(env, id, facts, version);
  if (!conflict) await evaluateAfterLabelCheck(env, id);
}

export async function inspectBatch(env, limit) {
  const eligible = `SELECT id, image_urls, gallery_version FROM products WHERE is_active=1 AND is_sold=0
    AND (label_checked_at IS NULL OR (visual_facts IS NOT NULL AND json_extract(visual_facts,'$.engine') IS NOT ?))
    AND label_failures<3 AND json_array_length(image_urls)>0`;
  const queue = env.db.prepare(eligible + ` AND COALESCE(gender,'')!='women'
    ORDER BY label_failures, label_checked_at IS NOT NULL DESC, size_eu='52' DESC, garment='suit' DESC, size_length='L' DESC,
    enriched_at IS NOT NULL DESC, review_reason IS NOT NULL DESC, last_seen_at DESC LIMIT ?`).all(engine, limit);
  if (limit >= 3) {
    // Reserve one slot for ads the seller's brand or size would otherwise hide.
    const sample = env.db.prepare(eligible + ` AND (brand IS NULL OR lower(brand) IN ('vintage','other','unbranded','unknown'))
      ORDER BY label_failures, last_seen_at LIMIT 1`).get(engine);
    if (sample && !queue.some(row => row.id === sample.id)) queue.splice(limit-1, 1, sample);
  }
  let examined = 0;
  for (const row of queue) {
    try {
      await inspect(env, row);
      examined++;
    } catch (error) {
      await markLabelFailure(env, row.id, row.gallery_version);
      console.warn(row.id, error.message);
    }
  }
  console.log({ mode, examined, failed: queue.length - examined });
}
