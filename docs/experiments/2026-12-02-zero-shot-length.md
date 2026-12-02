# Experiment: coat length from photos with multimodal embeddings (02.12.2026)

**Question:** can Workers AI's multimodal embedding model (`@cf/google/embeddinggemma-2`) tell short / mid / long coats apart from a listing photo, CLIP-style (photo embedding vs. embeddings of phrases like "an ankle-length coat")?

**Method:** 32 listings with a seller-measured length. Classes: short < 95 cm, mid 95–115 cm, long ≥ 115 cm. 3–4 phrasings per class; a class scores its best-matching phrase. Code: `src/worker/services/zero-shot.ts`, endpoint `POST /api/scrape/zero-shot/:id` (on this branch only).

**Result: not usable.**

| | |
|---|---|
| Accuracy | 10 / 32 (≈ chance for 3 classes) |
| Short (11) | predicted short 4, mid 5, long 2 |
| Mid (13) | predicted mid 4, long 6, short 3 |
| Long (8) | predicted long 2, mid 5, short 1 |
| Margin between best and 2nd class | 0.00–0.03 on every listing |
| Correlation of length with (long − short) score | 0.38 |

**Context:** the Llama 4 Scout vision check (01.12.2026) was also unable to judge length (it called almost everything "below the knee"), and asked-for proportions came back constant. Two general models failing suggests a single photo, often flat or on a hanger with no body for scale, carries little length signal for general-purpose models.

**Decision:** not adopted. A fashion-trained model (Marqo FashionSigLIP on Cloudflare Containers) is the remaining option; it should be run against this same set before any integration.

## Option B: Marqo FashionSigLIP in a Cloudflare Container (2026-12-02)

Same 32 listings with a measured length (short < 95 cm, mid 95–115, long ≥ 115), one photo each.

| | Option A (embeddinggemma-2) | Option B (FashionSigLIP) |
|---|---|---|
| Accuracy (3 classes) | 10 / 32 | **20 / 32** |
| "Short" precision | n/a | **6 / 6** (never flags a mid or long coat as short) |
| "Short" recall | n/a | 6 / 11 |
| Correlation length vs (long − short) score | ~0 | **0.77** |

- Runs in the `lcf-fashion-model` Worker (containers/fashion-model), built by Workers Builds.
- About 1.9 s per photo warm; cold start about 45 s (the container sleeps after 5 idle minutes).
- Errors are mostly mid ↔ long (camera angle and model height); mid coats (104–112 cm) often read as long.
- Hosting notes: a push did not trigger the build (start it with `cf builds create <script tag> --branch …`);
  the registry push timed out on one multi-GB layer until the pip install was split into several RUN steps.
