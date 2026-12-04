import type { Env } from '../types';
import { runAi } from '../utils/ai';
import { detectBelted, detectClosure } from '../utils/parse';
import { labelPhoto } from './labels';
import { VISION_MODEL } from './visual-check';

/**
 * Coat style for the filters (double/single-breasted, belted). The listing
 * text wins; the photos fill what the text doesn't say.
 */

export interface StyleFacts {
  closure: 'double' | 'single' | null;
  belted: boolean | null;
  furCollar?: boolean | null;
  furLining?: boolean | null;
  confidence: number;
}

const PROMPT = `These photos show ONE coat from a second-hand listing. Reply with JSON only:
{"closure": "double"|"single"|null, "belted": true|false|null, "fur_collar": true|false|null, "fur_lining": true|false|null, "confidence": number}
- fur_collar: true if the collar is made of fur (mink, fox, astrakhan, beaver…), false if clearly not.
- fur_lining: true if fur is visible inside the coat (lining or trim at the opening), false if the inside is visible and has none, null otherwise.
- closure: "double" if the front overlaps with two vertical rows of buttons (double-breasted), "single" if one row of buttons or a hidden/fly front (single-breasted). null if the front is not visible.
- belted: true if the coat has a belt (worn, tied, or hanging from belt loops), false if clearly none, null if you cannot tell.
- confidence: 0 to 1, how sure you are about closure.`;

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
    confidence: Number.isFinite(confidence) ? Math.min(Math.max(confidence, 0), 1) : 0,
  };
}

/** Text facts for a batch of rows; returns only rows where something was found. */
export function styleFromText(rows: { id: string; title: string; description: string | null; closure: string | null; belted: number | null }[]) {
  const updates: { id: string; closure: string | null; belted: number | null }[] = [];
  for (const row of rows) {
    const text = `${row.title} ${row.description || ''}`;
    const closure = row.closure ?? detectClosure(text);
    const beltedValue = detectBelted(text);
    const belted = row.belted ?? (beltedValue === null ? null : beltedValue ? 1 : 0);
    if (closure !== row.closure || belted !== row.belted) updates.push({ id: row.id, closure, belted });
  }
  return updates;
}

/** Photo check: fills closure/belt the text left empty. */
export async function applyStyleCheck(env: Pick<Env, 'AI' | 'DB' | 'IMAGES' | 'METRICS'>, productId: string, minConfidence = 0.6): Promise<StyleFacts | null> {
  const row = await env.DB.prepare('SELECT id, closure, belted, fur_collar, fur_lining, fur_kind, image_urls FROM products WHERE id = ?')
    .bind(productId)
    .first<{ id: string; closure: string | null; belted: number | null; fur_collar: number | null; fur_lining: number | null; fur_kind: string | null; image_urls: string | null }>();
  if (!row) return null;
  let urls: string[] = [];
  try {
    urls = JSON.parse(row.image_urls || '[]');
  } catch {
    urls = [];
  }
  const images = (await Promise.all(urls.slice(0, 2).map(url => labelPhoto(env, url)))).filter((uri): uri is string => Boolean(uri));

  let facts: StyleFacts | null = null;
  if (images.length) {
    try {
      const result = await runAi(env, VISION_MODEL, {
        messages: [{ role: 'user', content: [{ type: 'text', text: PROMPT }, ...images.map(url => ({ type: 'image_url', image_url: { url } }))] }],
        max_tokens: 120,
        temperature: 0,
      }, { kind: 'style', productId });
      facts = parseStyleAnswer(result?.response);
    } catch (error) {
      console.warn('Style check failed:', error);
    }
  }

  const updates: Record<string, unknown> = { style_checked_at: new Date().toISOString() };
  if (facts && !row.closure && facts.closure && facts.confidence >= minConfidence) {
    updates.closure = facts.closure;
    updates.style_source = 'photo';
  }
  if (facts && row.belted === null && facts.belted !== null) updates.belted = facts.belted ? 1 : 0;
  // Fur: the photo only fills what the text left unknown.
  if (facts && row.fur_collar === null && typeof facts.furCollar === 'boolean') updates.fur_collar = facts.furCollar ? 1 : 0;
  if (facts && row.fur_lining === null && typeof facts.furLining === 'boolean') updates.fur_lining = facts.furLining ? 1 : 0;
  if ((updates.fur_collar === 1 || updates.fur_lining === 1) && !row.fur_kind) updates.fur_kind = 'fur';
  const keys = Object.keys(updates);
  await env.DB.prepare(`UPDATE products SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...Object.values(updates), productId)
    .run();
  return facts;
}
