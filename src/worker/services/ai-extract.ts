import type { Env } from '../types';

export const EXTRACTION_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

export interface AiListingFacts {
  is_coat: boolean | null;
  garment_type: string | null;
  composition: Array<{ fibre: string; percent: number | null }>;
  color: string | null;
  size_eu: string | null;
  length_cm: number | null;
  condition: string | null;
  sold: boolean | null;
  gender: 'men' | 'women' | 'unisex' | null;
  cut: 'short' | 'long' | null;
}

const SCHEMA = {
  type: 'object',
  properties: {
    is_coat: { type: ['boolean', 'null'] },
    garment_type: { type: ['string', 'null'] },
    composition: {
      type: 'array',
      items: {
        type: 'object',
        properties: { fibre: { type: 'string' }, percent: { type: ['number', 'null'] } },
        required: ['fibre', 'percent'],
      },
    },
    color: { type: ['string', 'null'] },
    size_eu: { type: ['string', 'null'] },
    length_cm: { type: ['number', 'null'] },
    condition: { type: ['string', 'null'] },
    sold: { type: ['boolean', 'null'] },
    gender: { type: ['string', 'null'] },
    cut: { type: ['string', 'null'] },
  },
  required: ['is_coat', 'garment_type', 'composition', 'color', 'size_eu', 'length_cm', 'condition', 'sold', 'gender', 'cut'],
};

const SYSTEM_PROMPT = `You extract facts about ONE second-hand clothing listing from the text of its product page.
Only report what the page states about this item. Never guess. Use null when a fact is not stated.
- is_coat: true if the item is a coat or overcoat (incl. topcoat, car coat, trench, parka, cape, peacoat, duffle). false for jackets, blazers, suits, knitwear, scarves, shoes, bags, accessories.
- garment_type: short noun, e.g. "overcoat", "blazer", "scarf".
- composition: the fabric composition of the main shell as stated, e.g. [{"fibre":"wool","percent":70},{"fibre":"cashmere","percent":30}]. percent null if not stated. Ignore lining, collar and trim fibres. Empty array if not stated.
- color: main colour in English, one or two words.
- size_eu: the item's European/Italian/French size as a number like "52" or a range "50-52". Convert only if the page gives an explicit EU/IT/FR size; do not convert US/UK chest sizes or letter sizes. null otherwise.
- length_cm: the garment's back/total length in centimetres only if a length measurement is stated (convert inches × 2.54). Never estimate from the size.
- condition: the condition label as written.
- sold: true if the page says the item is sold, reserved, removed or unavailable.
- gender: "men" or "women" if the page or category says who the garment is for (men's/women's section, menswear/womenswear), "unisex" if stated, else null.
- cut: "short" for hip- or thigh-length styles (pea coat, car coat, bomber, puffer, cropped, duffle), "long" for below-the-knee, long-line or full-length coats, null if the page does not say.`;

/**
 * Asks Workers AI to read a detail page. Returns null on any failure; callers
 * fall back to the regex parsers, so the AI is an improvement, not a dependency.
 */
export async function extractListingFacts(env: Pick<Env, 'AI'>, title: string, pageText: string): Promise<AiListingFacts | null> {
  const text = pageText.replace(/\n{3,}/g, '\n\n').slice(0, 7000);
  try {
    const result = await (env.AI as any).run(EXTRACTION_MODEL, {
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Listing title: ${title}\n\nPage text:\n${text}` },
      ],
      response_format: { type: 'json_schema', json_schema: SCHEMA },
      max_tokens: 400,
      temperature: 0,
    });
    const raw = result?.response;
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      // The model sometimes answers null for obvious non-coats (pins, sneakers)
      // while naming the garment; use the garment type then.
      is_coat: typeof parsed.is_coat === 'boolean'
        ? parsed.is_coat
        : typeof parsed.garment_type === 'string' && parsed.garment_type.trim()
          ? /coat|parka|trench|cape|mantel|manteau|cappotto|abrigo/i.test(parsed.garment_type) && !/sport\s*coat|suit/i.test(parsed.garment_type)
          : null,
      garment_type: typeof parsed.garment_type === 'string' ? parsed.garment_type : null,
      composition: Array.isArray(parsed.composition)
        ? parsed.composition
          .filter((entry: any) => entry && typeof entry.fibre === 'string')
          .map((entry: any) => ({ fibre: entry.fibre, percent: typeof entry.percent === 'number' ? entry.percent : null }))
        : [],
      color: typeof parsed.color === 'string' ? parsed.color : null,
      size_eu: parsed.size_eu === null || parsed.size_eu === undefined ? null : String(parsed.size_eu),
      length_cm: typeof parsed.length_cm === 'number' ? parsed.length_cm : null,
      condition: typeof parsed.condition === 'string' ? parsed.condition : null,
      sold: typeof parsed.sold === 'boolean' ? parsed.sold : null,
      gender: ['men', 'women', 'unisex'].includes(parsed.gender) ? parsed.gender : null,
      cut: ['short', 'long'].includes(parsed.cut) ? parsed.cut : null,
    };
  } catch (error) {
    console.warn('AI extraction failed:', error);
    return null;
  }
}

/** Turns the AI composition into text the regex material parser understands. */
export function compositionToText(composition: AiListingFacts['composition']): string {
  return composition
    .map(entry => (entry.percent && entry.percent > 0 ? `${Math.round(entry.percent)}% ${entry.fibre}` : entry.fibre))
    .join(', ');
}
