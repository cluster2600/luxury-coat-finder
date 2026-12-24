import type { Env } from '../types';

/** AI Gateway in front of every Workers AI call: logs, cost analytics, caching. */
export const AI_GATEWAY_ID = 'luxury-coat-finder';

export interface AiCallTags {
  /** What the call is for, e.g. 'extract' or 'visual'. Shown in gateway logs. */
  kind: string;
  productId?: string;
}

/**
 * Runs a Workers AI model through the project's AI Gateway. Identical
 * requests (same page text, same photos) are answered from the gateway cache.
 */
export async function runAi(env: Pick<Env, 'AI'>, model: string, input: Record<string, unknown>, tags: AiCallTags): Promise<any> {
  if ('LOCAL_MODE' in env && env.LOCAL_MODE) throw new Error('Cloud AI disabled in local mode');
  return (env.AI as any).run(model, input, {
    gateway: {
      id: AI_GATEWAY_ID,
      skipCache: false,
      metadata: { kind: tags.kind, ...(tags.productId ? { product: tags.productId } : {}) },
    },
  });
}
